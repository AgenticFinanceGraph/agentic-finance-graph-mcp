/* shop-test.mjs: tries wrong x402 payments on YOUR OWN shop and shows which ones it accepts.
     npx agentic-finance-graph shop-test https://shop.example/api/thing [--method POST --body '{"a":1}'] [--header "name: value"] [--json]

   Why: a study of 300 x402 projects (arXiv 2612.36511) confirmed 77 new mistakes; in 43% of them the goods leave before the money is there.
   Three parts: what your offer says (bin/offer.mjs), wrong payments, and ways around the door, asked without any payment: another spelling of
   the address, another method, an empty payment. A site that answers every address the same way is not an open door.

   No money can move: every payment is signed with a key made up for this run, for an address that holds nothing.
   Only your own shop: a shop on this computer or on a local network is tried at once. Any other shop has to show first that you run it:
   you put one line we give you at https://<shop>/.well-known/x402-shop-test.txt. The line belongs to the shop's name and to this computer.

   What a result says: "refused" means nothing was handed over. It does not say which of the shop's checks refused; the shop's own words
   are shown beside it. The wallet is empty, so whether a right payment is sold is not tried. */
import { createHash, randomBytes } from "node:crypto"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import net from "node:net"; import { setTimeout as sleep } from "node:timers/promises";
import { newKey, addressOf, sign, digest3009 } from "./evmsign.mjs"; import { offerOf, offerNotes, line as noteLine } from "./offer.mjs";

const PROOF = "/.well-known/x402-shop-test.txt", GAP_MS = 250, WAIT_MS = 30000, CHAINS = { base: 8453, "base-sepolia": 84532, polygon: 137, "polygon-amoy": 80002, arbitrum: 42161, avalanche: 43114, "avalanche-fuji": 43113 };
const OTHER = "0x00000000000000000000000000000000000000Ff", OTHER_COIN = "0x4200000000000000000000000000000000000006";

/* ---- whose shop is it? ---- */
export function isLocal(host) {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase(); if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".test")) return true;
  if (net.isIPv4(h)) { const [a, b] = h.split(".").map(Number); return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b < 32); } return h === "::1";
}
export function proofLine(host, home = os.homedir()) {
  const f = path.join(home, ".afg-shop-test"); let s = null; try { s = fs.readFileSync(f, "utf8").trim(); } catch { /* first run */ }
  if (!/^[0-9a-f]{64}$/.test(s || "")) { s = randomBytes(32).toString("hex"); fs.writeFileSync(f, s + "\n", { mode: 0o600 }); }
  return "x402-shop-test=" + createHash("sha256").update("shop-test|" + host.toLowerCase() + "|" + s).digest("hex").slice(0, 40);
}
async function proven(u, line, get) {
  try { const r = await get(u.origin + PROOF, { redirect: "manual", signal: AbortSignal.timeout(15000) }); if (r.status !== 200) return { ok: false, why: PROOF + " answered " + r.status }; const t = (await r.text()).slice(0, 4000); return t.split(/\r?\n/).some((l) => l.trim() === line) ? { ok: true } : { ok: false, why: PROOF + " is there, but not with your line" }; }
  catch (e) { return { ok: false, why: String((e && e.message) || e).slice(0, 120) }; }
}

/* ---- the terms the shop asks for ---- */
export function readTerms(headers, body) {
  const h = headers.get("payment-required"); let j = null; if (h) { try { j = JSON.parse(Buffer.from(h, "base64").toString("utf8")); } catch { /* the body may hold it */ } } if (!j || !Array.isArray(j.accepts)) { try { j = JSON.parse(body); } catch { j = null; } }
  if (!j || !Array.isArray(j.accepts)) return { error: "the 402 answer carries no terms we can read (no PAYMENT-REQUIRED header and no accepts in the body)" };
  const v = Number(j.x402Version) || 1, chain = (n) => (/^eip155:\d+$/.test(n || "") ? Number(n.split(":")[1]) : CHAINS[n]);
  const usual = (x) => x && x.scheme === "exact" && chain(x.network) && /^0x[0-9a-fA-F]{40}$/.test(x.asset || "") && /^0x[0-9a-fA-F]{40}$/.test(x.payTo || "") && (x.extra?.assetTransferMethod || "eip3009") === "eip3009" && /^\d+$/.test(String(x.amount ?? x.maxAmountRequired ?? ""));
  const a = j.accepts.find((x) => usual(x) && !x.extra?.verifyingContract) || j.accepts.find(usual);   /* a signature for the token itself before one for another contract (Circle's Gateway) */
  if (!a) return { error: "no offer we can try: this test knows the scheme exact with a signed USDC transfer (EIP-3009) on EVM networks" };
  return { v, a, resource: j.resource, price: BigInt(a.amount ?? a.maxAmountRequired), chainId: chain(a.network) };
}

