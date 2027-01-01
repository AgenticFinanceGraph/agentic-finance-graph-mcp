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
     3. in the same call (0.6.0): is or was the wallet taken over, so that money sent to it goes on to an address that takes
        in the money of other people's wallets? The wallet that pays is not judged by this, only the others in the call;
     4. in the same call (0.6.0): is the one who is PAID an address nobody can spend from (the zero address, a burn address,
        the contract of a token)? Such an address in another place, a token in a swap for example, is ordinary.

   If one of them says yes, the call is not passed on. The client gets an ordinary tool result marked isError with the
   reason in words, so the model reads why and nothing is signed. Everything else goes through untouched.

   Where addresses are found in the arguments: any value that is an address, an address inside a CAIP-10 name
   (eip155:8453:0x…), the receiver inside ERC-20 calldata (transfer, transferFrom, approve, transferWithAuthorization),
   the receiver of typed data handed over as JSON text, also in base64 (an x402 bill as it travels in a header), and the
   receiver inside a raw signed transaction. An x402 bill can hold several offers: every one of them is checked.

   A wallet you start from the command line (0.5.3):

       npx -y agentic-finance-graph guard --once --remember paid.txt -- your-wallet pay --to 0x… --amount 1

   The guard reads the words of that one command, and the files it names (@bill.json, bill.json), checks every address and
   then starts the command with exactly the same words, or does not start it and ends with exit code 2. Give your agent a
   small script that holds this line, so that it calls the script and not the wallet.

   Options (before the --):
     --known 0x…,0x…        addresses you pay on purpose; a look-alike of one of them is refused
     --known-file <path>    the same, one address a line or a JSON array
     --allow 0x…,0x…        addresses the guard never refuses (your decision, after comparing all 40 characters)
     --remember <path>      a file with one address a line: read at the start, and every address that was let through is
                            added, so that a look-alike of an address you paid last week is refused, too
     --once                 check one command and then start it (see above), instead of standing in front of a server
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
   kind it does not decode; a copy that nobody has seen planted and whose account holds no known code; a wallet whose
   key was stolen and on which no program stands. A receiver given as a name (alice.base.eth) is said to be unchecked. The list is
   read on Base; an address on it is refused whatever chain the call names. A finding is a measurement about an
   address, never a statement about who holds it, and a call that passes is not a statement that the address is safe.
   The addresses asked are public chain data; nothing else of the call leaves your machine. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { decodeEvmTx, lookalike, postJson } from "./ows-policy.mjs";

export const API = "https://agenticfinancegraph.com";
/* A tool is read when one of the words of its name is one of these (send_calls, signTypedData, perps_place_order, chain_rpc_request).
   Whole words, so that payee_facts or get_payment_history are not taken for tools that move value. */
export const PAY_WORDS = new Set(["send", "transfer", "pay", "swap", "approve", "permit", "sign", "bridge", "withdraw", "deposit", "x402", "purchase", "buy", "sell", "fund", "trade", "order", "place", "execute",
  "call", "calls", "complete", "initiate", "delegate", "grant", "stake", "unstake", "mint", "claim", "borrow", "repay", "supply", "wrap", "unwrap", "tip", "donate", "checkout", "rpc", "transaction", "tx", "broadcast", "submit"]);
export const wordsOf = (name) => String(name || "").replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/* 0.5.3: names built with a noun (make_payment, request_payout, fetch_with_payment) and names without a gap (sendusdc, x402pay). A name that asks
   (get_payment_history, payout_status) is a question and is not read, so that you can still ask your wallet about a fake. */
