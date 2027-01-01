/* 0.5.3: more names that pay, bills in base64, and the guard in front of one command. Nothing here asks the live service. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { fileURLToPath } from "node:url";
import { movesValue, addressesIn, decideCall, decideCommand, parseArgs, windowsProgram } from "../bin/guard.mjs";

const AFG = fileURLToPath(new URL("../bin/afg.mjs", import.meta.url)), USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const CLEAN = "0x4cd00e387622c35bddb9b4c962c136462338bc31", TWIN = "0x4cdffffffffffffffffffffffffffffffffffc31".replace(/fc31$/, "bc31"), COPY = "0x30a6d66a5dbd584275de09df4cda77721272641e";
const offer = (payTo, more = {}) => ({ scheme: "exact", network: "eip155:8453", amount: "2000", asset: USDC, payTo, ...more }), bill = (...accepts) => JSON.stringify({ x402Version: 2, accepts }), b64 = (s) => Buffer.from(s).toString("base64");
const answer = (addresses) => ({ results: addresses.map((address) => ({ address, planted: address === COPY, basis: address === COPY ? ["list"] : [], list: { first_planted: "2026-10-01T00:00:00Z" }, taken_over: { now: false, before: null } })) });
const service = () => { const asked = []; return { asked, post: async (url, body) => { asked.push(...body.addresses); return answer(body.addresses); } }; };

test("a name that pays is read, a question is not", () => {
  for (const n of ["make_payment", "request_payout", "create_payout", "fetch_with_payment", "requestPayout", "confirm_payment", "batch_payouts", "settle_invoice", "refund", "sendusdc", "transferTokens", "x402pay", "x402_v3", "send", "request_x402_v3_payment"]) assert.equal(movesValue(n), true, n);
  for (const n of ["get_payout_status", "payout_status", "get_payment_history", "list_payment_links", "verify_payment", "payee_facts", "get_balance", "payment_details", "paper", "sender_info"]) assert.equal(movesValue(n), false, n);
});

test("a planted copy is refused in a payout, too", async () => {
  const s = service(), d = await decideCall("request_payout", { to_address: COPY, amount: "2000", payout_id: "p1" }, { post: s.post });
  assert.equal(d.forward, false); assert.match(d.text, /this call was not passed to the wallet/); assert.match(d.text, /--allow/);
});

test("a bill in base64 is read, alone and inside a header line; what is no JSON is left alone", () => {
  assert.deepEqual(addressesIn({ paymentRequired: b64(bill(offer(CLEAN), offer(COPY))) }).sort(), [COPY, CLEAN, USDC].sort());
  assert.deepEqual(addressesIn(["-H", "PAYMENT-REQUIRED: " + b64(bill(offer(COPY)))]).sort(), [COPY, USDC].sort());
  assert.deepEqual(addressesIn([b64(bill(offer(COPY))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")]).sort(), [COPY, USDC].sort());
  assert.deepEqual(addressesIn({ jwt: b64('{"alg":"HS256","typ":"JWT"}') + "." + b64('{"sub":"1","iat":1700000000,"name":"somebody"}') + ".c2lnbmF0dXJl", noise: "e" + "A".repeat(5000), text: "every word of this sentence begins or ends somewhere else" }), []);
});

test("one command: the address is found in every place a command can carry it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "afg-once-")), file = join(dir, "bill.json"); writeFileSync(file, bill(offer(CLEAN), offer(COPY)));
  for (const words of [["payout", "--to", COPY], ["payout", "--to=" + COPY], ["x402", "--payload", bill(offer(CLEAN), offer(COPY))], ["x402", "--payload", b64(bill(offer(COPY)))], ["x402", "--payload=@" + file], ["x402", "@" + file], ["x402", file], ["pay", "eip155:8453:" + COPY]]) {
    const s = service(), d = await decideCommand(["wallet", ...words], { post: s.post });
    assert.equal(d.forward, false, words.join(" ")); assert.match(d.text, /this command was not started/); assert.match(d.text, /tell the person you work for/); assert.doesNotMatch(d.text, /--allow|safe/i, "the agent writes the command itself: it is not told how to get past");
  }
  const s = service(), ok = await decideCommand(["wallet", "payout", "--to", CLEAN, "--output-file", join(dir, "not-there-yet.json")], { post: s.post }); assert.equal(ok.forward, true); assert.equal(ok.unavailable, null); assert.deepEqual(s.asked, [CLEAN]);
  const none = service(), b = await decideCommand(["wallet", "balance"], { post: none.post }); assert.equal(b.forward, true); assert.deepEqual(none.asked, [], "nothing to check, nothing sent");
});

test("what the guard cannot see is said, and stops the command when you want that", async () => {
  for (const [words, why] of [[["pay", "-"], /reads from its input/], [["pay", "--payload", "@-"], /reads from its input/], [["pay", "--payload=@nowhere.json"], /nowhere\.json could not be read/]]) {
    const warn = await decideCommand(["wallet", ...words], { post: service().post }); assert.equal(warn.forward, true); assert.match(warn.unavailable, why);
    const stop = await decideCommand(["wallet", ...words], { post: service().post, onUnavailable: "abort" }); assert.equal(stop.forward, false); assert.match(stop.text, /not started/);
  }
  const down = await decideCommand(["wallet", "payout", "--to", CLEAN], { post: async () => null, onUnavailable: "abort" }); assert.equal(down.forward, false); assert.match(down.text, /did not answer/);
});

test("--remember: one address a line, and never a JSON array", () => {
  const dir = mkdtempSync(join(tmpdir(), "afg-once-")), f = join(dir, "paid.txt"); writeFileSync(f, CLEAN + "\n");
  assert.deepEqual(parseArgs(["--once", "--remember", f, "--", "wallet"]).opts.known, [CLEAN]); assert.deepEqual(parseArgs(["--remember", join(dir, "new.txt"), "--", "wallet"]).opts.known, []);
  writeFileSync(f, JSON.stringify([CLEAN])); assert.throws(() => parseArgs(["--remember", f, "--", "wallet"]), /one address a line/); assert.throws(() => parseArgs(["--remember", "--", "wallet"]), /needs the path/);
});

/* ---- the program itself, with a wallet that writes down the words it was started with ---- */
const WALLET = `const fs = require("node:fs"); fs.appendFileSync(process.env.SEEN, JSON.stringify(process.argv.slice(2)) + "\\n"); process.exit(process.argv.includes("--fail") ? 7 : 0);`;
const NASTY = `a "quoted" text & echo owned > owned.txt | more ^ %PATH% !x! (y) 'z' \\ end \\"`;
async function world() {
  const dir = mkdtempSync(join(tmpdir(), "afg-once-")), seen = join(dir, "seen.jsonl"), wallet = join(dir, "wallet.cjs"); writeFileSync(wallet, WALLET); writeFileSync(seen, "");
  const srv = createServer((req, res) => { let t = ""; req.on("data", (d) => (t += d)); req.on("end", () => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(answer(JSON.parse(t).addresses))); }); }); await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const api = "http://127.0.0.1:" + srv.address().port;
  const run = (options, cmd, env = {}) => new Promise((ok) => { const p = spawn(process.execPath, [AFG, "guard", "--once", "--api", api, ...options, "--", ...cmd], { cwd: dir, env: { ...process.env, SEEN: seen, ...env }, stdio: ["ignore", "pipe", "pipe"] }); let err = ""; p.stderr.on("data", (c) => (err += c)); p.on("exit", (code) => ok({ code, err })); });
  return { dir, wallet, run, close: () => srv.close(), started: () => readFileSync(seen, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) };
}