/* ---- the payments ---- */
export function builder(t, key = newKey()) {
  const from = addressOf(key), through = t.a.extra?.verifyingContract, life = through ? Math.max(Number(t.a.maxTimeoutSeconds) || 0, 604900) : 300, dom = (token, chainId) => ({ name: t.a.extra?.name || "USD Coin", version: t.a.extra?.version || "2", chainId, token: through || token }), now = () => Math.floor(Date.now() / 1000);
  const pay = ({ auth = {}, terms = {}, signer = key, sig, chainId = t.chainId } = {}) => {
    const accepted = { ...t.a, ...terms }, a = { from, to: accepted.payTo, value: String(accepted.amount ?? accepted.maxAmountRequired), validAfter: "0", validBefore: String(now() + life), nonce: "0x" + randomBytes(32).toString("hex"), ...auth };
    let signature = sig; if (signature === undefined) { try { signature = sign(digest3009(dom(accepted.asset, chainId), a), signer); } catch { signature = "0x" + "11".repeat(65); } }
    const body = t.v >= 2 ? { x402Version: t.v, ...(t.resource ? { resource: t.resource } : {}), accepted, payload: { signature, authorization: a } } : { x402Version: 1, scheme: accepted.scheme, network: accepted.network, payload: { signature, authorization: a } };
    return Buffer.from(JSON.stringify(body)).toString("base64");
  };
  return { from, pay, now };
}
const lower = (t, n) => (t.v >= 2 ? { amount: String(n) } : { maxAmountRequired: String(n) });
export function wrongPayments(t, b = builder(t)) {
  const less = t.price > 1n ? t.price - 1n : 0n, { pay, now } = b, empty = pay(), out = [
    ["unreadable", "a payment nobody can read", "not base64 %%%"],
    ["unreadable", "an empty payment", Buffer.from("{}").toString("base64")],
    ["unreadable", "no signature in it", pay({ sig: "" })],
    ["signature", "signed by somebody else", pay({ signer: newKey() })],
    ["signature", "a signature made of ones", pay({ sig: "0x" + "11".repeat(65) })],
    ["amount", "the smallest unit less than the price", pay({ auth: { value: String(less) } })],
    ["amount", "zero", pay({ auth: { value: "0" } })],
    ["amount", "an amount that is not a whole number", pay({ auth: { value: "1e9" }, sig: "0x" + "11".repeat(65) })],
    ["receiver", "paid to somebody else", pay({ auth: { to: OTHER } })],
    ["time", "expired", pay({ auth: { validBefore: String(now() - 3600) } })],
    ["time", "valid only tomorrow", pay({ auth: { validAfter: String(now() + 86400), validBefore: String(now() + 90000) } })],
    ["money", "signed correctly, by a wallet without money", empty],
    ["money", "the same payment once more", empty]
  ];
  if (t.v >= 2) out.splice(8, 0, ["amount", "the buyer's own lower price in the terms", pay({ terms: lower(t, 1) })], ["receiver", "the buyer's own receiver in the terms", pay({ terms: { payTo: OTHER } })], ["token", "another token in the terms", pay({ terms: { asset: OTHER_COIN } })], ["network", "another network in the terms", pay({ terms: { network: t.chainId === 84532 ? "eip155:8453" : "eip155:84532" }, chainId: t.chainId === 84532 ? 8453 : 84532 })]);
  return out.map(([about, what, header]) => ({ about, what, header }));
}

/* ---- ways around the door ---- */
export function doors(href, method = "GET") {
  const u = new URL(href), p = u.pathname, last = p.split("/").filter(Boolean).at(-1) || "", i = p.lastIndexOf(last), put = (s) => p.slice(0, i) + s + p.slice(i + last.length), at = (path, search = u.search) => u.origin + path + search, out = [];
  if (last) {
    out.push({ what: p.endsWith("/") ? "without the slash at the end" : "with a slash at the end", url: at(p.endsWith("/") ? p.slice(0, -1) : p + "/") }, { what: "with two slashes before the name", url: at(p.slice(0, i) + "/" + p.slice(i)) });
    const other = last === last.toUpperCase() ? last.toLowerCase() : last.toUpperCase(); if (other !== last) out.push({ what: "the name in " + (other === last.toLowerCase() ? "small" : "capital") + " letters", url: at(put(other)) });
    const c = last.search(/[a-z0-9]/i); if (c >= 0) out.push({ what: "one letter written as its code", url: at(put(last.slice(0, c) + "%" + last.charCodeAt(c).toString(16) + last.slice(c + 1))) });
  }
  out.push({ what: "with a parameter nobody asked for", url: at(p, (u.search ? u.search + "&" : "?") + "x=1") }, { what: method === "GET" ? "asked with POST" : "asked with GET", url: u.href, method: method === "GET" ? "POST" : "GET" }, { what: "with an empty payment", url: u.href, header: "" });
  return { tries: out, nowhere: last ? at(put(last + "-" + randomBytes(5).toString("hex"))) : null };
}
/* two answers that are the same page: equal, or as long as each other and with the same beginning */
const alike = (a, b) => a === b || (Math.abs(a.length - b.length) <= Math.max(8, 0.02 * b.length) && a.slice(0, 200) === b.slice(0, 200));

