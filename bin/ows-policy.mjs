#!/usr/bin/env node
/* afg-ows-policy: a policy executable for wallets that follow the Open Wallet Standard's policy engine
   (open-wallet-standard/core, docs/03-policy-engine.md). No dependencies: Node 18+.

   The engine pipes one PolicyContext (JSON) into this program and reads one PolicyResult (JSON) from it:
       echo '<PolicyContext JSON>' | afg-ows-policy        ->  {"allow": true}  or  {"allow": false, "reason": "..."}
   It answers three questions before the wallet signs: is the address about to be paid a planted look-alike copy, did
   somebody else take that wallet over, and can anybody spend from it at all (the last two since 0.7.0)?

   What it reads from the request (Base only, eip155:8453; any other chain is allowed with the reason "not checked"):
     - sign_typed_data: the receiver of an EIP-3009 authorization (TransferWithAuthorization, ReceiveWithAuthorization:
       the way x402 pays), the spender of a permit (EIP-2612, Permit2) and a Permit2 witness's receiver;
     - sign_transaction: the receiver of a plain transfer, of an ERC-20 transfer or transferFrom, the spender of an
       approve. The raw transaction is decoded here (legacy, type 1, 2, 3 and 4).
   Then two readings:
     1. at home, with no call to anybody: when the policy's config lists the addresses the wallet pays on purpose
        (known_payees), an address whose first 3 and last 4 hex characters equal those of a DIFFERENT known payee
        is refused;
     2. one call to https://agenticfinancegraph.com/api/planted (free, no key; the addresses asked are not stored):
        the address was planted as a look-alike in a wallet's history, or its account runs the code such copies run;
        somebody else put a program on that wallet (refused as a receiver and as a spender); nobody can spend from it: a
        burn address, the contract of a token and the like (refused as a receiver, unless it stands in known_payees; as a
        spender only a burn address, because a contract everybody uses is an ordinary spender).

   config (the policy file's "config" object, passed in as policy_config):
     known_payees   ["0x...", ...]   the wallet's own list of addresses it pays (optional)
     on_no_answer   "allow" | "deny" what to answer when the service does not answer in time (default "allow")
     timeout_ms     number           how long to wait for the service (default 3500; the engine kills at 5000)
     api            string           another origin for the service (default https://agenticfinancegraph.com)

   What it cannot see: a payment hidden inside a call to another contract (a multicall, a smart-account user
   operation, a router), a chain other than Base, and a copy that nobody has seen planted and whose account holds no
   known code. A yes from the service is a measurement about an address, never a statement about who holds it; an
   "allow" is not a statement that the address is safe.

   Exit code 0 and one line of JSON, always: the engine reads a non-zero exit or broken JSON as a denial. */
import http from "node:http";
import https from "node:https";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { inFull, takenOf, deadEndOf, PAYEE_WORDS, ASK_AGAIN } from "./payee-facts.mjs";

const API_DEFAULT = "https://agenticfinancegraph.com";
const ADDR = /^0x[0-9a-fA-F]{40}$/;
const lower = (a) => String(a || "").toLowerCase();

/* ---- reading the request -------------------------------------------------------------------------------------------- */
/** RLP: one item of a byte array. Returns [value, next offset]; a list is an array, a string a Uint8Array. */
export function rlpItem(b, o = 0) {
  if (o >= b.length) throw new Error("rlp: out of bytes");
  const p = b[o];
  const len = (n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + b[o + 1 + i]; if (!Number.isSafeInteger(v)) throw new Error("rlp: length"); return [v, o + 1 + n]; };
  if (p < 0x80) return [b.subarray(o, o + 1), o + 1];
  if (p < 0xb8) { const n = p - 0x80; if (o + 1 + n > b.length) throw new Error("rlp: short"); return [b.subarray(o + 1, o + 1 + n), o + 1 + n]; }
  if (p < 0xc0) { const [n, s] = len(p - 0xb7); if (s + n > b.length) throw new Error("rlp: short"); return [b.subarray(s, s + n), s + n]; }
  let start, end;
  if (p < 0xf8) { start = o + 1; end = start + (p - 0xc0); } else { const [n, s] = len(p - 0xf7); start = s; end = s + n; }
  if (end > b.length) throw new Error("rlp: short list");
  const out = []; let c = start; while (c < end) { const [v, nx] = rlpItem(b, c); out.push(v); c = nx; }
  return [out, end];
}
const hexOf = (u) => Array.from(u, (x) => x.toString(16).padStart(2, "0")).join("");
const bytesOf = (h) => { const s = String(h || "").replace(/^0x/, ""); if (s.length % 2 || /[^0-9a-fA-F]/.test(s)) throw new Error("not hex"); const u = new Uint8Array(s.length / 2); for (let i = 0; i < u.length; i++) u[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16); return u; };

