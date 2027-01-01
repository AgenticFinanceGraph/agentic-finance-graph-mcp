import { test } from "node:test";
import assert from "node:assert/strict";
import { makePayeeHook, checkPayee, lookalike, hostOf, reasonOf, FINDINGS, API } from "../bin/x402-payee-hook.mjs";
import { lookalike as owsLookalike } from "../bin/ows-policy.mjs";

const PAID = "0x30a6cb91000000000000000000000000aaaa641e", COPY = "0x30a6d66a5dbd584275de09df4cda77721272641e", OTHER = "0x4cd00e387622c35bddb9b4c962c136462338bc31";
const ctx = (payTo, extra = {}) => ({ selectedRequirements: { scheme: "exact", network: "eip155:8453", asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", amount: "2000", payTo, ...extra.req }, paymentRequired: extra.resource ? { resource: { url: extra.resource } } : undefined });
/* a fetch that answers from a table and records what was asked */
const fake = (table) => { const asked = []; const f = async (url, init) => { asked.push((init && init.method) + " " + url); const k = Object.keys(table).find((p) => url.includes(p)); const v = k ? table[k] : null;
    if (v instanceof Error) throw v; if (v == null) return { ok: false, status: 404, json: async () => ({}) }; if (typeof v === "number") return { ok: false, status: v, json: async () => ({}) }; return { ok: true, status: 200, json: async () => v }; }; f.asked = asked; return f; };
const planted = (address, yes, basis = ["list"]) => ({ ok: true, address, planted: yes, basis: yes ? basis : [], list: { planted: yes && basis.includes("list"), first_planted: yes ? "2026-06-06T14:30:45.000Z" : null, last_planted: yes ? "2026-12-11T09:33:41.000Z" : null }, taken_over: { now: false, before: null }, dead_end: null, as_of: "2026-12-11T15:00:00.000Z" });
const seller = (match) => ({ ok: true, host_check: { match }, as_of: "2026-12-11T15:00:00.000Z" });

test("with no options at all: a planted copy aborts, and the reason says what was measured", async () => {
  const f = fake({ "/api/planted": planted(COPY, true) }), logs = [];
  const r = await makePayeeHook({ fetchImpl: f, log: (o) => logs.push(o) })(ctx(COPY));
  assert.equal(r.abort, true); assert.match(r.reason, /planted as a look-alike copy in a wallet's history, first on 2026-06-06/); assert.match(r.reason, /Compare all 40 characters/);
  assert.deepEqual(f.asked, ["GET " + API + "/api/planted?address=" + COPY]);
  assert.equal(logs.length, 1); assert.equal(logs[0].decision, "abort"); assert.deepEqual(logs[0].findings, ["planted"]);
});

test("an account that runs the code of planted copies aborts with its own sentence", async () => {
  const r = await makePayeeHook({ fetchImpl: fake({ "/api/planted": planted(COPY, true, ["code"]) }) })(ctx(COPY));
  assert.equal(r.abort, true); assert.match(r.reason, /runs the code planted copies run/);
});

test("an address that is not planted goes on: the hook returns nothing and the log says what the answer covers", async () => {
  const f = fake({ "/api/planted": planted(OTHER, false) }), logs = [];
  assert.equal(await makePayeeHook({ fetchImpl: f, log: (o) => logs.push(o) })(ctx(OTHER)), undefined);
  assert.equal(logs[0].decision, "allow"); assert.match(logs[0].reason, /That is all this says/); assert.equal(logs[0].planted.value, false);
});

test("only the address leaves the client, and the site's host when the page is known: never the amount, the asset or the path", async () => {
  const f = fake({ "/api/planted": planted(OTHER, false), "/api/seller": seller("listed_for_this_site") });
  await makePayeeHook({ fetchImpl: f })(ctx(OTHER, { resource: "https://Shop.Example.com/private/path?customer=42" }));
  assert.deepEqual(f.asked.sort(), ["GET " + API + "/api/planted?address=" + OTHER, "GET " + API + "/api/seller?address=" + OTHER + "&site=shop.example.com"].sort());
});

test("a look-alike of an address on the client's own list aborts at home, with no call to anybody", async () => {
  const f = fake({ "/api/planted": planted(COPY, false) });
  const r = await makePayeeHook({ fetchImpl: f, knownPayees: [PAID] })(ctx(COPY));
  assert.equal(r.abort, true); assert.match(r.reason, new RegExp(PAID)); assert.match(r.reason, /is a different address/); assert.deepEqual(f.asked, []);
});

test("an address on the client's own list is never a look-alike of the list", async () => {
  const f = fake({ "/api/planted": planted(PAID, false) });
  assert.equal(await makePayeeHook({ fetchImpl: f, knownPayees: [PAID, COPY] })(ctx(PAID)), undefined);
});

test("the hook remembers what it let through: a later look-alike of it is refused without a call", async () => {
  const f = fake({ "/api/planted": planted(PAID, false) }), hook = makePayeeHook({ fetchImpl: f });
  assert.equal(await hook(ctx(PAID)), undefined); assert.equal(f.asked.length, 1);
  const r = await hook(ctx(COPY)); assert.equal(r.abort, true); assert.match(r.reason, /this client paid before/); assert.equal(f.asked.length, 1);
  assert.equal(await hook(ctx(PAID)), undefined);                       /* the same address again is fine */
});

test("remember: false keeps no memory", async () => {
  const f = fake({ "/api/planted": planted(PAID, false) }), hook = makePayeeHook({ fetchImpl: f, remember: false });
  await hook(ctx(PAID)); assert.equal(await hook(ctx(COPY)), undefined); assert.equal(f.asked.length, 2);
});

test("a refused address is not remembered", async () => {
  const f = fake({ ["address=" + COPY]: planted(COPY, true), ["address=" + PAID]: planted(PAID, false) }), hook = makePayeeHook({ fetchImpl: f });
  assert.equal((await hook(ctx(COPY))).abort, true);
  assert.equal(await hook(ctx(PAID)), undefined);                       /* PAID looks like COPY, and COPY was never let through */
});

test("another network than Base stops and calls nobody; with onUncheckable warn it goes on and says so", async () => {
  const f = fake({}), logs = [], other = ctx(COPY, { req: { network: "eip155:1" } });
  const r = await makePayeeHook({ fetchImpl: f, log: (o) => logs.push(o) })(other); assert.equal(r.abort, true); assert.match(r.reason, /not checked.*eip155:1/); assert.equal(logs[0].unchecked, true);
  assert.equal(await makePayeeHook({ fetchImpl: f, onUncheckable: "warn", log: (o) => logs.push(o) })(other), undefined);
  assert.deepEqual(f.asked, []); assert.match(logs[1].reason, /^WARN not checked/); assert.throws(() => makePayeeHook({ onUncheckable: "yes" }), /onUncheckable/);
});

test("payTo that is not an address aborts", async () => {
  const r = await makePayeeHook({ fetchImpl: fake({}) })(ctx("0x1234"));
  assert.equal(r.abort, true); assert.equal(r.reason, "payTo is not an address");
});

test("when the service does not answer: the default goes on and says WARN; abort fails closed; allow goes on silently", async () => {
  for (const down of [new Error("network down"), 500, { ok: true }]) {
    const logs = [];
    assert.equal(await makePayeeHook({ fetchImpl: fake({ "/api/planted": down }), log: (o) => logs.push(o) })(ctx(OTHER)), undefined);
    assert.match(logs[0].reason, /^WARN Agentic Finance Graph: the planted-copy check did not answer/);
    const closed = await makePayeeHook({ fetchImpl: fake({ "/api/planted": down }), onUnavailable: "abort" })(ctx(OTHER));
    assert.equal(closed.abort, true); assert.match(closed.reason, /did not answer/);
    const silent = [];
    assert.equal(await makePayeeHook({ fetchImpl: fake({ "/api/planted": down }), onUnavailable: "allow", log: (o) => silent.push(o) })(ctx(OTHER)), undefined);
    assert.doesNotMatch(silent[0].reason, /^WARN/);
  }
});

test("a call that never answers is cut at timeoutMs", async () => {
  const never = (url, init) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new Error("aborted"))));
  const t0 = Date.now(), logs = [];
  assert.equal(await makePayeeHook({ fetchImpl: never, timeoutMs: 120, log: (o) => logs.push(o) })(ctx(OTHER)), undefined);
  assert.ok(Date.now() - t0 < 2000); assert.match(logs[0].reason, /^WARN/);
});

test("the site check is reported and aborts only when asked", async () => {
  for (const [match, finding] of [["site_listed_with_other_addresses", "site_other_addresses"], ["domain_listed_with_other_addresses", "site_other_addresses"], ["listed_for_another_site", "other_site"]]) {
    const table = { "/api/planted": planted(OTHER, false), "/api/seller": seller(match) }, logs = [];
    assert.equal(await makePayeeHook({ fetchImpl: fake(table), log: (o) => logs.push(o) })(ctx(OTHER, { resource: "https://shop.example.com/x" })), undefined);
    assert.deepEqual(logs[0].findings, [finding]); assert.equal(logs[0].site.match, match); assert.match(logs[0].reason, /found and not in abortOn/);
    const r = await makePayeeHook({ fetchImpl: fake(table), abortOn: ["planted", "lookalike", finding] })(ctx(OTHER, { resource: "https://shop.example.com/x" }));
    assert.equal(r.abort, true); assert.match(r.reason, /public directory of x402 services/); assert.match(r.reason, /shop\.example\.com/);
  }
  for (const match of ["listed_for_this_site", "listed_for_same_domain", "not_known"]) {
    const logs = [];
    await makePayeeHook({ fetchImpl: fake({ "/api/planted": planted(OTHER, false), "/api/seller": seller(match) }), abortOn: FINDINGS, log: (o) => logs.push(o) })(ctx(OTHER, { resource: "https://shop.example.com/x" }));
    assert.equal(logs[0].decision, "allow"); assert.deepEqual(logs[0].findings, []);
  }
});

test("site: false asks one question less; a site check that fails never stops a payment by itself", async () => {
  const f = fake({ "/api/planted": planted(OTHER, false), "/api/seller": seller("listed_for_another_site") });
  await makePayeeHook({ fetchImpl: f, site: false })(ctx(OTHER, { resource: "https://shop.example.com/x" })); assert.equal(f.asked.length, 1);
  const logs = [];
  assert.equal(await makePayeeHook({ fetchImpl: fake({ "/api/planted": planted(OTHER, false), "/api/seller": 503 }), abortOn: FINDINGS, onUnavailable: "abort", log: (o) => logs.push(o) })(ctx(OTHER, { resource: "https://shop.example.com/x" })), undefined);
  assert.deepEqual(logs[0].unavailable, ["site (HTTP 503)"]);
});

test("bad options are refused before any payment", () => {
  assert.throws(() => makePayeeHook({ abortOn: ["block"] }), /unknown finding/);
  assert.throws(() => makePayeeHook({ abortOn: "planted" }), /list of findings/);
  assert.throws(() => makePayeeHook({ onUnavailable: "retry" }), /onUnavailable/);
  assert.throws(() => makePayeeHook({ knownPayees: ["0x12"] }), /knownPayees/);
});

test("checkPayee gives the same answer to a client that is not built on @x402/core, and never throws", async () => {
  const r = await checkPayee({ payTo: COPY, resource: "https://shop.example.com/a", knownPayees: [PAID], fetchImpl: fake({ "/api/planted": planted(COPY, true), "/api/seller": seller("not_known") }) });
  assert.deepEqual(r.findings, ["lookalike", "planted"]); assert.equal(r.lookalike_of, PAID); assert.equal(r.planted.value, true); assert.equal(r.site.match, "not_known"); assert.deepEqual(r.unavailable, []);
  const down = await checkPayee({ payTo: OTHER, resource: "https://shop.example.com/a", fetchImpl: fake({ "/api/planted": new Error("x"), "/api/seller": new Error("y") }) });
  assert.deepEqual(down.findings, []); assert.equal(down.planted, null); assert.equal(down.unavailable.length, 2);
  assert.deepEqual((await checkPayee({ payTo: "nope" })).findings, ["not_an_address"]);
  assert.equal((await checkPayee({ payTo: OTHER, network: "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp" })).checked, false);
});

test("the look-alike rule is the one of the wallet policy, and hostOf reads only http pages", () => {
  for (const [a, b] of [[COPY, PAID], [PAID, COPY], [PAID, PAID], [OTHER, PAID], ["0x30a", PAID], [COPY.toUpperCase().replace("0X", "0x"), PAID]]) assert.equal(lookalike(a, b), owsLookalike(a, b), a + " " + b);
  assert.equal(lookalike(COPY, PAID), true); assert.equal(lookalike(PAID, PAID), false); assert.equal(lookalike(OTHER, PAID), false);
  assert.equal(hostOf("https://API.Example.com:8443/x?y=1"), "api.example.com"); assert.equal(hostOf("ftp://example.com/x"), null); assert.equal(hostOf("not a url"), null); assert.equal(hostOf(null), null);
  assert.match(reasonOf({ address: OTHER, site: { host: "a.example.com", match: "domain_listed_with_other_addresses" } }, "site_other_addresses"), /its domain/);
});
