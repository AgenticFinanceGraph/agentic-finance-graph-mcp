/* x402-payee-hook.mjs — an x402 client hook that needs no account, no registration and no configuration.
   No dependencies: Node 18+ or a browser (global fetch).

   In x402 the server names the address to pay. Before the scheme signs, this hook answers four questions about that
   address and lets the operator decide what to do with the answers:

     1. at home, with no call to anybody: is it a look-alike of an address this client already paid, or of one on the
        client's own list? (the first 3 and the last 4 hex characters are equal and the address is a different one);
     2. one free call (https://agenticfinancegraph.com/api/planted, no key): was this address planted as a look-alike
        copy in a wallet's history, or does its account run the code such copies run?
        In the same answer (0.7.0): did somebody else take this wallet over, and can anybody spend from this address at all?
     3. one free call, only when the page being bought is known (https://agenticfinancegraph.com/api/seller): does the
        public directory of x402 services list this site with OTHER pay-to addresses? Reported; it aborts only if you ask.

     // npm install agentic-finance-graph
     import { makePayeeHook } from "agentic-finance-graph/bin/x402-payee-hook.mjs";
     client.onBeforePaymentCreation(makePayeeHook());

   x402 (@x402/core 2.x) runs `onBeforePaymentCreation` hooks after its own spend controls and before the scheme signs
   the payload; a hook aborts by returning { abort: true, reason }. A client that is not built on @x402/core can call
   checkPayee({ payTo, network, resource }) and read the same answer.

   Options (all optional):
     abortOn        which findings abort. Default ["planted", "lookalike", "taken_over", "dead_end"] (the last two since
                    0.7.0: a wallet that was taken over, and an address nobody can spend from, such as a burn address or
                    the contract of a token). Also known: "site_other_addresses" (the
                    directory lists this site, or its domain, with other pay-to addresses and not this one) and
                    "other_site" (the directory lists this address for another site).
     knownPayees    addresses this client pays on purpose; an address on the list is never a look-alike of the list, and
                    one nobody can spend from is paid when it stands here. A wallet that was taken over is not: that can
                    happen to a payee you have paid for a year.
     remember       true (default): the hook keeps, in memory, each address it let through, so that a later look-alike
                    of it is refused. The memory ends with the process; give knownPayees for more.
     site           true (default): ask question 3 when the resource's host is known.
     onUnavailable  "warn" (default): when our service does not answer, the payment goes on and the log says so;
                    "abort" fails closed; "allow" goes on silently.
     origin         an origin guard (makeOrigin in origin.mjs) that was given what the agent read for this task. The address the
                    service asks for is added to it, and its answer comes first: "refuse" aborts (the address stands only where
                    no person can see it); "hold" does what onHold says.
     ownerHosts     services the owner named, for the origin guard: an address they ask for is not held for being new.
     onHold         "abort" (default): a payment a person should look at is not signed; "warn": it goes on and the log says so.
     timeoutMs      how long to wait for each call (default 3500).
     log            a function that receives one object per payment: what was asked, what was found, what was decided.
     api, fetchImpl another origin and another fetch (tests).

   What it checks: Base only (eip155:8453); a payment on another network stops, or goes on with onUncheckable: "warn" (0.4.0).
   What it cannot see: a copy nobody has seen planted and whose account holds no known code; who holds an address.
   A finding is a measurement about an address, never a statement about its owner, and "not planted" is not a statement
   that the address is safe. The address asked is public chain data; nothing else about the payment is sent.

   For a registered agent, the Gate hook beside this file (x402-gate-hook.mjs) adds the agent's own ledger history, a
   written policy and a signed receipt. The two hooks can run together. */

import { inFull, takenOf, deadEndOf, PAYEE_WORDS, ASK_AGAIN } from "./payee-facts.mjs";

export const API = "https://agenticfinancegraph.com";
export const FINDINGS = ["planted", "lookalike", "taken_over", "dead_end", "site_other_addresses", "other_site"];
export const ABORT_ON = ["planted", "lookalike", "taken_over", "dead_end"];
export const NETWORK = "eip155:8453";
const ADDR = /^0x[0-9a-f]{40}$/;
const lower = (a) => String(a || "").toLowerCase();

