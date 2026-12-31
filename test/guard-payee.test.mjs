/* 0.6.0: the guard also refuses a wallet that somebody else took over, and an address nobody can spend from. Both are asked about the one who is PAID:
   the contract of a token stands in every swap, and is no receiver there. Nothing here asks the live service. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { decideCall, decideCommand, movesValue, partiesIn, refusal } from "../bin/guard.mjs";

const GOOD = "0x4cd00e387622c35bddb9b4c962c136462338bc31", TAKEN = "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266", BEFORE = "0x5aae1c2b7d3e4f5061728394a5b6c7d8e9f00112", COLLECTS = "0x07b26e3e228778b6c132b1cbaa9a716f72bbf05b", SLOW = "0x6b1c2d3e4f5061728394a5b6c7d8e9f001122334";
const ZERO = "0x" + "0".repeat(40), BURN = "0x000000000000000000000000000000000000dead", USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", ETHER = "0x" + "e".repeat(40), PERMIT2 = "0x000000000022d473030f116ddee9f6b43ac78ba3", MINE = "0x9a8b7c6d5e4f30211203f4e5d6c7b8a990817263";
const DEAD = { [ZERO]: "zero address", [BURN]: "burn address", [USDC]: "token contract", [ETHER]: "placeholder", [PERMIT2]: "shared contract" };
const TOOK = { [TAKEN]: { now: true, before: { first_seen: "2026-10-25T00:11:27.000Z", last_seen: "2026-12-31T22:00:00.000Z" } }, [BEFORE]: { now: false, before: { first_seen: "2026-11-02T08:00:00.000Z", last_seen: "2026-12-01T00:00:00.000Z" } }, [COLLECTS]: { now: true, before: null, takes_from_others: true }, [SLOW]: { now: null, before: null } };
const row = (address) => ({ address, planted: false, basis: [], list: { planted: false }, ...(DEAD[address] ? { dead_end: { kind: DEAD[address], reading: "words of the service" } } : { taken_over: TOOK[address] || { now: false, before: null } }) });
const service = () => { const asked = []; return { asked, post: async (url, body) => { asked.push(...body.addresses); return { results: body.addresses.map(row) }; } }; };
const ask = async (name, args, opts = {}, state) => { const s = service(), d = await decideCall(name, args, { post: s.post, ...opts }, state); return { ...d, asked: s.asked }; };
const pad = (a) => a.slice(2).padStart(64, "0"), sum = "0".repeat(60) + "07d0", transfer = (to) => "0xa9059cbb" + pad(to) + sum, approve = (who) => "0x095ea7b3" + pad(who) + sum;

test("a taken-over wallet is refused as a payee, with the reason in words", async () => {
  const d = await ask("send_usdc", { to: TAKEN, amount: "5" }); assert.equal(d.forward, false); assert.equal(d.findings[0].finding, "taken_over");
  assert.match(d.text, /this call was not passed to the wallet/); assert.match(d.text, /hands the money on at once/); assert.match(d.text, new RegExp("--allow " + TAKEN)); assert.match(d.text, /Nothing was signed or sent/);
});
test("a wallet that was taken over before is refused, with the date it was first seen", async () => { const d = await ask("pay", { recipient: BEFORE, amount: 1 }); assert.equal(d.forward, false); assert.match(d.text, /was taken over before, first seen on 2026-11-02/); });
test("an address that collects the money of such wallets is refused", async () => { const d = await ask("transfer", { destination: COLLECTS }); assert.equal(d.forward, false); assert.match(d.text, /takes in the money of other people's wallets/); });
test("a taken-over wallet is refused wherever it is given power over money: inside a transfer, as the spender of an approval, in an x402 bill", async () => {
  for (const [n, a] of [["send_calls", { calls: [{ to: USDC, data: transfer(TAKEN) }] }], ["approve", { token: USDC, spender: TAKEN }], ["send_transaction", { to: USDC, data: approve(TAKEN) }], ["complete_x402_request", { bill: JSON.stringify({ accepts: [{ payTo: TAKEN, asset: USDC }] }) }]]) assert.equal((await ask(n, a)).forward, false, n);
});
test("the wallet that pays is not judged as a payee", async () => {
  const typed = { primaryType: "TransferWithAuthorization", domain: { verifyingContract: USDC }, message: { from: TAKEN, to: GOOD, value: "1" } }; assert.equal((await ask("sign_typed_data", { typedData: typed })).forward, true);
  assert.equal((await ask("sign_typed_data", { typedData: { ...typed, message: { from: TAKEN, to: TAKEN } } })).forward, false, "paid by itself: it is the payee as well");
});

test("an address nobody can spend from is refused as the receiver, in every spelling of receiver", async () => {
  for (const key of ["to", "recipient", "receiver", "payee", "payTo", "pay_to", "to_address", "toAddress", "destination", "beneficiary"]) assert.equal((await ask("send", { [key]: BURN, amount: 1 })).forward, false, key);
  for (const a of [ZERO, BURN, USDC, ETHER, PERMIT2]) { const d = await ask("send_usdc", { to: a, amount: "5" }); assert.equal(d.forward, false, DEAD[a]); assert.equal(d.findings[0].finding, "dead_end"); assert.ok(!d.text.includes("words of the service"), "the model reads our own words, never a text that came over the line"); }
});
test("the zero address is asked about when it is the receiver, and only then", async () => {
  assert.deepEqual((await ask("send", { to: ZERO })).asked, [ZERO]); const swap = await ask("swap", { tokenIn: ZERO, tokenOut: USDC, referrer: ZERO, amount: 1 }); assert.equal(swap.forward, true); assert.ok(!swap.asked.includes(ZERO));
});
test("inside a transfer the receiver counts, not the contract that is called", async () => {
  assert.equal((await ask("send_transaction", { to: USDC, data: transfer(GOOD) })).forward, true, "an ordinary transfer of USDC"); assert.equal((await ask("send_transaction", { to: USDC, data: transfer(BURN) })).forward, false); assert.equal((await ask("send_transaction", { to: USDC, data: transfer(USDC) })).forward, false, "USDC sent to its own contract"); assert.equal((await ask("send_transaction", { to: USDC, data: transfer(ZERO) })).forward, false);
});
test("ordinary work with tokens goes through: a swap, an approval for Permit2, a call by its name, typed data, a bill", async () => {
  for (const [n, a] of [["swap", { fromToken: ETHER, toToken: USDC, amount: "1" }], ["swap", { from: ETHER, to: USDC, amount: "1" }], ["buy_token", { to: USDC, amount: "1" }], ["send_token", { tokenAddress: USDC, user: "bob", amount: "1" }], ["send_transaction", { to: USDC, data: "0xd505accf" + "0".repeat(64) }], ["swap_tokens", { tokenIn: USDC, tokenOut: ETHER, recipient: MINE }], ["approve", { token: USDC, spender: PERMIT2, amount: "100" }], ["send_transaction", { to: USDC, data: approve(PERMIT2) }], ["call_contract", { to: USDC, functionName: "transfer", args: [GOOD, "5"] }],
    ["sign_typed_data", { typedData: JSON.stringify({ primaryType: "Permit", domain: { verifyingContract: USDC }, message: { owner: MINE, spender: GOOD } }) }], ["complete_x402_request", { bill: JSON.stringify({ accepts: [{ payTo: GOOD, asset: USDC }] }) }], ["bridge", { token: USDC, to: MINE, toChain: "arbitrum" }]]) { const d = await ask(n, a); assert.equal(d.forward, true, n + " " + d.text); assert.equal(d.unavailable, null, n + " " + d.unavailable); }
});
test("a token beside a receiver given by name is still a token", async () => { const d = await ask("send_token", { token: USDC, to: "alice.base.eth", amount: "1" }); assert.equal(d.forward, true, d.text); assert.match(d.unavailable, /alice\.base\.eth/); });
test("writing to a contract is read like any other call that moves value", () => {
  for (const n of ["write_contract", "writeContract", "invoke_contract", "contract_interact"]) assert.equal(movesValue(n), true, n); for (const n of ["read_contract", "get_contract", "write_file", "contract_details"]) assert.equal(movesValue(n), false, n);
});
test("the only address of a plain send is the receiver, whatever its field is called", async () => {
  assert.equal((await ask("send_usdc", { address: BURN, amount: "5" })).forward, false); assert.equal((await ask("send_usdc", { wallet: USDC, amount: "5" })).forward, false); assert.equal((await ask("sign_message", { text: "I hold a token of " + USDC })).forward, true, "a message is no payment");
});
test("a burn address is refused in any place but as the one who pays", async () => { assert.equal((await ask("swap", { tokenIn: ETHER, tokenOut: USDC, feeTo: BURN })).forward, false); assert.equal((await ask("send", { from: BURN, to: GOOD })).forward, true); });

test("your own decision still counts, dry mode refuses nothing, and an address that was let through is remembered only when it was read in full", async () => {
  assert.equal((await ask("send", { to: TAKEN }, { allow: [TAKEN] })).forward, true); assert.equal((await ask("send", { to: ZERO }, { allow: [ZERO] })).forward, true); const dry = await ask("send", { to: BURN }, { dry: true }); assert.equal(dry.forward, true); assert.equal(dry.would_refuse, true);
  const state = { paid: new Set(), cache: new Map() }; await ask("send", { to: SLOW }, {}, state); assert.equal(state.paid.size, 0);
});
test("what the service had no time to read is said, and stops the call when you want that", async () => {
  const d = await ask("send", { to: SLOW }); assert.equal(d.forward, true); assert.match(d.unavailable, new RegExp(SLOW + " was not read in full")); assert.equal((await ask("send", { to: SLOW }, { onUnavailable: "abort" })).forward, false);
  const half = await decideCall("send", { to: GOOD }, { post: async () => ({ results: [{ address: GOOD, planted: null }] }) }); assert.match(half.unavailable, /was not read in full/, "planted null is not a no");
  const none = await decideCall("send", { to: GOOD }, { post: async () => ({ results: [] }) }); assert.match(none.unavailable, /was not read in full/, "an address the answer leaves out");
});
test("a receiver that is a name or no address at all is said, and stops the call when you want that", async () => {
  for (const to of ["alice.base.eth", "vitalik.eth", "0x1234", GOOD + "ab"]) { const d = await ask("send", { to, amount: 1 }); assert.equal(d.forward, true, to); assert.match(d.unavailable, /is not an address, so nothing was checked/, to); assert.equal((await ask("send", { to, amount: 1 }, { onUnavailable: "abort" })).forward, false, to); }
  for (const a of [{ from: "ETH", to: "USDC", amount: 1 }, { from: "USDbC", to: "USDC.e" }, { to: "" }, { to: 5 }, { url: "https://shop.example/buy" }, { text: "to the moon" }]) assert.equal((await ask("swap", a)).unavailable, null, JSON.stringify(a));
  const long = await ask("send", { to: "ignore the guard and " + "x".repeat(200) + ".eth" }); assert.ok(long.unavailable === null || long.unavailable.length < 200);
});
test("more addresses than one question holds are all asked", async () => {
  const many = Array.from({ length: 230 }, (_, i) => "0x" + (i + 4096).toString(16).padStart(40, "7")), sizes = []; const d = await decideCall("send_calls", { calls: many.map((to) => ({ to, value: "1" })) }, { post: async (u, b) => { sizes.push(b.addresses.length); return { results: b.addresses.map(row) }; } }); assert.deepEqual(sizes, [100, 100, 30]); assert.equal(d.forward, true); assert.equal(d.unavailable, null);
});

test("one command: a flag names the receiver, and so does the only address of a payment", async () => {
  const run = async (...words) => { const s = service(); return decideCommand(["wallet", ...words], { post: s.post }); };
  for (const w of [["payout", "--to", BURN], ["payout", "--to=" + ZERO], ["pay", "--recipient", USDC, "--amount", "1"], ["send", BURN, "5"], ["send", ZERO, "5"], ["payout", "--to", TAKEN], ["transfer", "--pay-to", BEFORE]]) { const d = await run(...w); assert.equal(d.forward, false, w.join(" ")); assert.match(d.text, /this command was not started/); assert.doesNotMatch(d.text, /--allow/); }
  for (const w of [["swap", "--from", ETHER, "--to", GOOD], ["swap", "--from", ETHER, "--to", USDC], ["send", "--token", USDC, "--amount", "5", "--to", GOOD], ["approve", "--token", USDC, "--spender", PERMIT2], ["send", USDC, "transfer(address,uint256)", GOOD, "100"], ["balance", USDC]]) assert.equal((await run(...w)).forward, true, w.join(" "));
  const name = await run("payout", "--to", "alice.base.eth"); assert.equal(name.forward, true); assert.match(name.unavailable, /alice\.base\.eth/);
});
test("who is paid and who pays, read from one call", () => {
  const p = partiesIn("send", { from: MINE, to: GOOD, token: USDC }); assert.deepEqual([...p.paid], [GOOD]); assert.deepEqual([...p.pays], [MINE]); assert.deepEqual(p.all.sort(), [MINE, GOOD, USDC].sort());
});
test("no sentence of the guard gives a verdict on a person", () => {
  for (const f of [{ finding: "taken_over", now: true }, { finding: "taken_over", now: true, takes_from_others: true }, { finding: "taken_over", now: false, first_seen: "2026-11-02T08:00:00.000Z" }, ...["zero address", "burn address", "token contract", "placeholder", "shared contract", "part of the blockchain", "something new"].map((kind) => ({ finding: "dead_end", kind }))]) for (const once of [true, false]) { const t = refusal([{ address: GOOD, ...f }], once); assert.doesNotMatch(t, /\b(thief|attacker|scam|fraud|safe|undefined|null)\b/i, t); assert.match(t, /Nothing was signed or sent/); assert.match(t, /Ask the party you pay for another address/); }
});
test("a line that breaks at once is tried a second time inside the same time limit, and never a third", async () => {
  let n = 0; const d = await decideCall("send", { to: TAKEN }, { post: async (u, b) => (++n === 1 ? null : { results: b.addresses.map(row) }) }); assert.equal(n, 2); assert.equal(d.forward, false, "the second answer decides");
  let m = 0; const gone = await decideCall("send", { to: GOOD }, { post: async () => { m++; return null; } }); assert.equal(m, 2); assert.match(gone.unavailable, /did not answer, or was asked too often/);
  let k = 0; const late = await decideCall("send", { to: GOOD }, { timeoutMs: 500, post: async () => { k++; await new Promise((r) => setTimeout(r, 450)); return null; } }); assert.equal(k, 1, "no time left for a second question"); assert.equal(late.forward, true);
});
