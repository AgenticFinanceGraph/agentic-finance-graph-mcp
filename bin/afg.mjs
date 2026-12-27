#!/usr/bin/env node
/* afg — Agentic Finance Graph from the command line, and a stdio bridge to its MCP server.
   No dependencies: Node 18+ (global fetch). Everything goes through the public, read-only
   MCP endpoint, so the CLI and an MCP client always see the same answers.

   afg state                      headline figures with measurement times
   afg find <id|slug|0xwallet>    look up one agent
   afg agent <id>                 the free record of a ranked agent
   afg ranked [n] [min_level]     top ranked agents (n <= 25)
   afg detections [agent] [n]     newest detections
   afg def <definition-id>        a frozen metric definition
   afg history <metric> [range]   a metric's history (24h, 7d, 30d, 90d)
   afg quote <kind> <id> [payto]  price and URL of an evidence pack (does not pay); precheck takes the address you are about to pay
   afg verify <agent-id>          recompute one agent's proof against the signed Merkle-sum head (exit 1 on failure)
   afg chaincheck <agent-id>      check the agent's free record against a public Base RPC: its mint, its open bindings, every payment in its money path (exit 1 on failure)
   afg logwatch [state-file]      outside monitor for the statement log: head signature now, and a verified consistency proof from the head kept last time (exit 1 if history was rewritten)
   afg booksverify <agent> [period]  check an Agent Books statement (agent.books.v1) without trusting the server: hash, signature, log inclusion, Base anchor (exit 1 on failure);
                                     --id <books_id> checks a stored statement by the id at the end of its link, --file <json> a saved answer
   afg editioncheck <period>      a reader's check of a State of Agent Money edition (YYYY-MM or YYYY-Qn): its hash in the statement log, its registration figures re-derived from the registry at the period's blocks, its definitions (exit 1 on failure)
   afg pattern <agent-id>         is the agent's newest payment in character for it (behaviour.out_of_character.v6, advisory)
   afg facts <payee> [agent] [usd] thirteen measured facts about an address before paying it (payee.facts.v7)
   afg planted <0xaddress> [...]  is this address a planted look-alike copy? For any wallet, no agent needed; up to 100 addresses
                                  (exit 0: none is planted, 2: at least one is, 3: an answer was incomplete, 1: the call failed)
   afg lookalike <payee> <0xknown,0xknown,...>  the same comparison at home, without any call: is <payee> a look-alike of a
                                  DIFFERENT address on your own list (first 3 and last 4 hex characters)? exit 2 when it is
   afg gate <agent> <payee> <usd> [policy]   the Gate's decision under a named policy (advisory: recorded, never enforced by us)
   afg pass <agent-id>            the Agent Pass: eight checks at one moment, what held and what could not be checked
   afg blast <agent-id|0xwallet>  what a stolen key would move at one block (agent.blast_radius.v1)
   afg mcp                        run as a stdio MCP server (for clients without remote MCP)
   afg tools                      list the tools

   Environment: AFG_MCP_URL overrides the endpoint (default https://agenticfinancegraph.com/mcp);
   AFG_API_URL overrides the API origin for `verify` (default: the MCP URL without /mcp);
   AFG_BASE_RPC sets the RPC `chaincheck` reads (default https://mainnet.base.org, which we do not run);
   AFG_LOG_PUBKEY pins the statement-log key for `logwatch`;
   AFG_SUMLOG_PUBKEY pins the 32-byte hex Ed25519 key for `verify` instead of the one the head answer carries. */
import { forTerminal } from "./terminal.mjs";
import { verifyAgent } from "./sumlog.mjs";
import { chainCheck } from "./chaincheck.mjs";
import { logWatch } from "./logwatch.mjs";
import { editionCheck } from "./editioncheck.mjs";
import { runCli as booksVerify } from "./booksverify.mjs";

const URL_ = process.env.AFG_MCP_URL || "https://agenticfinancegraph.com/mcp";
const API_ = process.env.AFG_API_URL || URL_.replace(/\/mcp\/?$/, "");
const VERSION = "0.5.4";

