import { test } from "node:test";
import assert from "node:assert/strict";
import { makeServiceCodeExtension, AFG_BUILDER_CODE, BUILDER_CODE_KEY, MAX_CLIENT_SERVICE_CODES } from "../bin/x402-gate-hook.mjs";

const PAYLOAD = { x402Version: 2, accepted: { scheme: "exact", network: "eip155:8453", amount: "10000" }, payload: { signature: "0xabc", authorization: { from: "0x1", to: "0x2" } }, extensions: { bazaar: { info: { input: { type: "http" } } } } };

test("with no argument the extension carries our code as the one service code", async () => {
  const ext = makeServiceCodeExtension();
  assert.equal(ext.key, "builder-code"); assert.equal(BUILDER_CODE_KEY, "builder-code");
  assert.deepEqual(ext.serviceCodes, [AFG_BUILDER_CODE]); assert.match(AFG_BUILDER_CODE, /^[a-z0-9_]{1,32}$/);
  const out = await ext.enrichPaymentPayload(PAYLOAD, {});
  assert.deepEqual(out.extensions["builder-code"], { info: { s: [AFG_BUILDER_CODE] } });
});

test("the client's own codes come first, ours after them, and a repeated code is carried once", async () => {
  const ext = makeServiceCodeExtension(["bc_mine", "bc_other", "bc_mine", AFG_BUILDER_CODE]);
  assert.deepEqual(ext.serviceCodes, ["bc_mine", "bc_other", AFG_BUILDER_CODE]);
  assert.deepEqual(makeServiceCodeExtension("bc_single").serviceCodes, ["bc_single", AFG_BUILDER_CODE]);
});

test("the payment itself is untouched: the same accepted terms, the same signed payload, the other extensions kept, the input not changed", async () => {
  const before = JSON.stringify(PAYLOAD);
  const out = await makeServiceCodeExtension(["bc_mine"]).enrichPaymentPayload(PAYLOAD, {});
  assert.equal(JSON.stringify(PAYLOAD), before);
  assert.deepEqual(out.accepted, PAYLOAD.accepted); assert.deepEqual(out.payload, PAYLOAD.payload); assert.equal(out.x402Version, 2);
  assert.deepEqual(out.extensions.bazaar, PAYLOAD.extensions.bazaar);
  assert.deepEqual(Object.keys(out.extensions).sort(), ["bazaar", "builder-code"]);
});

test("it has the shape of the SDK's client extension: only info.s, no app code and no wallet code", async () => {
  const out = await makeServiceCodeExtension(["bc_mine"]).enrichPaymentPayload({ x402Version: 2 }, {});
  assert.deepEqual(Object.keys(out.extensions["builder-code"]), ["info"]);
  assert.deepEqual(Object.keys(out.extensions["builder-code"].info), ["s"]);
});

test("a payload without extensions gets the one extension", async () => {
  const out = await makeServiceCodeExtension().enrichPaymentPayload({ x402Version: 2 }, {});
  assert.deepEqual(out.extensions, { "builder-code": { info: { s: [AFG_BUILDER_CODE] } } });
});

test("a code that is not 1 to 32 lowercase letters, digits or underscores is refused when the extension is made", () => {
  for (const bad of ["BC_UPPER", "has space", "", "a".repeat(33), "dash-code", 7, {}]) assert.throws(() => makeServiceCodeExtension([bad]), /invalid builder code/);
});

test("at most five service codes for a client: four of its own beside ours, or five without ours", () => {
  assert.equal(MAX_CLIENT_SERVICE_CODES, 5);
  assert.equal(makeServiceCodeExtension(["a1", "a2", "a3", "a4"]).serviceCodes.length, 5);
  assert.throws(() => makeServiceCodeExtension(["a1", "a2", "a3", "a4", "a5"]), /at most 5/);
  assert.deepEqual(makeServiceCodeExtension(["a1", "a2", "a3", "a4", "a5"], { afg: false }).serviceCodes, ["a1", "a2", "a3", "a4", "a5"]);
});

test("without our code and without any other there is nothing to attach", () => {
  assert.throws(() => makeServiceCodeExtension([], { afg: false }), /no service code/);
});