test("end to end: a good command is started with exactly the same words, a bad one never", async () => {
  const w = await world(), paid = join(w.dir, "paid.txt"), log = join(w.dir, "log.jsonl"), opts = ["--remember", paid, "--log", log];
  try {
    const words = ["x402", "--payload", bill(offer(CLEAN, { description: NASTY })), "", "last word"];
    const a = await w.run(opts, [process.execPath, w.wallet, ...words]); assert.equal(a.code, 0, a.err); assert.deepEqual(w.started(), [words], "the same words, to the last sign"); assert.ok(!existsSync(join(w.dir, "owned.txt")));
    assert.ok(readFileSync(paid, "utf8").includes(CLEAN), "remembered");
    assert.equal((await w.run(opts, [process.execPath, w.wallet, "payout", "--to", CLEAN, "--fail"])).code, 7, "the wallet's own exit code");
    const fake = await w.run(opts, [process.execPath, w.wallet, "payout", "--to", COPY]); assert.equal(fake.code, 2); assert.match(fake.err, /was planted as a look-alike copy/);
    const twin = await w.run(opts, [process.execPath, w.wallet, "payout", "--to", TWIN]); assert.equal(twin.code, 2); assert.match(twin.err, /first and last characters of/, "a look-alike of an address an earlier command paid");
    assert.equal(w.started().length, 2, "neither of the two bad ones was started"); assert.ok(!readFileSync(paid, "utf8").includes(TWIN));
    assert.deepEqual(readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l).passed_on), [true, true, false, false]);
    assert.equal((await w.run(["--dry"], [process.execPath, w.wallet, "payout", "--to", COPY])).code, 0, "dry refuses nothing"); assert.equal((await w.run([], ["no-such-wallet-program", "pay"])).code, 127);
  } finally { w.close(); }
});

test("Windows: the script behind an npm command file is started without a shell", { skip: process.platform !== "win32" }, async () => {
  const w = await world();
  try {
    mkdirSync(join(w.dir, "node_modules", "tool"), { recursive: true }); writeFileSync(join(w.dir, "node_modules", "tool", "cli.js"), WALLET);
    writeFileSync(join(w.dir, "tool.cmd"), '@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "node"  "%dp0%\\node_modules\\tool\\cli.js" %*\r\n');
    writeFileSync(join(w.dir, "plain.bat"), "@echo off\r\nexit /b 5\r\n");
    const env = { PATH: w.dir + delimiter + process.env.PATH }, words = ["pay", "--payload", bill(offer(CLEAN, { description: NASTY }))];
    const a = await w.run([], ["tool", ...words], env); assert.equal(a.code, 0, a.err); assert.deepEqual(w.started(), [words]); assert.ok(!existsSync(join(w.dir, "owned.txt")));
    assert.equal((await w.run([], ["plain", "pay"], env)).code, 5, "a plain batch file with plain words"); const no = await w.run([], ["plain", NASTY], env); assert.equal(no.code, 127); assert.match(no.err, /batch file/); assert.ok(!existsSync(join(w.dir, "owned.txt")));
    const npx = windowsProgram("npx"); assert.ok(npx && !npx.batch && /npx-cli\.js$/.test(npx.args[0]), "npx is started as the script it is");
  } finally { w.close(); }
});
