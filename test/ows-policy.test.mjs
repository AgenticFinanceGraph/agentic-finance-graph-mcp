import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { symlinkSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { addressesOf, decodeEvmTx, lookalike, decide, rlpItem } from "../bin/ows-policy.mjs";

const EXE = fileURLToPath(new URL("../bin/ows-policy.mjs", import.meta.url));
const COPY = "0x30a6d66a5dbd584275de09df4cda77721272641e", REAL = "0x30a6cb91000000000000000000000000aaaa641e", OTHER = "0x4cd00e387622c35bddb9b4c962c136462338bc31";
const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

/* a small RLP writer, for the test's own transactions */
const hx = (h) => Buffer.from(String(h).replace(/^0x/, ""), "hex");
const num = (n) => { let h = BigInt(n).toString(16); if (h === "0") return Buffer.alloc(0); if (h.length % 2) h = "0" + h; return Buffer.from(h, "hex"); };
const enc = (v) => { if (Array.isArray(v)) { const b = Buffer.concat(v.map(enc)); return Buffer.concat([lenPrefix(b.length, 0xc0), b]); } if (v.length === 1 && v[0] < 0x80) return v; return Buffer.concat([lenPrefix(v.length, 0x80), v]); };
const lenPrefix = (n, base) => { if (n < 56) return Buffer.from([base + n]); const l = num(n); return Buffer.concat([Buffer.from([base + 55 + l.length]), l]); };
const word = (a) => "0".repeat(24) + a.replace(/^0x/, "").toLowerCase();
const type2 = (to, value, data) => "0x02" + enc([num(8453), num(7), num(1000000), num(2000000), num(60000), hx(to), num(value), hx(data), []]).toString("hex");
const legacy = (to, value, data) => "0x" + enc([num(7), num(1000000), num(21000), hx(to), num(value), hx(data), num(8453), Buffer.alloc(0), Buffer.alloc(0)]).toString("hex");
const type4 = (to, value, data) => "0x04" + enc([num(8453), num(7), num(1), num(2), num(60000), hx(to), num(value), hx(data), [], [[num(8453), hx(OTHER), num(0), num(0), num(1), num(1)]]]).toString("hex");
const ctxTx = (raw_hex, extra = {}) => ({ chain_id: "eip155:8453", wallet_id: "w", api_key_id: "k", request_type: "sign_transaction", transaction: { effects: [], raw_hex }, spending: {}, timestamp: "2026-12-04T18:00:00Z", ...extra });
const ctxTyped = (td, extra = {}) => ({ chain_id: "eip155:8453", wallet_id: "w", api_key_id: "k", request_type: "sign_typed_data", typed_data: { raw_json: JSON.stringify(td), domain_chain_id: 8453 }, spending: {}, timestamp: "2026-12-04T18:00:00Z", ...extra });
const x402 = (to) => ({ domain: { name: "USD Coin", version: "2", chainId: 8453, verifyingContract: USDC }, primaryType: "TransferWithAuthorization", message: { from: OTHER, to, value: "10000", validAfter: "0", validBefore: "9999999999", nonce: "0x" + "11".repeat(32) } });

test("the RLP reader reads strings and nested lists", () => {
  const b = enc([num(1), hx("0xabcdef"), [num(2), Buffer.alloc(0)], Buffer.alloc(60, 7)]);
  const [v, end] = rlpItem(new Uint8Array(b), 0);
  assert.equal(end, b.length); assert.equal(v.length, 4); assert.equal(v[2].length, 2); assert.equal(v[3].length, 60);
});

test("a type 2 transaction: receiver, value and data", () => {
  const t = decodeEvmTx(type2(OTHER, 5n * 10n ** 15n, "0x"));
  assert.deepEqual([t.type, t.to, t.value, t.data], [2, OTHER, 5n * 10n ** 15n, ""]);
});

test("who gets paid: a plain transfer, a token transfer, transferFrom, an approval, a legacy and a type 4 transaction", () => {
  assert.deepEqual(addressesOf(ctxTx(type2(COPY, 1n, "0x"))), [{ address: COPY, role: "receiver of a transfer" }]);
  assert.deepEqual(addressesOf(ctxTx(type2(USDC, 0n, "0xa9059cbb" + word(COPY) + "0".repeat(60) + "2710"))), [{ address: COPY, role: "receiver of a token transfer" }]);
  assert.deepEqual(addressesOf(ctxTx(type2(USDC, 0n, "0x23b872dd" + word(OTHER) + word(COPY) + "0".repeat(60) + "2710"))), [{ address: COPY, role: "receiver of a token transfer" }]);
  assert.deepEqual(addressesOf(ctxTx(type2(USDC, 0n, "0x095ea7b3" + word(COPY) + "f".repeat(64)))), [{ address: COPY, role: "spender of an approval" }]);
  assert.deepEqual(addressesOf(ctxTx(legacy(COPY, 9n, "0x"))), [{ address: COPY, role: "receiver of a transfer" }]);
  assert.deepEqual(addressesOf(ctxTx(type4(COPY, 9n, "0x"))), [{ address: COPY, role: "receiver of a transfer" }]);
});

test("nothing to check: a contract call without value, a message, a balance read", () => {
  assert.deepEqual(addressesOf(ctxTx(type2(USDC, 0n, "0x12345678" + "00".repeat(32)))), []);
  assert.deepEqual(addressesOf({ chain_id: "eip155:8453", request_type: "sign_message", transaction: { effects: [], raw_hex: "0x68656c6c6f" } }), []);
  assert.deepEqual(addressesOf({ chain_id: "eip155:8453", request_type: "read_balance" }), []);
});

test("typed data: the receiver of an x402 authorization, the spender of a permit, a Permit2 witness", () => {
  assert.deepEqual(addressesOf(ctxTyped(x402(COPY))), [{ address: COPY, role: "receiver of a signed transfer" }]);
  assert.deepEqual(addressesOf(ctxTyped({ primaryType: "Permit", message: { owner: OTHER, spender: COPY, value: "1", nonce: "0", deadline: "1" } })), [{ address: COPY, role: "spender of a permit" }]);
  assert.deepEqual(addressesOf(ctxTyped({ primaryType: "PermitWitnessTransferFrom", message: { permitted: { token: USDC, amount: "1" }, spender: OTHER, nonce: "1", deadline: "1", witness: { to: COPY } } })).map((x) => x.address), [OTHER, COPY]);
  assert.deepEqual(addressesOf(ctxTyped({ primaryType: "Order", message: { maker: OTHER } })), []);
  assert.deepEqual(addressesOf({ chain_id: "eip155:8453", request_type: "sign_typed_data", typed_data: { raw_json: "{not json" } }), []);
});

test("look-alike at home: the first 3 and last 4 characters of a different address", () => {
  assert.equal(lookalike(COPY, REAL), true); assert.equal(lookalike(COPY, COPY), false); assert.equal(lookalike(COPY, OTHER), false);
  assert.equal(lookalike(COPY.toUpperCase().replace("0X", "0x"), REAL), true);
});

const fakePost = (answer, seen = []) => async (url, body) => { seen.push({ url, body }); if (answer === "down") return null; return (answer.status || 200) === 200 ? answer.body : null; };
const planted = (a, yes, extra = {}) => ({ status: 200, body: { ok: true, results: [{ address: a, planted: yes, basis: yes ? ["list"] : [], list: { planted: !!yes, first_planted: yes ? "2026-06-13T11:45:49.000Z" : null }, code: { planted: false }, taken_over: { now: false, before: null }, dead_end: null, ...extra }] } });

test("a planted copy is refused, with the address, the reason and the date", async () => {
  const seen = []; const r = await decide(ctxTyped(x402(COPY)), { post: fakePost(planted(COPY, true), seen), api: "http://x" });
  assert.equal(r.allow, false); assert.match(r.reason, /0x30a6d66a.*planted as a look-alike copy.*2026-06-13/);
  assert.deepEqual(seen[0].body, { addresses: [COPY] }); assert.equal(seen[0].url, "http://x/api/planted");
});

test("a copy found by its account's code is refused", async () => {
  const r = await decide(ctxTx(type2(COPY, 1n, "0x")), { post: fakePost({ status: 200, body: { results: [{ address: COPY, planted: true, basis: ["code"], list: { planted: false }, code: { planted: true } }] } }) });
  assert.equal(r.allow, false); assert.match(r.reason, /runs the code planted copies run/);
});

test("an address that is not planted is allowed, and the answer says what it does not say", async () => {
  const r = await decide(ctxTyped(x402(OTHER)), { post: fakePost(planted(OTHER, false)) });
  assert.equal(r.allow, true); assert.match(r.reason, /That is all this says/);
});

test("the wallet's own list: a twin of a known payee is refused without any call; a known payee itself goes on to the service", async () => {
  const seen = [];
  const r = await decide(ctxTyped(x402(COPY), { policy_config: { known_payees: [REAL, OTHER] } }), { post: fakePost(planted(COPY, false), seen) });
  assert.equal(r.allow, false); assert.match(r.reason, /first and last characters of 0x30a6cb91/); assert.equal(seen.length, 0);
  const k = await decide(ctxTyped(x402(REAL), { policy_config: { known_payees: [REAL] } }), { post: fakePost(planted(REAL, false), seen) });
  assert.equal(k.allow, true); assert.equal(seen.length, 1);
});

test("when the service is silent the operator's choice decides: allow by default, deny when asked", async () => {
  const a = await decide(ctxTyped(x402(OTHER)), { post: fakePost("down") });
  assert.equal(a.allow, true); assert.match(a.reason, /did not answer in time; allowed/);
  const d = await decide(ctxTyped(x402(OTHER), { policy_config: { on_no_answer: "deny" } }), { post: fakePost("down") });
  assert.equal(d.allow, false); assert.match(d.reason, /refused by the policy's on_no_answer/);
  const half = await decide(ctxTyped(x402(OTHER), { policy_config: { on_no_answer: "deny" } }), { post: fakePost(planted(OTHER, null)) });
  assert.equal(half.allow, false); assert.match(half.reason, /could not be read in full/);
  const s = await decide(ctxTyped(x402(OTHER)), { post: fakePost({ status: 503, body: {} }) });
  assert.equal(s.allow, true);
});

test("another chain is allowed and said to be unchecked; a request that cannot be read follows on_no_answer; no request is a denial", async () => {
  const o = await decide({ ...ctxTyped(x402(COPY)), chain_id: "eip155:1" }, { post: fakePost(planted(COPY, true)) });
  assert.equal(o.allow, true); assert.match(o.reason, /eip155:1 is not checked/);
  const bad = await decide(ctxTx("0xzz"), { post: fakePost(planted(COPY, true)) });
  assert.equal(bad.allow, true); assert.match(bad.reason, /could not be read/);
  const badDeny = await decide(ctxTx("0x02c0", { policy_config: { on_no_answer: "deny" } }), { post: fakePost(planted(COPY, true)) });
  assert.equal(badDeny.allow, false);
  assert.equal((await decide(null)).allow, false);
});

/* the program itself: stdin in, one line of JSON out, exit 0, also when started through a link */
const run = (exe, input, env = {}) => new Promise((resolve) => { const p = spawn(process.execPath, [exe], { env: { ...process.env, ...env } }); let out = ""; const t0 = Date.now(); p.stdout.on("data", (d) => (out += d)); p.on("close", (code) => resolve({ code, out, ms: Date.now() - t0 })); p.stdin.end(input); });
const withServer = async (handler, fn) => { const s = createServer(handler); await new Promise((r) => s.listen(0, "127.0.0.1", r)); try { return await fn("http://127.0.0.1:" + s.address().port); } finally { s.closeAllConnections?.(); await new Promise((r) => s.close(r)); } };

test("as a program: a planted copy -> {allow:false}, exit 0; the service is asked once with the address", async () => {
  let asked = null;
  const r = await withServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => { asked = { url: req.url, body: JSON.parse(b) }; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(planted(COPY, true).body)); }); },
    (api) => run(EXE, JSON.stringify(ctxTyped(x402(COPY), { policy_config: { api } }))));
  assert.equal(r.code, 0); const j = JSON.parse(r.out); assert.equal(j.allow, false); assert.deepEqual(asked, { url: "/api/planted", body: { addresses: [COPY] } });
});