async function post(msg) {
  const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": "afg-cli/" + VERSION }, body: JSON.stringify(msg), signal: AbortSignal.timeout(30000) });
  if (r.status === 202) return null;
  const t = await r.text();
  try { return JSON.parse(t); } catch { throw new Error("unexpected answer from " + URL_ + " (HTTP " + r.status + ")"); }
}
async function tool(name, args) {
  const j = await post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  if (j.error) throw new Error(j.error.message);
  const text = (j.result.content || []).map((c) => c.text || "").join("\n");
  if (j.result.isError) throw new Error(text);
  try { return JSON.parse(text); } catch { return text; }
}
const print = (x) => process.stdout.write(forTerminal(typeof x === "string" ? x : JSON.stringify(x, null, 2)) + "\n");

async function postJson(path, body) {
  const r = await fetch(API_ + path, { method: "POST", headers: { "content-type": "application/json", accept: "application/json", "user-agent": "afg-cli/" + VERSION }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  const t = await r.text();
  try { return JSON.parse(t); } catch { throw new Error("unexpected answer from " + API_ + path + " (HTTP " + r.status + ")"); }
}
/* afg planted: the free check /api/planted. One address is a GET, several are one POST. */
async function plantedCmd(list) {
  const bad = list.filter((a) => !/^0x[0-9a-fA-F]{40}$/.test(a));
  if (!list.length || bad.length || list.length > 100) throw new Error("usage: afg planted <0xaddress> [0xaddress ...]   (1 to 100 addresses on Base)");
  const j = list.length === 1 ? await getJson("/api/planted?address=" + list[0]) : await postJson("/api/planted", { addresses: list });
  if (!j || j.ok === false) throw new Error((j && j.error) || "no answer");
  print(j);
  const rows = list.length === 1 ? [j] : (j.results || []);
  process.exitCode = rows.some((x) => x.planted === true) ? 2 : rows.some((x) => x.planted !== false) ? 3 : 0;
}
/* afg lookalike: no call. first 3 and last 4 hex characters equal, the addresses different. */
function lookalikeCmd(payee, knownCsv) {
  const known = String(knownCsv || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!/^0x[0-9a-fA-F]{40}$/.test(payee || "") || !known.length || known.some((a) => !/^0x[0-9a-fA-F]{40}$/.test(a))) throw new Error("usage: afg lookalike <payee 0x…> <0xknown,0xknown,...>");
  const p = payee.toLowerCase().slice(2);
  const twins = known.filter((a) => { const x = a.toLowerCase().slice(2); return x !== p && x.slice(0, 3) === p.slice(0, 3) && x.slice(-4) === p.slice(-4); });
  print({ payee: payee.toLowerCase(), lookalike: twins.length > 0, of: twins.map((a) => a.toLowerCase()), on_your_list: known.some((a) => a.toLowerCase() === payee.toLowerCase()), compared: known.length,
    reading: twins.length ? "This address has the first 3 and last 4 characters of a different address on your list. Compare all 40 characters." : "No address on your list shares its first 3 and last 4 characters with this one. That is all this says." });
  process.exitCode = twins.length ? 2 : 0;
}

async function getJson(path) {
  const r = await fetch(API_ + path, { headers: { accept: "application/json", "user-agent": "afg-cli/" + VERSION }, signal: AbortSignal.timeout(30000) });
  const t = await r.text();
  try { return JSON.parse(t); } catch { throw new Error("unexpected answer from " + API_ + path + " (HTTP " + r.status + ")"); }
}

/* afg verify <agent-id>: fetch the signed head and the agent's proof, recompute everything, print one line per check. */
async function verifyCmd(id) {
  if (!id) throw new Error("usage: afg verify <agent-id>");
  const headDoc = await getJson("/api/sum-log");
  const proofDoc = await getJson("/api/sum-log?agent=" + encodeURIComponent(id));
  if (proofDoc.ok === false || proofDoc.error) throw new Error("no proof for agent " + id + (proofDoc.error ? ": " + proofDoc.error : ""));
  const { ok, checks } = verifyAgent(headDoc, proofDoc, { publicKeyHex: process.env.AFG_SUMLOG_PUBKEY });
  const head = proofDoc.head || {};
  const rec = proofDoc.record || {};
  const lines = checks.map((c) => (c.ok ? "pass  " : "FAIL  ") + c.name + (c.detail ? "  (" + c.detail + ")" : ""));
  lines.push("", (ok ? "PASS" : "FAIL") + ": agent " + id + ", " + rec.leaves + " counted payments, " + rec.total_usd + " USD; head of " + new Date(Number(head.timestamp_ms)).toISOString() + ", " + head.leaves + " leaves, " + head.agents + " agents, key " + (head.key_id || "?") + (process.env.AFG_SUMLOG_PUBKEY ? " (pinned)" : " (from the head answer; pin it with AFG_SUMLOG_PUBKEY)"));
  print(lines.join("\n"));
  if (!ok) process.exitCode = 1;
}

async function bridge() {
  /* newline-delimited JSON-RPC on stdin/stdout, forwarded to the remote endpoint */
  let buf = "";
  const queue = [];
  let busy = false;
  const pump = async () => {
    if (busy) return; busy = true;
    while (queue.length) {
      const line = queue.shift();
      let msg; try { msg = JSON.parse(line); } catch { process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }) + "\n"); continue; }
      try { const out = await post(msg); if (out) process.stdout.write(JSON.stringify(out) + "\n"); }
      catch (e) { if (msg && msg.id != null) process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32603, message: String(e.message || e) } }) + "\n"); }
    }
    busy = false;
  };
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) queue.push(line); }
    pump();
  });
  process.stdin.on("end", () => { const line = buf.trim(); if (line) queue.push(line); pump(); });
}