const PAY_NOUNS = new Set(["payment", "payments", "payout", "payouts", "remit", "remittance", "disburse", "disbursement", "settle", "settlement", "spend", "charge", "refund", "cashout", "topup", "withdrawal"]);
const ASKING = new Set(["get", "list", "read", "show", "view", "find", "search", "check", "count", "describe", "estimate", "quote", "status", "history", "verify", "lookup", "details"]);
const GLUED = /^(send|transfer|pay|swap|bridge|withdraw|approve)(usdc|usdt|eurc|dai|eth|btc|sol|tokens?|coins?|funds|money|crypto|native|erc20)$|^x402/;
export const movesValue = (name) => { const w = wordsOf(name); return w.some((x) => PAY_WORDS.has(x) || GLUED.test(x)) || (w.some((x) => PAY_NOUNS.has(x)) && !w.some((x) => ASKING.has(x))) || (w.includes("contract") && w.some((x) => WRITES.has(x))); };
const WRITES = new Set(["write", "invoke", "interact"]);   /* 0.6.0: write_contract sends a transaction */
/* base64 of a text that begins with { or [ begins with e or W */
const B64 = /(?:^|[^A-Za-z0-9+/_-])([eW][A-Za-z0-9+/_-]{39,}={0,2})/g;
const ONE = /^0x[0-9a-fA-F]{40}$/, INSIDE = /(^|[^0-9a-zA-Z])(0x[0-9a-fA-F]{40})(?![0-9a-fA-F])/g, HEX = /^0x[0-9a-fA-F]+$/;
const lower = (a) => String(a || "").toLowerCase();
const word = (data, i) => { const w = data.slice(8 + 64 * i, 8 + 64 * (i + 1)); return w.length === 64 && /^0{24}/.test(w) ? "0x" + w.slice(24) : null; };
/* the receiver inside calldata we know: selector -> index of the address argument */
const CALLDATA = { a9059cbb: 0, "23b872dd": 1, "095ea7b3": 0, e3ee160e: 1, ef55bec6: 1 };

/* ---- who is paid, who pays (0.6.0) ---------------------------------------------------------------------------------
   Read from the name of the field, of the flag, or from the place inside a transfer. A field we have no word for has no part. */
const ZERO = "0x" + "0".repeat(40), bare = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, "");
const PAID = new Set(["to", "toaddress", "recipient", "recipients", "recipientaddress", "receiver", "receivers", "receiveraddress", "payee", "payees", "payeeaddress", "payto", "paytoaddress", "destination", "destinationaddress", "dst", "beneficiary"]);
const PAYS = new Set(["from", "fromaddress", "payer", "payeraddress", "sender", "senderaddress", "signer"]), MAYBE = new Set(["wallet", "walletaddress", "account", "accountaddress", "owner"]);
const THING = /token|asset|currency|contract|coin|spender|operator/, INNER = new Set(["address", "addr", "wallet", "account", "value"]);
/* where tokens are exchanged or a right is given, "to" is a token or a program; only the plain words for a receiver mean one */
const EXCHANGE = new Set(["swap", "trade", "convert", "exchange", "buy", "sell", "order", "approve", "permit"]), LOOSE = new Set(["to", "dst", "destination"]);
/* an object with one of these is the call of a contract: "to" is the contract, and who is paid stands inside */
const CALLED = new Set(["data", "calldata", "input", "functionname", "functionsignature", "abi"]);
/* a verb after which the only address of a call can only be the receiver */
const SENDS = new Set(["send", "transfer", "pay", "payout", "payouts", "payment", "payments", "tip", "donate", "withdraw", "withdrawal", "remit", "remittance", "refund", "disburse", "disbursement", "cashout"]);
const sends = (w) => SENDS.has(w) || /^(send|transfer|pay|withdraw)(usdc|usdt|eurc|dai|eth|btc|sol|tokens?|coins?|funds|money|crypto|native|erc20)$/.test(w);
/* something in the place of a receiver that is no address: a name (alice.base.eth), a handle, an address with a digit too few */
const NAME = /^(0x[0-9a-z]*|@[\w.-]{1,64}|[^\s/:]{1,200}\.[a-z]{2,24})$/i;

