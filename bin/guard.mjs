/* guard.mjs — a check in front of any wallet that speaks MCP over stdio. No dependencies: Node 18+.

   A wallet MCP server is a command your client starts. Put this in front of it:

       npx -y agentic-finance-graph guard -- <the command that starts the wallet server>

   and the client starts the guard instead; the guard starts the wallet and passes every message through, in both
   directions, unchanged. One kind of message is read first: a tools/call whose tool name says it moves value (send,
   transfer, pay, swap, approve, sign and the like). Every address in its arguments is checked before the wallet sees
   the call:

     1. at home, with no call to anybody: is it a look-alike of an address this session already let through, or of
        one on your own list? (the first 3 and the last 4 hex characters are equal and the address is a different one);
     2. one free call (https://agenticfinancegraph.com/api/planted, no key): was the address planted as a look-alike
        copy in a wallet's history, or does its account run the code such copies run?

   If either says yes, the call is not passed on. The client gets an ordinary tool result marked isError with the
   reason in words, so the model reads why and nothing is signed. Everything else goes through untouched.

   Where addresses are found in the arguments: any value that is an address, an address inside a CAIP-10 name
   (eip155:8453:0x…), the receiver inside ERC-20 calldata (transfer, transferFrom, approve, transferWithAuthorization),
   the receiver of typed data handed over as JSON text, and the receiver inside a raw signed transaction.

   Options (before the --):
     --known 0x…,0x…        addresses you pay on purpose; a look-alike of one of them is refused
     --known-file <path>    the same, one address a line or a JSON array
     --allow 0x…,0x…        addresses the guard never refuses (your decision, after comparing all 40 characters)
     --tools <regex>        which tool names are read (default: a name with a word that moves value, such as send,
                            transfer, pay, swap, approve, sign, order, rpc); --all reads every tool call
     --on-unavailable warn|abort|allow   when our service does not answer: warn (default) passes the call on and
                            says so on stderr; abort refuses it; allow passes it on silently
     --dry                  refuse nothing: write what would have been refused to stderr and the log
     --timeout-ms <n>       how long to wait for our service (default 3500)
     --log <path>           one JSON line per call that was read
     --api <origin>         another origin for the service (tests)

   What it cannot see: a payee that the wallet server chooses by itself and that is not in the call's arguments (an
   x402 payment where the server reads the address from the seller's answer); a payment built inside calldata of a
   kind it does not decode; a copy that nobody has seen planted and whose account holds no known code. The list is
   read on Base; an address on it is refused whatever chain the call names. A finding is a measurement about an
   address, never a statement about who holds it, and a call that passes is not a statement that the address is safe.
   The addresses asked are public chain data; nothing else of the call leaves your machine. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import { decodeEvmTx, lookalike, postJson } from "./ows-policy.mjs";

export const API = "https://agenticfinancegraph.com";
/* A tool is read when one of the words of its name is one of these (send_calls, signTypedData, perps_place_order, chain_rpc_request).
   Whole words, so that payee_facts or get_payment_history are not taken for tools that move value. */
export const PAY_WORDS = new Set(["send", "transfer", "pay", "swap", "approve", "permit", "sign", "bridge", "withdraw", "deposit", "x402", "purchase", "buy", "sell", "fund", "trade", "order", "place", "execute",
  "call", "calls", "complete", "initiate", "delegate", "grant", "stake", "unstake", "mint", "claim", "borrow", "repay", "supply", "wrap", "unwrap", "tip", "donate", "checkout", "rpc", "transaction", "tx", "broadcast", "submit"]);
export const wordsOf = (name) => String(name || "").replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
export const movesValue = (name) => wordsOf(name).some((w) => PAY_WORDS.has(w));
const ONE = /^0x[0-9a-fA-F]{40}$/, INSIDE = /(^|[^0-9a-zA-Z])(0x[0-9a-fA-F]{40})(?![0-9a-fA-F])/g, HEX = /^0x[0-9a-fA-F]+$/;
const lower = (a) => String(a || "").toLowerCase();
const word = (data, i) => { const w = data.slice(8 + 64 * i, 8 + 64 * (i + 1)); return w.length === 64 && /^0{24}/.test(w) ? "0x" + w.slice(24) : null; };
/* the receiver inside calldata we know: selector -> index of the address argument */
const CALLDATA = { a9059cbb: 0, "23b872dd": 1, "095ea7b3": 0, e3ee160e: 1, ef55bec6: 1 };