const [cmd, a1, a2, a3] = process.argv.slice(2);
const HELP = "afg " + VERSION + " — Agentic Finance Graph from the command line\n\n  afg state | find <q> | agent <id> | ranked [n] [level] | detections [agent] [n]\n  afg def <id> | history <metric> [range] | since <metric> [window] | payers [address]\n  afg statement <id> | verify <id> | chaincheck <id> | logwatch [state-file] | quote <kind> <id> [payto]\n  afg booksverify <agent> [period] | editioncheck <YYYY-MM>\n  afg planted <0xaddress> [...] | lookalike <payee> <0xknown,...>\n    (is this address a planted look-alike copy: for any wallet, free; the second needs no call at all)\n  afg pattern <id> | facts <payee> [agent] [usd] | gate <agent> <payee> <usd> [policy] | pass <id> | blast <id|0xwallet>\n    (the security layer, advisory: measurements, never verdicts; nothing is blocked by us)\n  afg offer <address of a paid route of any x402 shop>   what it asks for, and what stands out before you sign. One ordinary request\n  afg shop-test <address of a paid route of YOUR x402 shop>   wrong payments and ways around the door: what gets through? No money moves\n  afg signature <file, or ->   who can use this signed payment, for how much, until when? Read on this computer\n  afg guard [options] -- <command that starts a wallet MCP server>\n    (a check in front of any wallet that speaks MCP: a planted or look-alike payee is refused before the wallet sees the call)\n  afg guard --once [options] -- <one command of a wallet>\n    (the same check in front of a wallet you start from the command line: it starts the command, or does not)\n  afg tools | mcp | --version\n\nData: " + URL_;
try {
  switch (cmd) {
    case "state": { const s = await tool("market_state", {}); const rows = Object.entries(s.figures).map(([k, v]) => k.padEnd(36) + String(v.value).padStart(16) + "  " + (v.unit || "") + "  " + (v.as_of || "")); print("as of " + s.as_of + "\n" + rows.join("\n")); break; }
    case "find": print(await tool("find_agent", { query: a1 || "" })); break;
    case "agent": print(await tool("agent_record", { id: a1 || "" })); break;
    case "ranked": print(await tool("ranked_agents", Object.assign({ limit: Number(a1) || 10 }, a2 ? { min_level: Number(a2) } : {}))); break;
    case "detections": print(await tool("detections", Object.assign({ limit: Number(a2) || 10 }, a1 ? { agent: a1 } : {}))); break;
    case "def": print(await tool("definition", { id: a1 || "" })); break;
    case "history": print(await tool("metric_history", { key: a1 || "", range: a2 || "30d" })); break;
    case "quote": print(await tool("evidence_pack_quote", Object.assign({ kind: a1 || "", id: a2 || "" }, a3 ? { payto: a3 } : {}))); break;
    case "since": print(await tool("since_last", { metric_id: a1 || "", window: a2 || "sweep" })); break;
    case "payers": print(await tool("counterparty_preview", a1 ? { address: a1 } : {})); break;
    case "statement": print(await tool("agent_statement", { id: a1 || "" })); break;
    case "verify": await verifyCmd(a1); break;
    case "logwatch": {
      const res = await logWatch(getJson, a1);
      const lines = res.checks.map((c) => (c.ok ? "pass  " : "FAIL  ") + c.name + (c.detail ? "  (" + c.detail + ")" : ""));
      lines.push("", (res.ok ? "PASS" : "FAIL") + ": statement log at " + API_ + (res.ok ? "; head kept in " + res.file : "; the head was NOT replaced in " + res.file));
      print(lines.join("\n"));
      if (!res.ok) process.exitCode = 1;
      break;
    }
    case "chaincheck": {
      if (!a1) throw new Error("usage: afg chaincheck <agent-id>");
      const rec = await tool("agent_record", { id: a1 });
      if (!rec || !rec.agent) throw new Error("no record for " + a1 + (rec && rec.error ? ": " + (rec.error.message || rec.error) : ""));
      const res = await chainCheck(rec);
      const lines = res.checks.map((c) => (c.ok === true ? "pass  " : c.ok === null ? "unread " : "FAIL  ") + c.name + (c.detail ? "  (" + c.detail + ")" : ""));
      lines.push("", (res.ok ? "PASS" : "FAIL") + ": " + res.checks.filter((c) => c.ok === true).length + "/" + res.checks.length + " claims in the record of agent " + rec.agent.token_id + " (as of " + res.as_of + ") hold on " + res.rpc + (res.unread ? "; " + res.unread + " could not be read from it" : "") + (res.failed ? "; " + res.failed + " did not hold" : ""));
      print(lines.join("\n"));
      if (!res.ok) process.exitCode = 1;
      break;
    }
    /* 13 Nov 2026: Agent Books (agent.books.v1): check a statement without trusting the server that issued it */
    case "booksverify": {
      const code = await booksVerify(process.argv.slice(3), print);
      if (code) process.exitCode = code;
      break;
    }
    case "editioncheck": {
      if (!a1 || !/^\d{4}-(0[1-9]|1[0-2]|Q[1-4])$/i.test(a1)) throw new Error("usage: afg editioncheck <YYYY-MM | YYYY-Qn>");
      const fetchText = async (path) => { const r = await fetch(API_ + path, { headers: { accept: "application/json", "user-agent": "afg-cli/" + VERSION }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error("HTTP " + r.status + " for " + path); return r.text(); };
      const res = await editionCheck(a1, { api: API_, rpcUrl: process.env.AFG_BASE_RPC || "https://mainnet.base.org", fetchText });
      const lines = res.checks.map((c) => (c.ok === true ? "pass  " : c.ok === null ? "unread " : "FAIL  ") + c.name + (c.detail ? "  (" + c.detail + ")" : ""));
      lines.push("", (res.ok ? "PASS" : "FAIL") + ": " + res.checks.filter((c) => c.ok === true).length + "/" + res.checks.filter((c) => c.ok !== null).length + " checks on " + res.slug + " (" + res.status + ", produced " + res.produced_at + ", file SHA-256 " + res.sha.slice(0, 16) + "…) at " + res.as_of);
      print(lines.join("\n"));
      if (!res.ok) process.exitCode = 1;
      break;
    }
    /* 16 Oct 2026: the security layer (advisory from 1 Nov 2026): pattern, facts, gate, pass, blast */
    case "pattern": print(await tool("agent_pattern", { agent: a1 || "" })); break;
    case "origin": {
      /* where a payment address stands in a page, a mail or an invoice, and whether a person sees it: read here, sent nowhere */
      if (!a1) throw new Error("usage: afg origin <file, or - for the standard input> [address]");
      const { readSource, norm } = await import("./origin.mjs"), { readFileSync } = await import("node:fs"), text = readFileSync(a1 === "-" ? 0 : a1, "utf8");
      const list = readSource(/<[a-z!/][^>]*>/i.test(text) ? { html: text } : { text }).filter((x) => !a2 || x.address === norm(a2));
      print({ ok: true, definition: "https://agenticfinancegraph.com/def/guard.origin.v1", addresses: list.map((x) => ({ address: x.address, a_person_sees_it: x.seen, ...(x.seen ? {} : { where: x.why, kind: x.kind }) })), note: list.length ? "That a person can see an address says nothing about whom it belongs to." : "No payment address found in it." });
      break;
    }
    case "facts": print(await tool("payee_facts", Object.assign({ payee: a1 || "" }, a2 ? { agent: a2 } : {}, a3 ? { amount_usd: Number(a3) } : {}))); break;
    case "gate": {
      const amount = Number(a3);
      if (!a1 || !a2 || !Number.isFinite(amount)) throw new Error("usage: afg gate <agent> <payee 0x…> <usd> [policy: log-only|balanced|recommended|recommended-v3|recommended-v4|recommended-v5|recommended-v6|strict]");
      const policy = process.argv[6] || "log-only";
      print(await tool("gate_check", { agent: a1, payee: a2, amount_usd: amount, policy_name: policy })); break;
    }
    case "planted": await plantedCmd(process.argv.slice(3)); break;
    case "lookalike": lookalikeCmd(a1, a2); break;
    case "pass": print(await tool("agent_pass", { agent: a1 || "" })); break;
    case "blast": print(await tool("blast_radius", /^0x[0-9a-fA-F]{40}$/.test(a1 || "") ? { wallet: a1 } : { agent: a1 || "" })); break;
    case "tools": { const j = await post({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }); print(j.result.tools.map((t) => t.name.padEnd(22) + t.title).join("\n")); break; }
    case "mcp": await bridge(); break;
    /* 0.3.13: a check in front of any wallet MCP server (bin/guard.mjs). Everything after -- is the wallet's own command. */
    case "guard": { const { runGuard } = await import("./guard.mjs"); process.exitCode = await runGuard(process.argv.slice(3)); break; }
    /* 0.5.0: wrong x402 payments against your own shop (bin/shop-test.mjs) */
    /* 0.5.2: what an x402 shop asks for, read with one ordinary request (bin/offer.mjs) */
    case "offer": { const { runOffer } = await import("./offer.mjs"); process.exitCode = await runOffer(process.argv.slice(3), (x) => print(forTerminal(x))); break; }
    case "shop-test": { const { run } = await import("./shop-test.mjs"); process.exitCode = await run(process.argv.slice(3), (x) => print(forTerminal(x))); break; }
    /* 0.5.1: who can use this signed payment, and until when (bin/signature.mjs); read here, sent nowhere */
    case "signature": { const { run } = await import("./signature.mjs"); process.exitCode = await run(process.argv.slice(3), (x) => print(forTerminal(x))); break; }
    case "--version": case "-v": print(VERSION); break;
    case undefined: case "help": case "--help": case "-h": print(HELP); break;
    /* a mistyped command must not look like a success to a script */
    default: process.stderr.write("afg: unknown command " + JSON.stringify(String(cmd).slice(0, 40)) + "\n\n"); print(HELP); process.exitCode = 1;
  }
} catch (e) { process.stderr.write("afg: " + forTerminal(e.message || e) + "\n"); process.exitCode = 1; }