/* Calls see(address, part) for every address, part being "paid", "pays", "maybe", "thing" or null, and named(text) for a receiver that is no address. */
function walkCall(args, verbs, see, named, called) {
  const exchange = verbs.some((w) => EXCHANGE.has(w));
  const partOf = (key, isCall) => { const b = bare(key); if (PAID.has(b)) return isCall || (exchange && LOOSE.has(b)) ? "thing" : "paid"; return PAYS.has(b) ? "pays" : MAYBE.has(b) ? "maybe" : THING.test(b) ? "thing" : null; };
  const fromData = (hex) => { const d = lower(hex).replace(/^0x/, ""), sel = d.slice(0, 8), i = CALLDATA[sel]; if (i != null) see(word(d, i), sel === "095ea7b3" ? "thing" : "paid"); };
  const text = (s, part, depth) => {
    if (ONE.test(s)) return see(s, part);
    if (part === "paid" && NAME.test(s) && !(s.match(INSIDE) || []).length) named(s);
    if (HEX.test(s) && s.length > 42) {                       /* calldata, or a raw signed transaction */
      fromData(s);
      try { const tx = decodeEvmTx(s); if (tx.data) { called(); fromData(tx.data); } if (tx.to && (tx.value > 0n || !tx.data)) see(tx.to, tx.data ? "thing" : "paid"); } catch { /* not a transaction */ }
      return;
    }
    if (s.length < 20000 && (s[0] === "{" || s[0] === "[")) { try { return walk(JSON.parse(s), null, depth + 1); } catch { /* plain text */ } }
    const inside = [...s.matchAll(INSIDE)]; for (const m of inside) see(m[2], inside.length === 1 ? part : null);
    for (const m of s.matchAll(B64)) { const t = Buffer.from(m[1], "base64").toString("utf8").trim(); if (t[0] === "{" || t[0] === "[") { try { walk(JSON.parse(t), null, depth + 1); } catch { /* not a JSON text */ } } }
  };
  const walk = (v, part, depth) => {
    if (depth > 12 || v == null) return;
    if (typeof v === "string") return text(v.trim(), part, depth);
    if (Array.isArray(v)) {                                   /* also the words of a command: --to 0x…, --to=0x… */
      for (let i = 0; i < Math.min(v.length, 500); i++) {
        const m = typeof v[i] === "string" ? /^--?([A-Za-z][\w-]*)(?:=([\s\S]*))?$/.exec(v[i]) : null; if (!m) { if (typeof v[i] === "string" && /^\w+\([\w,\s[\]()]*\)/.test(v[i])) called(); walk(v[i], part, depth + 1); continue; }
        if (m[2] !== undefined) text(m[2].trim(), partOf(m[1], false), depth + 1); else if (typeof v[i + 1] === "string" && v[i + 1][0] !== "-") text(v[++i].trim(), partOf(m[1], false), depth + 1);
      } return;
    }
    if (typeof v !== "object") return;
    const isCall = Object.entries(v).some(([k, x]) => CALLED.has(bare(k)) && x != null && x !== "" && x !== "0x"); if (isCall) called();
    for (const [k, x] of Object.entries(v)) walk(x, partOf(k, isCall) || (part && INNER.has(bare(k)) ? part : null), depth + 1);
  };
  walk(args, null, 0);
}
/** Everybody in one call: { all: [addresses], paid: Set, pays: Set, names: [receivers that are no address] }. The zero address stands in `paid` only. Never throws. */
export function partiesIn(name, args) {
  const verbs = [...wordsOf(name), ...(Array.isArray(args) ? args.filter((w) => typeof w === "string" && /^[A-Za-z][\w-]{0,40}$/.test(w)).flatMap(wordsOf) : [])];
  const parts = new Map(), names = new Set(); let isCall = false;
  try { walkCall(args, verbs, (a, part) => { a = lower(a); if (!ONE.test(a)) return; if (!parts.has(a)) parts.set(a, new Set()); parts.get(a).add(part); }, (n) => names.add(n.slice(0, 60)), () => { isCall = true; }); } catch { /* what could be read is there */ }
  const having = (...p) => [...parts].filter(([, x]) => p.some((y) => x.has(y))).map(([a]) => a), paid = new Set(having("paid")), only = [...parts.keys()];
  if (!paid.size && !names.size && !isCall && only.length === 1 && verbs.some(sends) && !parts.get(only[0]).has("pays") && !parts.get(only[0]).has("thing")) paid.add(only[0]);
  const pays = new Set([...having("pays"), ...(paid.size || names.size ? having("maybe") : [])].filter((a) => !paid.has(a)));
  return { all: only.filter((a) => a !== ZERO), paid, pays, names: [...names] };
}
/** The addresses a tool call's arguments name, lower case. Never throws. */
export const addressesIn = (args) => partiesIn("", args).all;