/** true when a looks like b and is not b: the first 3 and the last 4 hex characters are equal (the rule of
    afg-ows-policy and of `afg lookalike`). */
export function lookalike(a, b) {
  const x = lower(a).replace(/^0x/, ""), y = lower(b).replace(/^0x/, "");
  return x.length === 40 && y.length === 40 && x !== y && x.slice(0, 3) === y.slice(0, 3) && x.slice(-4) === y.slice(-4);
}

/** The host of the page being bought, lower case, or null. */
export function hostOf(resource) {
  try { const u = new URL(String(resource)); return /^https?:$/.test(u.protocol) && u.hostname ? u.hostname.toLowerCase() : null; } catch { return null; }
}

/** GET one of our free JSON routes. Returns the parsed body of a 200; throws on anything else. */
export async function getJson(path, o = {}) {
  try { return await getOnce(path, o); }
  catch (e) { if ((e && e.name === "AbortError") || !/fetch failed|network|ECONN|socket|HTTP 50[23]/i.test(String((e && e.message) || e))) throw e; await new Promise((r) => setTimeout(r, o.pauseMs ?? 1500)); return getOnce(path, o); }   /* asked again once when the connection failed */
}
async function getOnce(path, { api = API, fetchImpl = globalThis.fetch, timeoutMs = 3500 } = {}) {
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetchImpl(String(api).replace(/\/+$/, "") + path, { method: "GET", headers: { accept: "application/json" }, signal: ac.signal });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  } finally { clearTimeout(timer); }
}

/** The three questions for one address. Never throws: what could not be read is in `unavailable`.
    Returns { address, network, checked, findings: [..], lookalike_of, planted, taken_over, dead_end, site, unavailable: [..] }.
    homeFirst: when the address is a look-alike of a known payee, answer at once and call nobody. */
export async function checkPayee({ payTo, network = NETWORK, resource = null, knownPayees = [], site = true, homeFirst = false, api, fetchImpl, timeoutMs } = {}) {
  const address = lower(payTo), out = { address, network, checked: false, findings: [], lookalike_of: null, planted: null, taken_over: null, dead_end: null, site: null, unavailable: [] };
  if (!ADDR.test(address)) { out.findings.push("not_an_address"); return out; }
  if (network !== NETWORK) return out;
  out.checked = true;
  /* 1. at home */
  const known = [...new Set((Array.isArray(knownPayees) ? knownPayees : []).map(lower).filter((a) => ADDR.test(a)))];
  if (!known.includes(address)) { const twin = known.find((k) => lookalike(address, k)); if (twin) { out.lookalike_of = twin; out.findings.push("lookalike"); if (homeFirst) return out; } }   /* homeFirst: a look-alike found at home is answered without any call */
  /* 2 and 3, together */
  const host = site ? hostOf(resource) : null, io = { api, fetchImpl, timeoutMs };
  const [p, s] = await Promise.all([
    getJson("/api/planted?address=" + address, io).catch((e) => ({ failed: String((e && e.message) || e).slice(0, 80) })),
    host ? getJson("/api/seller?address=" + address + "&site=" + encodeURIComponent(host), io).catch((e) => ({ failed: String((e && e.message) || e).slice(0, 80) })) : null]);
  if (!p || p.failed || typeof p.planted !== "boolean") out.unavailable.push("planted" + (p && p.failed ? " (" + p.failed + ")" : ""));
  else {
    out.planted = { value: p.planted, basis: Array.isArray(p.basis) ? p.basis : [], first_planted: (p.list && p.list.first_planted) || null, last_planted: (p.list && p.list.last_planted) || null, as_of: p.as_of || null };
    if (p.planted) out.findings.push("planted");
    /* 0.7.0, from the same answer. What is not in it was not read, and that is said */
    const t = takenOf(p), d = deadEndOf(p); if (t) { out.taken_over = t; out.findings.push("taken_over"); } if (d) { out.dead_end = d; if (!known.includes(address)) out.findings.push("dead_end"); }
    if (!p.planted && !inFull(p)) out.unavailable.push("taken_over");
  }
  if (host) {
    const m = s && !s.failed && s.host_check && typeof s.host_check.match === "string" ? s.host_check.match : null;
    if (!m) out.unavailable.push("site" + (s && s.failed ? " (" + s.failed + ")" : ""));
    else {
      out.site = { host, match: m, as_of: s.as_of || null };
      if (m === "site_listed_with_other_addresses" || m === "domain_listed_with_other_addresses") out.findings.push("site_other_addresses");
      if (m === "listed_for_another_site") out.findings.push("other_site");
    }
  }
  return out;
}