/** An unsigned or signed EVM transaction as hex -> { type, to, value (BigInt), data (hex without 0x) }. */
export function decodeEvmTx(rawHex) {
  const b = bytesOf(rawHex); if (!b.length) throw new Error("empty transaction");
  let type = 0, body = b;
  if (b[0] < 0x80) { type = b[0]; body = b.subarray(1); }
  const [list] = rlpItem(body, 0);
  if (!Array.isArray(list)) throw new Error("not a transaction");
  /* where to, value and data stand in each type's list */
  const at = type === 0 ? [3, 4, 5] : type === 1 ? [4, 5, 6] : (type === 2 || type === 3 || type === 4) ? [5, 6, 7] : null;
  if (!at || list.length <= at[2]) throw new Error("transaction type " + type + " is not read");
  const to = list[at[0]], value = list[at[1]], data = list[at[2]];
  if (Array.isArray(to) || Array.isArray(value) || Array.isArray(data)) throw new Error("not a transaction");
  return { type, to: to.length === 20 ? "0x" + hexOf(to) : null, value: value.length ? BigInt("0x" + hexOf(value)) : 0n, data: hexOf(data) };
}
const argAddr = (data, i) => { const w = data.slice(8 + 64 * i, 8 + 64 * (i + 1)); return w.length === 64 && /^0{24}/.test(w) ? "0x" + w.slice(24) : null; };

/** The addresses a request would pay or give a right to, each with what it is. [] when there is nothing to check. */
export function addressesOf(ctx) {
  const out = []; const add = (address, role) => { if (ADDR.test(String(address || ""))) out.push({ address: lower(address), role }); };
  const t = ctx && ctx.request_type;
  if (t === "sign_typed_data") {
    let td = null; try { td = JSON.parse(ctx.typed_data && ctx.typed_data.raw_json); } catch { td = null; }
    const m = td && td.message, p = td && String(td.primaryType || "");
    if (m && typeof m === "object") {
      if (/^(TransferWithAuthorization|ReceiveWithAuthorization)$/.test(p)) add(m.to, "receiver of a signed transfer");
      else if (/^Permit/.test(p)) { add(m.spender, "spender of a permit"); if (m.witness && typeof m.witness === "object") add(m.witness.to, "receiver named in the permit"); }
    }
  } else if (t === "sign_transaction") {
    const tx = decodeEvmTx(ctx.transaction && ctx.transaction.raw_hex);
    const sel = tx.data.slice(0, 8);
    if (sel === "a9059cbb") add(argAddr(tx.data, 0), "receiver of a token transfer");
    else if (sel === "23b872dd") add(argAddr(tx.data, 1), "receiver of a token transfer");
    else if (sel === "095ea7b3") add(argAddr(tx.data, 0), "spender of an approval");
    else if (tx.value > 0n && tx.to) add(tx.to, "receiver of a transfer");
  }
  const seen = new Set(); return out.filter((x) => (seen.has(x.address) ? false : seen.add(x.address)));
}

/** true when a looks like b and is not b: the first 3 and the last 4 hex characters are equal. */
export function lookalike(a, b) {
  const x = lower(a).replace(/^0x/, ""), y = lower(b).replace(/^0x/, "");
  return x.length === 40 && y.length === 40 && x !== y && x.slice(0, 3) === y.slice(0, 3) && x.slice(-4) === y.slice(-4);
}

/* ---- the one call --------------------------------------------------------------------------------------------------- */
/** POST JSON; answers the parsed JSON of a 200, or null. One connection, closed after the answer, so that the program
    ends by itself the moment it has written its verdict (calling process.exit with a socket still open crashes Node on
    Windows with a non-zero code, and the engine reads a non-zero code as a denial). */
export function postJson(url, body, ms) {
  return new Promise((resolve) => {
    let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
    let u; try { u = new URL(url); } catch { return fin(null); }
    const data = Buffer.from(JSON.stringify(body));
    const req = (u.protocol === "http:" ? http : https).request(u, { method: "POST", agent: false, timeout: ms,
      headers: { "content-type": "application/json", accept: "application/json", "content-length": data.length, "user-agent": "afg-ows-policy/1", connection: "close" } }, (res) => {
      let t = ""; res.setEncoding("utf8");
      res.on("data", (d) => { t += d; if (t.length > 2e6) req.destroy(); });
      res.on("end", () => { try { fin(res.statusCode === 200 ? JSON.parse(t) : null); } catch { fin(null); } });
      res.on("error", () => fin(null));
    });
    const timer = setTimeout(() => { req.destroy(); fin(null); }, ms);
    req.on("timeout", () => { req.destroy(); fin(null); });
    req.on("error", () => fin(null));
    req.on("close", () => { clearTimeout(timer); fin(null); });
    req.end(data);
  });
}