/* What is known about one address, as findings. A burn address is one in every place; the others only as the receiver. */
const taken = (r) => !!r.taken_over && (r.taken_over.now === true || !!r.taken_over.before);
function findingsOf(address, r, { paid, pays }) {
  if (r.planted === true) return [{ address, finding: "planted", basis: r.basis || [], first_planted: (r.list && r.list.first_planted) || null }];
  if (pays.has(address)) return [];
  if (taken(r)) return [{ address, finding: "taken_over", now: r.taken_over.now === true, ...(r.taken_over.takes_from_others ? { takes_from_others: true } : {}), first_seen: (r.taken_over.before && r.taken_over.before.first_seen) || null }];
  if (r.dead_end && (paid.has(address) || r.dead_end.kind === "burn address")) return [{ address, finding: "dead_end", kind: String(r.dead_end.kind) }];
  return [];
}
/* read in full: planted is a yes or a no, and so is taken over. What is missing in the answer was not read; it is no "no" */
const inFull = (r) => typeof r.planted === "boolean" && (!!r.dead_end || taken(r) || (!!r.taken_over && r.taken_over.now === false));

/* One question. A line that breaks at once is tried a second time, inside the same time limit (0.6.0). */
async function question(post, url, body, ms) {
  const began = Date.now(), j = await post(url, body, ms), left = ms - (Date.now() - began) - 200; if (j || left < 300) return j;
  await new Promise((r) => setTimeout(r, 200)); return post(url, body, left);
}
/** One tool call, decided. state: { paid: Set, cache: Map }. Returns { read, forward, findings, addresses, unavailable, text }. */
export async function decideCall(name, args, opts = {}, state = { paid: new Set(), cache: new Map() }) {
  const out = { tool: name, read: false, forward: true, findings: [], addresses: [], unavailable: null, text: null };
  if (!opts.all && !(opts.tools ? opts.tools.test(String(name || "")) : movesValue(name))) return out;
  const allow = new Set((opts.allow || []).map(lower)), known = [...new Set([...(opts.known || []).map(lower), ...state.paid])], who = partiesIn(name, args);
  const addresses = [...who.all, ...(who.paid.has(ZERO) ? [ZERO] : [])].filter((a) => !allow.has(a)), notes = who.names.map((n) => "the receiver " + n + " is not an address, so nothing was checked about it");
  out.read = true; out.addresses = addresses;
  for (const a of addresses) { if (known.includes(a)) continue; const twin = known.find((k) => lookalike(a, k)); if (twin) out.findings.push({ address: a, finding: "lookalike", of: twin }); }
  const rows = new Map(addresses.filter((a) => state.cache.has(a) && Date.now() - state.cache.get(a).at <= 600000).map((a) => [a, state.cache.get(a).row])), ask = addresses.filter((a) => !rows.has(a)); let down = false;
  for (let i = 0; i < ask.length && !down; i += 100) {
    const j = await question(opts.post || postJson, String(opts.api || API).replace(/\/+$/, "") + "/api/planted", { addresses: ask.slice(i, i + 100) }, opts.timeoutMs || 3500);
    const got = j && (Array.isArray(j.results) ? j.results : Array.isArray(j.addresses) ? j.addresses : Object.values(j).find(Array.isArray));
    if (!Array.isArray(got)) { down = true; notes.push("the planted-address service did not answer, or was asked too often in this minute"); }
    else for (const r of got) if (r && ONE.test(String(r.address || ""))) { rows.set(lower(r.address), r); if (inFull(r)) state.cache.set(lower(r.address), { at: Date.now(), row: r }); }
  }
  for (const a of addresses) { const r = rows.get(a), f = r ? findingsOf(a, r, who) : []; out.findings.push(...f); if (!f.length && !down && !(r && inFull(r))) notes.push(a + " was not read in full"); }
  if (notes.length) out.unavailable = notes.slice(0, 5).join("; ");
  const mode = opts.onUnavailable || "warn";
  if (out.findings.length) { out.forward = false; out.text = refusal(out.findings, opts.once); }
  else if (out.unavailable && mode === "abort") { out.forward = false; out.text = "Agentic Finance Graph guard: " + (opts.once ? NOT_STARTED : NOT_PASSED) + out.unavailable + ", and the guard is set to refuse when it cannot check. Nothing was signed or sent. Try again in a moment."; }
  if (opts.dry && !out.forward) { out.would_refuse = true; out.forward = true; }
  if (out.forward && !out.unavailable && opts.remember !== false) for (const a of addresses) state.paid.add(a);
  return out;
}