/** The sentence an abort gives, one per finding. */
export function reasonOf(r, finding) {
  const a = r.address;
  if (finding === "not_an_address") return "payTo is not an address";
  if (finding === "lookalike") return "Agentic Finance Graph: " + a + " has the first and last characters of " + r.lookalike_of + ", an address this client paid before, and is a different address. Compare all 40 characters.";
  if (finding === "planted") { const p = r.planted || {}; return "Agentic Finance Graph: " + a + " " + (p.basis && p.basis.includes("list") ? "was planted as a look-alike copy in a wallet's history" + (p.first_planted ? ", first on " + String(p.first_planted).slice(0, 10) : "") : "is an account that runs the code planted copies run") + ". Compare all 40 characters with the address you mean, and take it from the party you pay."; }
  if (finding === "taken_over" || finding === "dead_end") return "Agentic Finance Graph: " + a + " " + PAYEE_WORDS[finding](r[finding]) + ". " + ASK_AGAIN;
  if (finding === "site_other_addresses") return "Agentic Finance Graph: the public directory of x402 services lists " + r.site.host + (r.site.match === "domain_listed_with_other_addresses" ? " (its domain)" : "") + " with other pay-to addresses and not with " + a + ". A site can change its address; ask the seller before you pay.";
  if (finding === "other_site") return "Agentic Finance Graph: the public directory of x402 services lists " + a + " for another site, not for " + r.site.host + ".";
  return "Agentic Finance Graph: " + finding;
}