/** The addresses a tool call's arguments name, lower case. Never throws. */
export function addressesIn(args) {
  const out = new Set(), add = (a) => { if (ONE.test(String(a || "")) && !/^0x0{40}$/.test(a)) out.add(lower(a)); };
  const fromData = (hex) => { const d = lower(hex).replace(/^0x/, ""), i = CALLDATA[d.slice(0, 8)]; if (i != null) add(word(d, i)); };
  const walk = (v, depth) => {
    if (depth > 12 || v == null) return;
    if (typeof v === "string") {
      const s = v.trim();
      if (ONE.test(s)) return add(s);
      if (HEX.test(s) && s.length > 42) {                       /* calldata, or a raw signed transaction */
        fromData(s);
        try { const tx = decodeEvmTx(s); if (tx.data) fromData(tx.data); if (tx.to && (tx.value > 0n || !tx.data)) add(tx.to); } catch { /* not a transaction */ }
        return;
      }
      if (s.length < 20000 && (s[0] === "{" || s[0] === "[")) { try { return walk(JSON.parse(s), depth + 1); } catch { /* plain text */ } }
      for (const m of s.matchAll(INSIDE)) add(m[2]);
      return;
    }
    if (Array.isArray(v)) { for (const x of v.slice(0, 500)) walk(x, depth + 1); return; }
    if (typeof v === "object") for (const x of Object.values(v)) walk(x, depth + 1);
  };
  try { walk(args, 0); } catch { /* what could be read is in the set */ }
  return [...out];
}

/** One tool call, decided. state: { paid: Set, cache: Map }. Returns { read, forward, findings, addresses, unavailable, text }. */
export async function decideCall(name, args, opts = {}, state = { paid: new Set(), cache: new Map() }) {
  const out = { tool: name, read: false, forward: true, findings: [], addresses: [], unavailable: null, text: null };
  if (!opts.all && !(opts.tools ? opts.tools.test(String(name || "")) : movesValue(name))) return out;
  const allow = new Set((opts.allow || []).map(lower)), known = [...new Set([...(opts.known || []).map(lower), ...state.paid])];
  const addresses = addressesIn(args).filter((a) => !allow.has(a));
  out.read = true; out.addresses = addresses;
  if (!addresses.length) return out;
  for (const a of addresses) { if (known.includes(a)) continue; const twin = known.find((k) => lookalike(a, k)); if (twin) out.findings.push({ address: a, finding: "lookalike", of: twin }); }
  const ask = addresses.filter((a) => !state.cache.has(a) || Date.now() - state.cache.get(a).at > 600000);
  if (ask.length) {
    const post = opts.post || postJson, j = await post(String(opts.api || API).replace(/\/+$/, "") + "/api/planted", { addresses: ask.slice(0, 100) }, opts.timeoutMs || 3500);
    const rows = j && (Array.isArray(j.results) ? j.results : Array.isArray(j.addresses) ? j.addresses : Object.values(j).find(Array.isArray));
    if (!Array.isArray(rows)) out.unavailable = "the planted-address service did not answer";
    else for (const r of rows) if (r && ONE.test(String(r.address || "")) && typeof r.planted === "boolean") state.cache.set(lower(r.address), { at: Date.now(), row: r });
  }
  for (const a of addresses) { const c = state.cache.get(a); if (c && c.row.planted === true) out.findings.push({ address: a, finding: "planted", basis: c.row.basis || [], first_planted: (c.row.list && c.row.list.first_planted) || null }); }
  const mode = opts.onUnavailable || "warn";
  if (out.findings.length) { out.forward = false; out.text = refusal(out.findings); }
  else if (out.unavailable && mode === "abort") { out.forward = false; out.text = "Agentic Finance Graph guard: this call was not passed to the wallet. " + out.unavailable + ", and the guard is set to refuse when it cannot check. Nothing was signed or sent. Try again in a moment."; }
  if (opts.dry && !out.forward) { out.would_refuse = true; out.forward = true; }
  if (out.forward && !out.unavailable && opts.remember !== false) for (const a of addresses) state.paid.add(a);
  return out;
}

/** The words the model reads in place of the wallet's answer. */
export function refusal(findings) {
  const one = (f) => (f.finding === "lookalike" ? f.address + " has the first and last characters of " + f.of + ", an address this session already used or that is on your list, and is a different address"
    : f.address + " " + (f.basis && f.basis.includes("list") ? "was planted as a look-alike copy in a wallet's history" + (f.first_planted ? ", first on " + String(f.first_planted).slice(0, 10) : "") : "is an account that runs the code planted copies run"));
  return "Agentic Finance Graph guard: this call was not passed to the wallet. " + findings.map(one).join("; ") + ". Nothing was signed or sent. Compare all 40 characters with the address you mean to pay and take it from your own records, not from a transaction history. If the address is right, the operator can start the guard with --allow " + [...new Set(findings.map((f) => f.address))].join(",") + ".";
}

