/* 0.7.0: what the guard has refused since 0.6.0, the x402 hook and the wallet policy refuse too: a wallet that was taken over, and an address nobody can spend from */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makePayeeHook, checkPayee, FINDINGS } from "../bin/x402-payee-hook.mjs";
import { decide } from "../bin/ows-policy.mjs";

const PAYEE = "0x4cd00e387622c35bddb9b4c962c136462338bc31", BURN = "0x000000000000000000000000000000000000dead", USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
/* a row as our server answers it: free = nothing found */
const row = (address, o = {}) => ({ ok: true, address, planted: false, basis: [], list: { planted: false }, taken_over: { now: false, before: null }, dead_end: null, as_of: "2027-01-01T02:00:00.000Z", ...o });
const NOW = { taken_over: { now: true, before: null } }, BEFORE = { taken_over: { now: false, before: { first_seen: "2026-12-06T08:00:00.000Z" } } }, COLLECTS = { taken_over: { now: true, takes_from_others: true, before: null } }, END = (kind) => ({ dead_end: { kind } });
const fetchOf = (r) => async () => ({ ok: true, status: 200, json: async () => r }), ctx = (payTo) => ({ selectedRequirements: { scheme: "exact", network: "eip155:8453", asset: USDC, amount: "2000", payTo } });
const pays = (to, r, o = {}) => makePayeeHook({ fetchImpl: fetchOf(r), ...o })(ctx(to));
const signed = (primaryType, message, r, cfg = {}) => decide({ chain_id: "eip155:8453", request_type: "sign_typed_data", typed_data: { raw_json: JSON.stringify({ primaryType, message }) }, policy_config: cfg }, { post: async () => ({ results: [r] }) });
const transfer = (to, r, cfg) => signed("TransferWithAuthorization", { to }, r, cfg), permit = (spender, r, cfg) => signed("Permit", { spender }, r, cfg);

test("the x402 hook: a taken-over payee aborts with no option set, and the reason says which of the three it is", async () => {
  assert.ok(FINDINGS.includes("taken_over") && FINDINGS.includes("dead_end"));
  const a = await pays(PAYEE, row(PAYEE, NOW)), b = await pays(PAYEE, row(PAYEE, BEFORE)), c = await pays(PAYEE, row(PAYEE, COLLECTS));
  for (const r of [a, b, c]) { assert.equal(r.abort, true); assert.match(r.reason, new RegExp("^Agentic Finance Graph: " + PAYEE)); assert.match(r.reason, /Ask the party you pay for another address/); }
  assert.match(a.reason, /does not keep what it is paid/); assert.match(b.reason, /was taken over before, first seen on 2026-12-06/); assert.match(c.reason, /takes in the money of other people's wallets/);
});
test("the x402 hook: an address nobody can spend from aborts; whoever lists it pays it on purpose", async () => {
  const r = await pays(BURN, row(BURN, END("burn address"))); assert.equal(r.abort, true); assert.match(r.reason, /is a burn address/); assert.match((await pays(USDC, row(USDC, END("token contract")))).reason, /contract of a token/);
  assert.equal(await pays(BURN, row(BURN, END("burn address")), { knownPayees: [BURN] }), undefined); assert.equal((await pays(PAYEE, row(PAYEE, NOW), { knownPayees: [PAYEE] })).abort, true, "a payee on the list can be hijacked like any other");
});
test("the x402 hook: whoever names abortOn decides, and the finding stands in the log", async () => {
  const logs = [], o = { abortOn: ["planted", "lookalike"], log: (x) => logs.push(x) }; assert.equal(await pays(PAYEE, row(PAYEE, NOW), o), undefined); assert.deepEqual(logs[0].findings, ["taken_over"]); assert.match(logs[0].reason, /found and not in abortOn: taken_over/); assert.equal(logs[0].taken_over.now, true);
});
test("the x402 hook: what was not read is not a no", async () => {
  for (const t of [undefined, null, { now: null, before: null }]) { const logs = [], r = await checkPayee({ payTo: PAYEE, fetchImpl: fetchOf(row(PAYEE, { taken_over: t })) }); assert.deepEqual(r.findings, []); assert.deepEqual(r.unavailable, ["taken_over"]);
    assert.equal(await pays(PAYEE, row(PAYEE, { taken_over: t }), { log: (x) => logs.push(x) }), undefined); assert.match(logs[0].reason, /^WARN .*taken over/); assert.equal((await pays(PAYEE, row(PAYEE, { taken_over: t }), { onUnavailable: "abort" })).abort, true); }
  const ok = []; assert.equal(await pays(PAYEE, row(PAYEE), { log: (x) => ok.push(x) }), undefined); assert.match(ok[0].reason, /^not a planted copy/);
});
test("the wallet policy: a receiver that was taken over is denied, and so is one nobody can spend from", async () => {
  for (const [o, w] of [[NOW, /does not keep what it is paid/], [BEFORE, /was taken over before/], [COLLECTS, /takes in the money of other people's wallets/]]) { const r = await transfer(PAYEE, row(PAYEE, o)); assert.equal(r.allow, false); assert.match(r.reason, w); assert.match(r.reason, /receiver of a signed transfer/); }
  const d = await transfer(BURN, row(BURN, END("burn address"))); assert.equal(d.allow, false); assert.match(d.reason, /burn address/); assert.equal((await transfer(BURN, row(BURN, END("burn address")), { known_payees: [BURN] })).allow, true); assert.equal((await transfer(PAYEE, row(PAYEE))).allow, true);
});
test("the wallet policy: a spender is no receiver: taken over is denied, a contract everybody uses is not", async () => {
  assert.equal((await permit(PAYEE, row(PAYEE, NOW))).allow, false); assert.equal((await permit(USDC, row(USDC, END("shared contract")))).allow, true); assert.equal((await permit(BURN, row(BURN, END("burn address")))).allow, false);
});
test("the wallet policy: what was not read follows on_no_answer", async () => { for (const [c, a] of [[{}, true], [{ on_no_answer: "deny" }, false]]) { const r = await transfer(PAYEE, row(PAYEE, { taken_over: { now: null } }), c); assert.equal(r.allow, a); assert.match(r.reason, /could not be read in full/); } });
test("one place for the reading and the words: all three programs use it", () => {
  for (const f of ["guard", "x402-payee-hook", "ows-policy"]) { const s = readFileSync(new URL("../bin/" + f + ".mjs", import.meta.url), "utf8"); assert.match(s, /from "\.\/payee-facts\.mjs"/, f); assert.doesNotMatch(s, /does not keep what it is paid/, f); }
  assert.ok(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).files.some((x) => /^bin\/?$|payee-facts/.test(x)), "the file is in the package");
});
