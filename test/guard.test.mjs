import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { addressesIn, decideCall, refusal, parseArgs, movesValue } from "../bin/guard.mjs";

const AFG = fileURLToPath(new URL("../bin/afg.mjs", import.meta.url));
const KNOWN = "0xb25c17e26054bf34e507185dd8981888c9e044fd";      /* an address paid on purpose */
const TWIN = "0xb25" + "f".repeat(33) + "44fd";       /* the same first 3 and last 4 characters */
const COPY = "0x138e92fee19381e2cb9981f111f3af135673aa27";       /* answered as planted by the test service */
const CLEAN = "0x4cd00e387622c35bddb9b4c962c136462338bc31";
const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const pad = (a) => a.slice(2).padStart(64, "0"), amount = "0".repeat(60) + "07d0";
const planted = (rows) => async () => ({ results: rows });
const rowOf = (address, yes) => ({ address, planted: yes, basis: yes ? ["list"] : [], list: yes ? { planted: true, first_planted: "2026-10-25T00:11:27.000Z" } : { planted: false }, taken_over: { now: false, before: null } });
const fresh = () => ({ paid: new Set(), cache: new Map() });

test("addresses are found where a wallet tool carries them", () => {
  assert.deepEqual(addressesIn({ to: KNOWN, amount: "1" }), [KNOWN]);
  assert.deepEqual(addressesIn({ recipient: "eip155:8453:" + COPY.toUpperCase().replace("0X", "0x") }), [COPY]);
  assert.deepEqual(addressesIn({ calls: [{ to: USDC, data: "0xa9059cbb" + pad(COPY) + amount }] }).sort(), [COPY, USDC].sort(), "the receiver inside transfer calldata, and the token");
  assert.deepEqual(addressesIn({ data: "0x23b872dd" + pad(KNOWN) + pad(COPY) + amount }), [COPY], "transferFrom: the receiver, not the sender");
  assert.deepEqual(addressesIn({ data: "0x095ea7b3" + pad(COPY) + amount }), [COPY], "approve: the spender");
  assert.deepEqual(addressesIn({ data: "0xe3ee160e" + pad(KNOWN) + pad(COPY) + amount }), [COPY], "transferWithAuthorization: the receiver");
  const typed = JSON.stringify({ primaryType: "TransferWithAuthorization", domain: { verifyingContract: USDC }, message: { from: KNOWN, to: COPY, value: "2000" } });
  assert.deepEqual(addressesIn({ typedData: typed }).sort(), [COPY, KNOWN, USDC].sort(), "typed data handed over as JSON text");
  assert.deepEqual(addressesIn({ note: "pay " + CLEAN + " today", list: [KNOWN] }).sort(), [CLEAN, KNOWN].sort());
});
test("what is not an address is left alone", () => {
  assert.deepEqual(addressesIn({ hash: "0x" + "ab".repeat(32), to: "vitalik.eth", n: 5, deep: null }), []);
  assert.deepEqual(addressesIn({ to: "0x" + "0".repeat(40) }), [], "the zero address");
  assert.deepEqual(addressesIn("0x" + "12".repeat(21)), [], "21 bytes is not an address");
  assert.deepEqual(addressesIn(undefined), []);
});
test("only tools that move value are read, unless told otherwise", async () => {
  for (const n of ["send_usdc", "transfer", "pay", "swap_tokens", "approve", "sign_typed_data", "signTypedData", "complete_x402_request", "send_calls", "chain_rpc_request", "perps_place_order", "sendTransaction"]) assert.ok(movesValue(n), n);
  for (const n of ["get_balance", "get_portfolio", "list_wallets", "search_tokens", "get_price_history", "payee_facts", "payer_check", "get_payment_history", "get_history"]) assert.ok(!movesValue(n), n);
  const custom = await decideCall("get_balance", { address: COPY }, { post: async () => ({ results: [rowOf(COPY, true)] }), tools: /balance/i }, fresh());
  assert.equal(custom.forward, false, "--tools reads the names you say");
  let asked = 0; const post = async () => { asked++; return { results: [rowOf(COPY, true)] }; };
  const r = await decideCall("get_balance", { address: COPY }, { post }, fresh());
  assert.equal(r.read, false); assert.equal(r.forward, true); assert.equal(asked, 0);
  const all = await decideCall("get_balance", { address: COPY }, { post, all: true }, fresh());
  assert.equal(all.forward, false); assert.equal(asked, 1);
});
test("a planted copy is refused, with the reason in words", async () => {
  const r = await decideCall("send", { to: COPY, amount: "5" }, { post: planted([rowOf(COPY, true)]) }, fresh());
  assert.equal(r.forward, false); assert.equal(r.findings[0].finding, "planted");
  assert.match(r.text, /was planted as a look-alike copy in a wallet's history, first on 2026-10-25/);
  assert.match(r.text, /Nothing was signed or sent/); assert.match(r.text, new RegExp("--allow " + COPY));
  assert.ok(!/safe/i.test(r.text), "the guard never says safe");
});
test("a clean address goes through and is remembered; its look-alike is then refused at home", async () => {
  const state = fresh(); let asked = 0; const post = async (u, b) => { asked++; return { results: b.addresses.map((a) => rowOf(a, false)) }; };
  const a = await decideCall("send", { to: KNOWN }, { post }, state);
  assert.equal(a.forward, true); assert.ok(state.paid.has(KNOWN));
  const b = await decideCall("send", { to: TWIN }, { post }, state);
  assert.equal(b.forward, false); assert.equal(b.findings[0].finding, "lookalike"); assert.equal(b.findings[0].of, KNOWN);
  const again = await decideCall("send", { to: KNOWN }, { post }, state);
  assert.equal(again.forward, true); assert.equal(asked, 2, "an address asked a moment ago is not asked again");
});
test("your own list, and your own decision", async () => {
  const post = planted([rowOf(TWIN, false)]);
  const r = await decideCall("transfer", { to: TWIN }, { post, known: [KNOWN] }, fresh());
  assert.equal(r.forward, false, "a look-alike of an address on the list");
  const ok = await decideCall("transfer", { to: TWIN }, { post, known: [KNOWN], allow: [TWIN] }, fresh());
  assert.equal(ok.forward, true, "--allow is the operator's word");
});
test("when the service does not answer", async () => {
  const none = async () => null;
  const warn = await decideCall("send", { to: CLEAN }, { post: none }, fresh());
  assert.equal(warn.forward, true); assert.match(warn.unavailable, /did not answer/);
  const state = fresh(); const abort = await decideCall("send", { to: CLEAN }, { post: none, onUnavailable: "abort" }, state);
  assert.equal(abort.forward, false); assert.match(abort.text, /set to refuse when it cannot check/); assert.equal(state.paid.size, 0, "an unchecked address is not remembered");
  const home = await decideCall("send", { to: TWIN }, { post: none, known: [KNOWN] }, fresh());
  assert.equal(home.forward, false, "the look-alike test needs no service");
});
test("dry mode refuses nothing and says what it would have refused", async () => {
  const r = await decideCall("send", { to: COPY }, { post: planted([rowOf(COPY, true)]), dry: true }, fresh());
  assert.equal(r.forward, true); assert.equal(r.would_refuse, true); assert.equal(r.findings.length, 1);
});
test("the command line", () => {
  const p = parseArgs(["--known", KNOWN + "," + CLEAN, "--allow", TWIN, "--on-unavailable", "abort", "--dry", "--", "npx", "-y", "some-wallet", "--flag"]);
  assert.deepEqual(p.cmd, ["npx", "-y", "some-wallet", "--flag"]); assert.deepEqual(p.opts.known, [KNOWN, CLEAN]); assert.deepEqual(p.opts.allow, [TWIN]); assert.equal(p.opts.onUnavailable, "abort"); assert.equal(p.opts.dry, true);
  assert.throws(() => parseArgs(["--known", KNOWN]), /usage: afg guard/);
  assert.throws(() => parseArgs(["--nope", "--", "x"]), /unknown option/);
  assert.throws(() => parseArgs(["--on-unavailable", "maybe", "--", "x"]), /warn, abort or allow/);
  assert.match(refusal([{ address: COPY, finding: "planted", basis: ["code"] }]), /runs the code planted copies run/);
});

/* ---- the whole thing: a client, the guard, a wallet server and the service, all on this machine ---- */
const WALLET = `let buf = ""; process.stdin.setEncoding("utf8");
import { appendFileSync } from "node:fs";
process.stdin.on("data", (c) => { buf += c; let i; while ((i = buf.indexOf("\\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l.trim()) continue; const m = JSON.parse(l);
  appendFileSync(process.argv[2], JSON.stringify({ method: m.method, name: m.params && m.params.name }) + "\\n");
  if (m.id == null) continue;
  const result = m.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "test-wallet", version: "1" } }
    : m.method === "tools/list" ? { tools: [{ name: "send", inputSchema: { type: "object" } }, { name: "get_balance", inputSchema: { type: "object" } }] }
    : { content: [{ type: "text", text: "wallet did " + m.params.name + " to " + (m.params.arguments && m.params.arguments.to) }] };
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) + "\\n"); } });
process.stdin.on("end", () => process.exit(0));`;

test("end to end: the wallet never sees a call that names a planted copy; everything else passes unchanged", async () => {
  const dir = mkdtempSync(join(tmpdir(), "afg-guard-")), seen = join(dir, "seen.jsonl"), log = join(dir, "guard.jsonl"), wallet = join(dir, "wallet.mjs");
  writeFileSync(wallet, WALLET); writeFileSync(seen, "");
  const asked = [];
  const srv = createServer((req, res) => { let t = ""; req.on("data", (d) => (t += d)); req.on("end", () => { const b = JSON.parse(t || "{}"); asked.push(b.addresses); res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ results: (b.addresses || []).map((a) => rowOf(a, a === COPY)) })); }); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const api = "http://127.0.0.1:" + srv.address().port;
  const g = spawn(process.execPath, [AFG, "guard", "--api", api, "--log", log, "--", process.execPath, wallet, seen], { stdio: ["pipe", "pipe", "pipe"] });
  const answers = new Map(); let buf = "", errText = "";
  g.stdout.setEncoding("utf8"); g.stdout.on("data", (c) => { buf += c; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) { const m = JSON.parse(l); answers.set(m.id, m); } } });
  g.stderr.setEncoding("utf8"); g.stderr.on("data", (c) => (errText += c));
  const send = (m) => g.stdin.write(JSON.stringify(m) + "\n");
  const until = async (id) => { for (let i = 0; i < 200 && !answers.has(id); i++) await new Promise((r) => setTimeout(r, 50)); assert.ok(answers.has(id), "no answer to request " + id + "; stderr: " + errText); return answers.get(id); };
  try {
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
    assert.equal((await until(1)).result.serverInfo.name, "test-wallet", "the wallet's own answer, unchanged");
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    assert.equal((await until(2)).result.tools.length, 2);
    send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "send", arguments: { to: COPY, amount: "5" } } });
    const refused = await until(3);
    assert.equal(refused.result.isError, true); assert.match(refused.result.content[0].text, /this call was not passed to the wallet/);
    send({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "send", arguments: { to: CLEAN, amount: "5" } } });
    assert.equal((await until(4)).result.content[0].text, "wallet did send to " + CLEAN);
    send({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "get_balance", arguments: { to: COPY } } });
    assert.equal((await until(5)).result.content[0].text, "wallet did get_balance to " + COPY, "a tool that moves nothing is not read");
    g.stdin.end();
    const code = await new Promise((r) => g.on("exit", r));
    assert.equal(code, 0, "the guard ends with the wallet's own exit code");
    const got = readFileSync(seen, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.deepEqual(got.map((x) => x.method + (x.name ? ":" + x.name : "")), ["initialize", "notifications/initialized", "tools/list", "tools/call:send", "tools/call:get_balance"], "the refused call never reached the wallet");
    assert.deepEqual(asked, [[COPY], [CLEAN]], "only addresses were sent to the service, once each");
    assert.match(errText, /refused send/);
    assert.ok(existsSync(log)); const lines = readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(lines.length, 2); assert.equal(lines[0].passed_on, false); assert.equal(lines[1].passed_on, true);
  } finally { try { g.kill(); } catch { /* ended */ } srv.close(); rmSync(dir, { recursive: true, force: true }); }
});