/* ---- the command line ----------------------------------------------------------------------------------------------- */
const list = (s) => String(s || "").split(/[\s,]+/).map((x) => x.trim()).filter((x) => ONE.test(x));
export function parseArgs(argv) {
  const i = argv.indexOf("--"), mine = i < 0 ? argv : argv.slice(0, i), cmd = i < 0 ? [] : argv.slice(i + 1), o = { known: [], allow: [] };
  for (let k = 0; k < mine.length; k++) { const a = mine[k], v = () => mine[++k];
    if (a === "--known") o.known.push(...list(v())); else if (a === "--allow") o.allow.push(...list(v()));
    else if (a === "--known-file") { const t = fs.readFileSync(v(), "utf8"); let arr = null; try { arr = JSON.parse(t); } catch { arr = null; } o.known.push(...list(Array.isArray(arr) ? arr.join(",") : t)); }
    else if (a === "--tools") o.tools = new RegExp(v(), "i"); else if (a === "--all") o.all = true; else if (a === "--dry") o.dry = true;
    else if (a === "--on-unavailable") { o.onUnavailable = v(); if (!["warn", "abort", "allow"].includes(o.onUnavailable)) throw new Error("--on-unavailable must be warn, abort or allow"); }
    else if (a === "--timeout-ms") o.timeoutMs = Math.max(200, Number(v()) || 3500); else if (a === "--log") o.log = v(); else if (a === "--api") o.api = v();
    else throw new Error("unknown option " + a);
  }
  if (!cmd.length) throw new Error("usage: afg guard [options] -- <command that starts a wallet MCP server> [its arguments]");
  return { opts: o, cmd };
}
/* Windows starts .cmd files (npx, pnpm) only through its shell: one quoted line, so that no argument is re-read */
const winLine = (parts) => parts.map((p) => (/^[A-Za-z0-9_\-./:=@\\]+$/.test(p) ? p : '"' + String(p).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1") + '"')).join(" ");

/** Runs the guard: starts the wallet server and relays. Resolves with the wallet's exit code. */
export function runGuard(argv, io = {}) {
  const { opts, cmd } = parseArgs(argv);
  const stdin = io.stdin || process.stdin, stdout = io.stdout || process.stdout, err = io.stderr || process.stderr;
  const say = (o) => { const line = JSON.stringify({ at: new Date().toISOString(), ...o }); if (opts.log) { try { fs.appendFileSync(opts.log, line + "\n"); } catch { /* the log is not worth a stopped wallet */ } } };
  const child = process.platform === "win32" ? spawn(winLine(cmd), { shell: true, stdio: ["pipe", "pipe", "inherit"], windowsHide: true }) : spawn(cmd[0], cmd.slice(1), { stdio: ["pipe", "pipe", "inherit"] });
  const state = { paid: new Set(), cache: new Map() };
  const toChild = (line) => { if (child.stdin.writable) child.stdin.write(line + "\n"); };
  const toClient = (line) => stdout.write(line + "\n");
  const lines = (stream, each, end) => { let buf = ""; stream.setEncoding("utf8"); stream.on("data", (c) => { buf += c; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) each(l.replace(/\r$/, "")); } }); stream.on("end", () => { if (buf.trim()) each(buf); end && end(); }); };
  const one = async (msg, raw) => {
    if (!msg || msg.method !== "tools/call" || msg.id == null || !msg.params) return toChild(raw);
    let d; try { d = await decideCall(msg.params.name, msg.params.arguments, opts, state); } catch (e) { d = { read: true, forward: true, findings: [], addresses: [], unavailable: "the guard could not read this call: " + String((e && e.message) || e).slice(0, 80) }; }
    if (d.read) say({ tool: msg.params.name, addresses: d.addresses, findings: d.findings, unavailable: d.unavailable, passed_on: d.forward, would_refuse: !!d.would_refuse });
    if (d.unavailable && d.forward && (opts.onUnavailable || "warn") === "warn") err.write("afg guard: " + d.unavailable + "; the call " + msg.params.name + " was passed on unchecked\n");
    if (d.would_refuse) err.write("afg guard (dry): would have refused " + msg.params.name + ": " + refusal(d.findings) + "\n");
    if (d.forward) return toChild(raw);
    err.write("afg guard: refused " + msg.params.name + ": " + d.findings.map((f) => f.address + " (" + f.finding + ")").join(", ") + "\n");
    toClient(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: d.text }], isError: true } }));
  };
  lines(stdin, (raw) => { let msg = null; try { msg = JSON.parse(raw); } catch { return toChild(raw); }
    if (Array.isArray(msg)) { for (const m of msg) one(m, JSON.stringify(m)); return; }   /* a batch: each message by itself */
    one(msg, raw); }, () => { try { child.stdin.end(); } catch { /* already closed */ } });
  lines(child.stdout, toClient);
  return new Promise((resolve) => {
    child.on("error", (e) => { err.write("afg guard: the wallet server could not be started: " + e.message + "\n"); resolve(127); });
    child.on("exit", (code, signal) => resolve(code == null ? (signal ? 1 : 0) : code));
    for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { try { child.kill(s); } catch { /* gone */ } });
  });
}