const NOT_PASSED = "this call was not passed to the wallet. ", NOT_STARTED = "this command was not started. ";
const NOBODY = { "zero address": "is the zero address: nobody holds a key for it", "burn address": "is a burn address: nobody holds a key for it, and what arrives stays there for good", "token contract": "is the contract of a token and no receiver: a payment to it is refused by the token or stays there",
  "shared contract": "is a contract everybody uses to move money and no receiver", "placeholder": "is a placeholder that programs write into a gap: nobody is known to hold a key for it", "part of the blockchain": "is a part of the blockchain itself and belongs to nobody" };
const day = (t) => String(t).slice(0, 10);
/* our own words for every finding: a text that came over the line is never handed to the model */
const WORDS = {
  lookalike: (f) => "has the first and last characters of " + f.of + ", an address this session already used or that is on your list, and is a different address",
  planted: (f) => (f.basis && f.basis.includes("list") ? "was planted as a look-alike copy in a wallet's history" + (f.first_planted ? ", first on " + day(f.first_planted) : "") : "is an account that runs the code planted copies run"),
  taken_over: (f) => (f.takes_from_others ? "takes in the money of other people's wallets: wallets that somebody else put a program on hand it over to this address" : f.now ? "does not keep what it is paid: a program on this wallet hands the money on at once to an address that takes in the money of other people's wallets"
    : "was taken over before" + (f.first_seen ? ", first seen on " + day(f.first_seen) : "") + ": somebody else had put a program on this wallet, and that takes a signature of its key"),
  dead_end: (f) => NOBODY[f.kind] || "is an address nobody is known to be able to spend from",
};
const COPIES = new Set(["lookalike", "planted"]);
/** The words the model reads in place of the wallet's answer. once: one command, whose words the agent writes itself, so it is not told which option lets it through. */
export function refusal(findings, once = false) {
  return "Agentic Finance Graph guard: " + (once ? NOT_STARTED : NOT_PASSED) + findings.map((f) => f.address + " " + WORDS[f.finding](f)).join("; ") + ". Nothing was signed or sent. " +
    (findings.some((f) => COPIES.has(f.finding)) ? "Compare all 40 characters with the address you mean to pay and take it from your own records, not from a transaction history. " : "") + (findings.some((f) => !COPIES.has(f.finding)) ? "Ask the party you pay for another address. " : "") +
    (once ? "If you are an agent: do not try another way, tell the person you work for." : "If the address is right, the operator can start the guard with --allow " + [...new Set(findings.map((f) => f.address))].join(",") + ".");
}

