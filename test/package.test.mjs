import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const root = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const pkg = JSON.parse(fs.readFileSync(root("package.json"), "utf8"));

/* npm's own rule (libnpmexec, get-bin-from-manifest.js): which command does `npx <package>` run? One command, or
   several names for the same file, is taken as it is; otherwise a command named like the package (without a scope);
   otherwise npx stops with "could not determine executable to run". */
function npxCommand(mani) {
  const bin = mani.bin || {};
  if (new Set(Object.values(bin)).size === 1) return Object.keys(bin)[0];
  const name = mani.name.replace(/^@[^/]+\//, "");
  if (bin[name]) return name;
  throw new Error("could not determine executable to run");
}

test("npx can start the package: the command it picks is the command line", () => {
  assert.equal(pkg.bin[npxCommand(pkg)], "bin/afg.mjs");
  assert.throws(() => npxCommand({ name: pkg.name, bin: { afg: "bin/afg.mjs", "afg-ows-policy": "bin/ows-policy.mjs" } }), /could not determine/);
});

test("every command of the package is a file that starts with a node shebang, and afg --version is the package's version", () => {
  for (const [name, file] of Object.entries(pkg.bin)) {
    const text = fs.readFileSync(root(file), "utf8");
    assert.ok(text.startsWith("#!/usr/bin/env node"), name + " has no shebang");
    assert.ok(!text.includes("\r\n"), name + " has CRLF lines");
  }
  const m = fs.readFileSync(root("bin/afg.mjs"), "utf8").match(/const VERSION = "([^"]+)";/);
  assert.equal(m && m[1], pkg.version);
  const lock = JSON.parse(fs.readFileSync(root("package-lock.json"), "utf8"));
  assert.equal(lock.version, pkg.version); assert.equal(lock.packages[""].version, pkg.version);
  assert.deepEqual(Object.keys(lock.packages[""].bin).sort(), Object.keys(pkg.bin).sort());
});