/* ---- deciding ------------------------------------------------------------------------------------------------------- */
/** ctx: the PolicyContext. io: { post, api } for tests. Returns the PolicyResult. Never throws. */
export async function decide(ctx, io = {}) {
  const cfg = (ctx && ctx.policy_config && typeof ctx.policy_config === "object" ? ctx.policy_config : {});
  const silent = cfg.on_no_answer === "deny" ? { allow: false } : { allow: true };
  const byChoice = silent.allow ? "allowed by the policy's on_no_answer" : "refused by the policy's on_no_answer";
  try {
    if (!ctx || typeof ctx !== "object") return { allow: false, reason: "Agentic Finance Graph: no request to read" };
    const chain = String(ctx.chain_id || "");
    if (chain !== "eip155:8453") return { allow: true, reason: "Agentic Finance Graph: " + (chain || "this chain") + " is not checked (Base only)" };
    let targets; try { targets = addressesOf(ctx); } catch (e) { return { ...silent, reason: "Agentic Finance Graph: the request could not be read (" + String(e.message || e).slice(0, 80) + "); " + byChoice }; }
    if (!targets.length) return { allow: true, reason: "Agentic Finance Graph: no receiver or spender in this request to check" };
    /* 1. at home */
    const known = Array.isArray(cfg.known_payees) ? cfg.known_payees.filter((a) => ADDR.test(String(a || ""))).map(lower) : [];
    for (const t of targets) {
      if (known.includes(t.address)) continue;
      const twin = known.find((k) => lookalike(t.address, k));
      if (twin) return { allow: false, reason: "Agentic Finance Graph: " + t.address + " (" + t.role + ") has the first and last characters of " + twin + ", an address on this wallet's own list, and is a different address. Compare all 40 characters." };
    }
    /* 2. the service */
    const api = String(io.api || cfg.api || process.env.AFG_API_URL || API_DEFAULT).replace(/\/+$/, "");
    const ms = Math.min(4200, Math.max(300, Number(cfg.timeout_ms) || 3500));
    let j = null;
    try { j = await (io.post || postJson)(api + "/api/planted", { addresses: targets.map((t) => t.address) }, ms); } catch { j = null; }
    if (!j || !Array.isArray(j.results)) return { ...silent, reason: "Agentic Finance Graph: the planted-copy check did not answer in time; " + byChoice };
    for (const t of targets) {
      const r = j.results.find((x) => lower(x.address) === t.address);
      if (r && r.planted === true) {
        const how = r.list && r.list.planted ? "was planted as a look-alike copy in a wallet's history" + (r.list.first_planted ? ", first on " + String(r.list.first_planted).slice(0, 10) : "") : "is an account that runs the code planted copies run";
        return { allow: false, reason: "Agentic Finance Graph: " + t.address + " (" + t.role + ") " + how + ". Compare all 40 characters with the address you mean, and take it from the party you pay." };
      }
      /* 0.7.0: taken over counts for whoever would get the money or a right to it; "nobody can spend from it" only for a receiver */
      const k = takenOf(r), d = deadEndOf(r), f = k || (d && !known.includes(t.address) && (!/^spender/.test(t.role) || d.kind === "burn address") ? d : null);
      if (f) return { allow: false, reason: "Agentic Finance Graph: " + t.address + " (" + t.role + ") " + PAYEE_WORDS[f.finding](f) + ". " + ASK_AGAIN };
    }
    const unread = targets.filter((t) => { const r = j.results.find((x) => lower(x.address) === t.address); return !r || r.planted !== false || !inFull(r); });
    if (unread.length) return { ...silent, reason: "Agentic Finance Graph: " + unread.length + " of " + targets.length + " addresses could not be read in full; " + byChoice };
    return { allow: true, reason: "Agentic Finance Graph: not a planted copy by the list or by the account's code, and not on the list of wallets that were taken over (" + targets.length + " checked). That is all this says." };
  } catch (e) {
    return { ...silent, reason: "Agentic Finance Graph: the check failed (" + String((e && e.message) || e).slice(0, 80) + ")" };
  }
}

/* ---- as a program --------------------------------------------------------------------------------------------------- */
/* started as a program, also through a link in a bin folder: compare the real paths, never the names */
const isMain = (() => { try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isMain) {
  let done = false, deadline = null;
  /* one line, exit code 0, and no process.exit: the program ends when its one connection has closed */
  const answer = (r) => { if (done) return; done = true; if (deadline) clearTimeout(deadline); process.exitCode = 0; process.stdout.write(JSON.stringify(r) + "\n"); };
  let raw = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (c) => { raw += c; if (raw.length > 4 * 1024 * 1024) { answer({ allow: false, reason: "Agentic Finance Graph: the request is larger than 4 MB" }); process.stdin.destroy(); } });
  process.stdin.on("end", async () => {
    if (done) return;
    let ctx = null; try { ctx = JSON.parse(raw); } catch { return answer({ allow: false, reason: "Agentic Finance Graph: the request is not JSON" }); }
    const cfg = (ctx && ctx.policy_config) || {};
    /* the engine kills at 5 seconds and reads that as a denial: answer by the operator's choice before it does
       (the call itself gives up after timeout_ms, at most 4.2 s, so this is the second line of defence) */
    deadline = setTimeout(() => answer(cfg.on_no_answer === "deny" ? { allow: false, reason: "Agentic Finance Graph: no answer in time; refused by the policy's on_no_answer" } : { allow: true, reason: "Agentic Finance Graph: no answer in time; allowed by the policy's on_no_answer" }), 4500);
    answer(await decide(ctx));
  });
}