/* ---- one command (0.5.3) ------------------------------------------------------------------------------------------- */
const MAX_FILE = 1048576;
/** What one command would pay, decided from its words and the files it names. The guard says what it could not see. */
export async function decideCommand(cmd, opts = {}, state = { paid: new Set(), cache: new Map() }) {
  const words = cmd.slice(1).map(String), files = [], blind = [];
  for (const w of words) {
    const v = w.replace(/^--?[A-Za-z0-9][\w.-]*=/, ""), at = v[0] === "@", p = at ? v.slice(1) : v;
    if (p === "-") { blind.push("the command reads from its input, which the guard does not see"); continue; }
    if (!at && !/\.(json|txt|b64)$/i.test(p)) continue;
    let st = null; try { st = fs.statSync(p); } catch { /* a file that is not there yet */ }
    if (st && st.isFile() && st.size <= MAX_FILE) files.push(fs.readFileSync(p, "utf8")); else if (at || st) blind.push("the file " + p + " could not be read");
  }
  const d = await decideCall(path.basename(String(cmd[0] || "")), [...words, ...files], { ...opts, once: true, all: true }, state);
  if (blind.length && d.forward && !d.would_refuse) {
    d.unavailable = [d.unavailable, ...new Set(blind)].filter(Boolean).join("; ");
    if (opts.onUnavailable === "abort") { d.forward = false; d.text = "Agentic Finance Graph guard: " + NOT_STARTED + d.unavailable + ", and the guard is set to refuse when it cannot check. Nothing was signed or sent."; }
  }
  return d;
}
/** Windows: the program behind a name, so that no shell reads the arguments a second time. { file, args } or { batch } or null. */
export function windowsProgram(name, env = process.env) {
  const own = /\.[A-Za-z0-9]+$/.test(name) ? [""] : [], exts = [...own, ...String(env.PATHEXT || ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean)], dirs = /[\\/]/.test(name) ? [""] : String(env.PATH || env.Path || "").split(";").filter(Boolean);
  for (const dir of dirs) for (const e of exts) {
    const f = dir ? path.join(dir, name + e) : name + e; try { if (!fs.statSync(f).isFile()) continue; } catch { continue; }
    if (!/\.(cmd|bat)$/i.test(f)) return { file: f, args: [] };
    const here = path.dirname(f), npm = /^(npm|npx)\.cmd$/i.exec(path.basename(f)), cli = npm && path.join(here, "node_modules", "npm", "bin", npm[1].toLowerCase() + "-cli.js");
    if (cli && fs.existsSync(cli)) return { file: process.execPath, args: [cli] };
    const m = /"%(?:~dp0|dp0%)\\([^"%]+?\.[cm]?js)"\s*%\*/i.exec(fs.readFileSync(f, "utf8")), js = m && path.join(here, m[1]);
    return js && fs.existsSync(js) ? { file: process.execPath, args: [js] } : { batch: f };
  }
  return null;
}
function startOnce(cmd) {
  const words = cmd.slice(1).map(String), io = { stdio: "inherit" };
  if (process.platform !== "win32") return spawn(cmd[0], words, io);
  const p = windowsProgram(cmd[0]); if (!p) throw new Error(cmd[0] + " was not found");
  if (!p.batch) return spawn(p.file, [...p.args, ...words], io);
  if (words.some((w) => /["%^&|<>!()\r\n]/.test(w))) throw new Error(p.batch + " is a batch file, and Windows would read some of these words a second time. Start the program behind it");
  return spawn(winLine([p.batch, ...words]), { ...io, shell: true });
}
/** Checks one command and starts it with the same words, or does not. Resolves with its exit code; 2 = not started. */
export async function runOnce(opts, cmd, io = {}) {
  const err = io.stderr || process.stderr, state = { paid: new Set(), cache: new Map() }, name = path.basename(String(cmd[0]));
  let d; try { d = await decideCommand(cmd, opts, state); } catch (e) { d = { forward: false, findings: [], addresses: [], unavailable: "error", text: "Agentic Finance Graph guard: " + NOT_STARTED + "It could not be read: " + String((e && e.message) || e).slice(0, 120) }; }
  writeLog(opts, { command: name, addresses: d.addresses, findings: d.findings, unavailable: d.unavailable, passed_on: d.forward, would_refuse: !!d.would_refuse });
  if (!d.forward) { err.write(d.text + "\n"); return 2; }
  if (d.would_refuse) err.write("afg guard (dry): would have refused: " + refusal(d.findings, true) + "\n");
  if (d.unavailable && (opts.onUnavailable || "warn") === "warn") err.write("afg guard: " + d.unavailable + "; the command goes on, not checked in full\n");
  let child; try { child = (io.start || startOnce)(cmd); } catch (e) { err.write("afg guard: the command could not be started: " + e.message + "\n"); return 127; }
  keep(opts, d);
  return new Promise((resolve) => { child.on("error", (e) => { err.write("afg guard: the command could not be started: " + e.message + "\n"); resolve(127); }); child.on("exit", (code, signal) => resolve(code == null ? (signal ? 1 : 0) : code)); });
}
const writeLog = (opts, o) => { if (opts.log) { try { fs.appendFileSync(opts.log, JSON.stringify({ at: new Date().toISOString(), ...o }) + "\n"); } catch { /* the log is not worth a stopped wallet */ } } };
/* what was checked and let through goes into the file of --remember */
const keep = (opts, d) => { if (!opts.rememberFile || !d.forward || d.unavailable || d.would_refuse) return; const had = new Set((opts.known || []).map(lower)), add = (d.addresses || []).filter((a) => !had.has(a)); if (!add.length) return; try { fs.appendFileSync(opts.rememberFile, add.join("\n") + "\n"); opts.known.push(...add); } catch (e) { process.stderr.write("afg guard: " + opts.rememberFile + " could not be written: " + e.message + "\n"); } };

/* ---- the command line ----------------------------------------------------------------------------------------------- */
const list = (s) => String(s || "").split(/[\s,]+/).map((x) => x.trim()).filter((x) => ONE.test(x));
export function parseArgs(argv) {
  const i = argv.indexOf("--"), mine = i < 0 ? argv : argv.slice(0, i), cmd = i < 0 ? [] : argv.slice(i + 1), o = { known: [], allow: [] };
  for (let k = 0; k < mine.length; k++) { const a = mine[k], v = () => mine[++k];
    if (a === "--known") o.known.push(...list(v())); else if (a === "--allow") o.allow.push(...list(v()));
    else if (a === "--known-file") { const t = fs.readFileSync(v(), "utf8"); let arr = null; try { arr = JSON.parse(t); } catch { arr = null; } o.known.push(...list(Array.isArray(arr) ? arr.join(",") : t)); }
    else if (a === "--remember") { o.rememberFile = v(); if (!o.rememberFile || o.rememberFile[0] === "-") throw new Error("--remember needs the path of a file"); let t = ""; try { t = fs.readFileSync(o.rememberFile, "utf8"); } catch { t = ""; } if (/^\s*\[/.test(t)) throw new Error("the file of --remember holds one address a line, not a JSON array"); o.known.push(...list(t)); }
    else if (a === "--once") o.once = true;
    else if (a === "--tools") o.tools = new RegExp(v(), "i"); else if (a === "--all") o.all = true; else if (a === "--dry") o.dry = true;
    else if (a === "--on-unavailable") { o.onUnavailable = v(); if (!["warn", "abort", "allow"].includes(o.onUnavailable)) throw new Error("--on-unavailable must be warn, abort or allow"); }
    else if (a === "--timeout-ms") o.timeoutMs = Math.max(200, Number(v()) || 3500); else if (a === "--log") o.log = v(); else if (a === "--api") o.api = v();
    else throw new Error("unknown option " + a);
  }
  if (!cmd.length) throw new Error("usage: afg guard [options] -- <command that starts a wallet MCP server> [its arguments]\n       afg guard --once [options] -- <one command of a wallet> [its arguments]");
  return { opts: o, cmd };
}
/* Windows starts .cmd files (npx, pnpm) only through its shell: one quoted line, so that no argument is re-read */
const winLine = (parts) => parts.map((p) => (/^[A-Za-z0-9_\-./:=@\\]+$/.test(p) ? p : '"' + String(p).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1") + '"')).join(" ");

/** Runs the guard: starts the wallet server and relays. Resolves with the wallet's exit code. */
export function runGuard(argv, io = {}) {
  const { opts, cmd } = parseArgs(argv); if (opts.once) return runOnce(opts, cmd, io);
  const stdin = io.stdin || process.stdin, stdout = io.stdout || process.stdout, err = io.stderr || process.stderr;
  const say = (o) => writeLog(opts, o);
  const child = process.platform === "win32" ? spawn(winLine(cmd), { shell: true, stdio: ["pipe", "pipe", "inherit"], windowsHide: true }) : spawn(cmd[0], cmd.slice(1), { stdio: ["pipe", "pipe", "inherit"] });
  const state = { paid: new Set(), cache: new Map() };
  const toChild = (line) => { if (child.stdin.writable) child.stdin.write(line + "\n"); };
  const toClient = (line) => stdout.write(line + "\n");
  const lines = (stream, each, end) => { let buf = ""; stream.setEncoding("utf8"); stream.on("data", (c) => { buf += c; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) each(l.replace(/\r$/, "")); } }); stream.on("end", () => { if (buf.trim()) each(buf); end && end(); }); };
  const one = async (msg, raw) => {
    if (!msg || msg.method !== "tools/call" || msg.id == null || !msg.params) return toChild(raw);
    let d; try { d = await decideCall(msg.params.name, msg.params.arguments, opts, state); } catch (e) { d = { read: true, forward: true, findings: [], addresses: [], unavailable: "the guard could not read this call: " + String((e && e.message) || e).slice(0, 80) }; }
    if (d.read) say({ tool: msg.params.name, addresses: d.addresses, findings: d.findings, unavailable: d.unavailable, passed_on: d.forward, would_refuse: !!d.would_refuse });
    if (d.unavailable && d.forward && (opts.onUnavailable || "warn") === "warn") err.write("afg guard: " + d.unavailable + "; the call " + msg.params.name + " was passed on, not checked in full\n");
    if (d.would_refuse) err.write("afg guard (dry): would have refused " + msg.params.name + ": " + refusal(d.findings) + "\n");
    if (d.forward) { if (d.read) keep(opts, d); return toChild(raw); }
    err.write("afg guard: refused " + msg.params.name + ": " + (d.findings.map((f) => f.address + " (" + f.finding + ")").join(", ") || d.unavailable) + "\n");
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