test("as a program through a link in another folder (the way a package manager installs it)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "afg-ows-")); const link = join(dir, "afg-ows-policy");
  try { try { symlinkSync(EXE, link); } catch { return; /* no right to make links on this machine: nothing to test */ }
    const r = await run(link, JSON.stringify({ chain_id: "eip155:1", request_type: "sign_message" }));
    assert.equal(r.code, 0); assert.equal(JSON.parse(r.out).allow, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("as a program: a service that hangs is answered inside the engine's five seconds, by the operator's choice", async () => {
  const hang = (req, res) => { req.resume(); /* never answers */ };
  const a = await withServer(hang, (api) => run(EXE, JSON.stringify(ctxTyped(x402(OTHER), { policy_config: { api, timeout_ms: 600 } }))));
  assert.equal(a.code, 0); assert.equal(JSON.parse(a.out).allow, true); assert.ok(a.ms < 4900, "answered in " + a.ms + " ms");
  const d = await withServer(hang, (api) => run(EXE, JSON.stringify(ctxTyped(x402(OTHER), { policy_config: { api, timeout_ms: 600, on_no_answer: "deny" } }))));
  assert.equal(JSON.parse(d.out).allow, false);
});

test("as a program: input that is not JSON is a denial in JSON, exit 0", async () => {
  const r = await run(EXE, "not json"); assert.equal(r.code, 0); assert.deepEqual(JSON.parse(r.out), { allow: false, reason: "Agentic Finance Graph: the request is not JSON" });
});