export function makePayeeHook(opts = {}) {
  const abortOn = opts.abortOn || ABORT_ON;
  if (!Array.isArray(abortOn)) throw new Error("abortOn must be a list of findings");
  for (const f of abortOn) if (!FINDINGS.includes(f)) throw new Error("unknown finding in abortOn: " + f + "; known: " + FINDINGS.join(", "));
  const onUnavailable = opts.onUnavailable || "warn";
  if (!["warn", "abort", "allow"].includes(onUnavailable)) throw new Error("onUnavailable must be warn, abort or allow");
  if (opts.knownPayees != null && (!Array.isArray(opts.knownPayees) || opts.knownPayees.some((a) => !ADDR.test(lower(a))))) throw new Error("knownPayees must be a list of 0x addresses");
  const onUncheckable = opts.onUncheckable || "abort"; if (!["abort", "warn"].includes(onUncheckable)) throw new Error("onUncheckable must be abort or warn");   /* 0.4.0 */
  const onHold = opts.onHold || "abort", ownerHosts = new Set((opts.ownerHosts || []).map((h) => String(h).toLowerCase()));
  if (!["abort", "warn"].includes(onHold)) throw new Error("onHold must be abort or warn");
  if (opts.origin != null && (typeof opts.origin.check !== "function" || typeof opts.origin.asked !== "function")) throw new Error("origin must be made with makeOrigin (origin.mjs)");
  const remember = opts.remember !== false, log = opts.log || (() => {});
  const seen = new Set((opts.knownPayees || []).map(lower));
  return async function onBeforePaymentCreation(context) {
    const req = context?.selectedRequirements || context?.paymentRequirements || context || {};
    const resource = context?.paymentRequired?.resource?.url || req.resource || context?.resource || null;
    const base = { payTo: lower(req.payTo), network: req.network, asset: req.asset, scheme: req.scheme, amount: req.amount, resource, at: new Date().toISOString() };
    if (opts.origin) {
      const host = hostOf(resource); opts.origin.asked({ payTo: req.payTo, host, sentBy: host && ownerHosts.has(host) ? "owner" : null });
      const o = opts.origin.check(req.payTo), reason = "Agentic Finance Guard: " + (o.answer === "refuse" ? "not paid. " : "a person should look first. ") + o.why;
      if (o.answer === "refuse" || (o.answer === "hold" && onHold === "abort")) { log({ ...base, decision: "abort", findings: ["origin_" + o.answer], origin: o, reason }); return { abort: true, reason }; }
      if (o.answer === "hold") log({ ...base, decision: "note", findings: ["origin_hold"], origin: o, reason: "WARN " + reason });
    }
    const r = await checkPayee({ payTo: req.payTo, network: req.network, resource, knownPayees: [...seen], site: opts.site !== false, homeFirst: abortOn.includes("lookalike"), api: opts.api, fetchImpl: opts.fetchImpl, timeoutMs: opts.timeoutMs });
    if (r.findings.includes("not_an_address")) { log({ ...base, decision: "abort", findings: r.findings, reason: reasonOf(r, "not_an_address") }); return { abort: true, reason: reasonOf(r, "not_an_address") }; }
    if (!r.checked) {
      const reason = "not checked: this check reads Base, and this payment is on " + (req.network || "an unnamed network");
      if (onUncheckable === "abort") { const why = "Agentic Finance Guard: " + reason + ". To let such payments go on, set onUncheckable: \"warn\"."; log({ ...base, decision: "abort", findings: [], unchecked: true, reason: why }); return { abort: true, reason: why }; }
      log({ ...base, decision: "allow", findings: [], unchecked: true, reason: "WARN " + reason }); return;
    }
    const hit = r.findings.find((f) => abortOn.includes(f));
    if (hit) { const reason = reasonOf(r, hit); log({ ...base, decision: "abort", findings: r.findings, planted: r.planted, taken_over: r.taken_over, dead_end: r.dead_end, lookalike_of: r.lookalike_of, site: r.site, unavailable: r.unavailable, reason }); return { abort: true, reason }; }
    /* the planted answer is the one this hook exists for: without it the operator's choice decides. 0.7.0: the same when it says nothing about a takeover */
    const silent = r.unavailable.some((u) => u.startsWith("planted")) && abortOn.includes("planted");
    if (silent || (r.unavailable.includes("taken_over") && abortOn.includes("taken_over"))) {
      const reason = silent ? "Agentic Finance Graph: the planted-copy check did not answer (" + r.unavailable.join("; ") + ")" : "Agentic Finance Graph: whether " + r.address + " was taken over could not be read";
      /* 0.3.16: past the limit of checks a minute (HTTP 429) an address this hook has not checked before stops; that is not our outage */
      const limited = r.unavailable.some((u) => /HTTP 429/.test(u)) && !seen.has(r.address) && onUnavailable !== "allow";
      if (onUnavailable === "abort" || limited) { const why = limited ? reason + ". The limit of checks a minute is reached, and this address was not checked before." : reason; log({ ...base, decision: "abort", findings: r.findings, unavailable: r.unavailable, reason: why }); return { abort: true, reason: why }; }
      log({ ...base, decision: "allow", findings: r.findings, lookalike_of: r.lookalike_of, site: r.site, unavailable: r.unavailable, reason: onUnavailable === "warn" ? "WARN " + reason : reason });
      return;   /* 0.3.16: an address that was not checked is not remembered as a known one */
    }
    log({ ...base, decision: "allow", findings: r.findings, planted: r.planted, taken_over: r.taken_over, dead_end: r.dead_end, lookalike_of: r.lookalike_of, site: r.site, unavailable: r.unavailable, reason: r.findings.length ? "found and not in abortOn: " + r.findings.join(", ") : "not a planted copy by the list or by the account's code, not on the list of wallets that were taken over, and no look-alike of an address paid before. That is all this says." });
    if (remember) seen.add(r.address);
  };
}
