import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("../bin/afg.mjs", import.meta.url));
const COPY = "0x30a6d66a5dbd584275de09df4cda77721272641e", REAL = "0x30a6cb91000000000000000000000000aaaa641e", OTHER = "0x4cd00e387622c35bddb9b4c962c136462338bc31";
const run = (args, env = {}) => new Promise((resolve) => { const p = spawn(process.execPath, [CLI, ...args], { env: { ...process.env, ...env } }); let out = "", err = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d)); p.on("close", (code) => resolve({ code, out, err })); });
const withServer = async (handler, fn) => { const s = createServer(handler); await new Promise((r) => s.listen(0, "127.0.0.1", r)); try { return await fn("http://127.0.0.1:" + s.address().port); } finally { s.closeAllConnections?.(); await new Promise((r) => s.close(r)); } };
const answer = (res, body) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(body)); };

test("afg planted: one address is a GET; a planted copy exits 2 and prints the answer", async () => {
  let asked = null;
  const r = await withServer((req, res) => { asked = req.method + " " + req.url; answer(res, { ok: true, address: COPY, planted: true, basis: ["list"] }); }, (api) => run(["planted", COPY], { AFG_API_URL: api }));
  assert.equal(r.code, 2); assert.equal(JSON.parse(r.out).planted, true); assert.equal(asked, "GET /api/planted?address=" + COPY);
});

test("afg planted: several addresses are one POST; none planted exits 0, an incomplete answer exits 3", async () => {
  let body = null;
  const ok = await withServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => { body = JSON.parse(b); answer(res, { ok: true, results: [{ address: OTHER, planted: false }, { address: REAL, planted: false }] }); }); }, (api) => run(["planted", OTHER, REAL], { AFG_API_URL: api }));
  assert.equal(ok.code, 0); assert.deepEqual(body, { addresses: [OTHER, REAL] });
  const half = await withServer((req, res) => { req.resume(); req.on("end", () => answer(res, { ok: true, results: [{ address: OTHER, planted: false }, { address: REAL, planted: null }] })); }, (api) => run(["planted", OTHER, REAL], { AFG_API_URL: api }));
  assert.equal(half.code, 3);
});

test("afg planted: a wrong address and a failing service exit 1 with a sentence", async () => {
  const bad = await run(["planted", "0x123"]); assert.equal(bad.code, 1); assert.match(bad.err, /usage: afg planted/);
  const down = await withServer((req, res) => { res.statusCode = 503; answer(res, { ok: false, error: "the check could not run right now; nothing is substituted" }); }, (api) => run(["planted", COPY], { AFG_API_URL: api }));
  assert.equal(down.code, 1); assert.match(down.err, /could not run/);
});

test("afg lookalike: no call; a twin of a known address exits 2, no twin exits 0, wrong input exits 1", async () => {
  const twin = await run(["lookalike", COPY, REAL + "," + OTHER], { AFG_API_URL: "http://127.0.0.1:1" });
  assert.equal(twin.code, 2); const j = JSON.parse(twin.out); assert.equal(j.lookalike, true); assert.deepEqual(j.of, [REAL]); assert.equal(j.on_your_list, false);
  const none = await run(["lookalike", OTHER, REAL]); assert.equal(none.code, 0); assert.equal(JSON.parse(none.out).lookalike, false);
  const same = await run(["lookalike", REAL, REAL]); assert.equal(same.code, 0); assert.equal(JSON.parse(same.out).on_your_list, true);
  const bad = await run(["lookalike", COPY]); assert.equal(bad.code, 1);
});

test("an unknown command exits 1 and prints the help; no command prints the help and exits 0", async () => {
  const u = await run(["nosuchcommand"]); assert.equal(u.code, 1); assert.match(u.err, /unknown command "nosuchcommand"/); assert.match(u.out, /afg planted/); assert.match(u.out, /booksverify/);
  const h = await run([]); assert.equal(h.code, 0); assert.match(h.out, /afg planted <0xaddress>/);
});