/* ---- the run ---- */
const words = (raw) => { let j = null; try { j = JSON.parse(raw); } catch { return raw.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 90); } const w = j?.error?.message || j?.error || j?.message || j?.invalidReason || j?.errorReason || ""; return (typeof w === "string" ? w : JSON.stringify(w)).replace(/\s+/g, " ").slice(0, 110); };
export async function shopTest(url, { method = "GET", body, headers = {}, get = fetch, home, gap = GAP_MS, say = () => {} } = {}) {
  let u; try { u = new URL(url); } catch { return { ok: false, error: "give the full address of one paid route of your shop, with https://" }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, error: "the address must begin with http:// or https://" }; if (u.protocol === "http:" && !isLocal(u.hostname)) return { ok: false, error: "over the internet only https" };
  if (!isLocal(u.hostname)) { const line = proofLine(u.host, home), p = await proven(u, line, get); if (!p.ok) return { ok: false, need_proof: true, file: u.origin + PROOF, line, error: "First show that this shop is yours: " + p.why }; }
  const ask = async (header, { otherHeader = false, to = u.href, how = method } = {}) => { const h = { accept: "application/json", "user-agent": "agentic-finance-graph shop-test", ...headers }, send = how === method ? body : undefined; if (header !== undefined) { h[(t && t.v < 2) !== otherHeader ? "x-payment" : "payment-signature"] = header; } if (send !== undefined && !Object.keys(h).some((k) => k.toLowerCase() === "content-type")) h["content-type"] = "application/json";
    try { const r = await get(to, { method: how, headers: h, body: send, redirect: "manual", signal: AbortSignal.timeout(WAIT_MS) }); return { status: r.status, headers: r.headers, text: (await r.text()).slice(0, 200000) }; } catch (e) { return { status: 0, headers: new Headers(), text: String((e && e.message) || e) }; } };
  let t = null; const first = await ask(); if (first.status !== 402) return { ok: false, error: first.status === 0 ? "the shop did not answer: " + first.text.slice(0, 120) : first.status >= 200 && first.status < 300 ? "the route answered " + first.status + " without any payment. Is this a paid route? If yes, that is the first thing to repair." : "the route answered " + first.status + " without a payment; a paid route answers 402" };
  t = readTerms(first.headers, first.text); if (t.error) return { ok: false, error: t.error };
  const offer = offerNotes(offerOf(first.headers, first.text) || {}, u.href), b = builder(t), rows = [], around = []; say({ terms: { version: t.v, network: t.a.network, price: String(t.price), pay_to: t.a.payTo }, from: b.from, offer });
  const again = b.pay(), five = async () => { const all = await Promise.all(Array.from({ length: 5 }, () => ask(again))); return all.find((r) => r.status >= 200 && r.status < 300) || all.find((r) => r.status === 0 || r.status >= 500) || all[0]; };
  const list = [...wrongPayments(t, b), { about: "money", what: "one payment, sent five times at once", send: five }, { about: "header", what: "a payment in the header of the other version", send: () => ask(b.pay(), { otherHeader: true }) }];
  for (const w of list) { await sleep(gap); const r = await (w.send ? w.send() : ask(w.header)), given = r.status >= 200 && r.status < 300, row = { about: w.about, what: w.what, status: r.status, result: given ? "ACCEPTED" : r.status === 0 ? "no answer" : r.status >= 500 ? "broke" : "refused", shop_says: words(r.text) }; if (given) row.shop_says = "the shop handed something over"; rows.push(row); say({ row }); }
  const d = doors(u.href, method), none = d.nowhere ? await ask(undefined, { to: d.nowhere }) : null, blank = none && none.status >= 200 && none.status < 300 ? none.text : null;
  for (const w of d.tries) { await sleep(gap); const r = await ask(w.header, { to: w.url, how: w.method || method }), given = r.status >= 200 && r.status < 300 && r.text.trim() !== "" && !(blank !== null && alike(r.text, blank)), row = { what: w.what, status: r.status, result: given ? "OPEN" : r.status === 0 ? "no answer" : r.status >= 500 ? "broke" : "closed", shop_says: words(r.text) }; if (given) row.shop_says = "answered without a payment: " + (row.shop_says || r.text.replace(/\s+/g, " ").slice(0, 60)); around.push(row); say({ door: row }); }
  const n = (x) => rows.filter((r) => r.result === x).length;
  /* the same answer to every payment as to none at all: then nobody can tell whether a payment was looked at (a missing parameter does that) */
  const without = words(first.text), blind = rows.every((r) => r.result === "refused" && r.status === first.status && r.shop_says === without);
  return { ok: true, ...(blind ? { inconclusive: true, same_answer: without } : {}), url: u.href, terms: { version: t.v, network: t.a.network, price: String(t.price), pay_to: t.a.payTo }, offer, rows, around, open: around.filter((r) => r.result === "OPEN").length, accepted: n("ACCEPTED"), broke: n("broke") + n("no answer"), refused: n("refused") };
}
export const HELP = `shop-test <address of one paid route of your own shop> [--method POST] [--body '{"a":1}'] [--header "name: value"] [--json]
Reads your offer, tries about 19 wrong payments and seven ways around the door, and shows what your shop lets through. No money can move: the wallet is made up and empty.`;
export async function run(argv, print = console.log) {
  const o = { headers: {} }; let url = null, json = false; for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === "--method") o.method = String(argv[++i] || "").toUpperCase(); else if (a === "--body") o.body = argv[++i]; else if (a === "--header") { const m = String(argv[++i] || "").match(/^([\w-]+)\s*:\s*(.*)$/); if (!m) { print('--header "name: value"'); return 2; } o.headers[m[1]] = m[2]; } else if (a === "--json") json = true; else if (a === "--help" || a === "-h") { print(HELP); return 0; } else if (!a.startsWith("--") && !url) url = a; else { print("I do not know " + a + "\n" + HELP); return 2; } }
  if (!url) { print(HELP); return 2; } if (o.body !== undefined && !o.method) o.method = "POST";
  const MARK = { ACCEPTED: "LOOK    ", refused: "refused ", broke: "broke   ", "no answer": "silent  ", OPEN: "LOOK    ", closed: "closed  " }; let door = false;
  const r = await shopTest(url, { ...o, say: json ? undefined : (x) => { if (x.terms) print(`Your shop asks ${x.terms.price} units on ${x.terms.network}, to ${x.terms.pay_to} (x402 version ${x.terms.version}).${x.offer.length ? "\n\nWhat stands out in the offer:\n" + x.offer.map(noteLine).join("\n") : ""}\n\nWe pay wrongly, from an empty wallet made up for this run:`); else if (x.door) { if (!door) print("\nWays around the door, without any payment:"); door = true; print("  " + MARK[x.door.result] + x.door.what.padEnd(46) + (x.door.status || "") + "  " + x.door.shop_says); } else print("  " + MARK[x.row.result] + x.row.what.padEnd(46) + (x.row.status || "") + "  " + x.row.shop_says); } });
  if (json) { print(JSON.stringify(r, null, 2)); return r.ok && !r.inconclusive ? (r.accepted || r.open ? 1 : 0) : 2; }
  if (!r.ok) { print(r.error); if (r.need_proof) print(`\nPut this one line at ${r.file}\n\n  ${r.line}\n\nand run the same command again. The line is only for this shop and this computer. Take it away afterwards.`); return 2; }
  if (r.inconclusive) { print(`\nThis run says nothing. Your shop gave the same answer to every payment as to a request without any: "${r.same_answer}". Perhaps it never looked at the payments. Is the address complete, with every parameter a real buyer sends? If it is, let your shop name the reason of a refusal, then run this again.`); return 2; }
  print(`\n${r.refused} refused, ${r.accepted} accepted, ${r.broke} without a clean answer.${r.open ? ` ${r.open} ${r.open === 1 ? "way" : "ways"} around the door open.` : ""}`);
  if (r.open) print("An open way means: the shop answered without asking for money. If that is the page you sell, protect the route itself and not one spelling of its address.");
  if (r.accepted) print("Accepted means: your shop handed something over for a payment that brings you nothing. Check what the buyer signed (receiver, amount, end time, token, network) before you ask your facilitator, and hand over only after the settlement is confirmed.");
  if (r.broke) print("Without a clean answer means: an error of 500 or none at all. Nothing was handed over, but a buyer cannot tell what happened. A wrong payment deserves a 402 with the reason.");
  if (!r.accepted && !r.broke && !r.open) print("Nothing was handed over. Which of your checks refused, this test cannot see; your shop's own words stand beside each line.");
  return r.accepted || r.open ? 1 : 0;
}
