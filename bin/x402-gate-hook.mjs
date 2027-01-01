/* x402-gate-hook.mjs — an x402 client hook that asks Agentic Finance Graph's free Gate (advisory) before a payment
   is signed, and lets the operator decide what to do with the answer. No dependencies: Node 18+ (global fetch).

   x402 (@x402/core 2.x) runs `onBeforePaymentCreation` hooks after its own spend controls and before the scheme signs
   the payload. The hook receives the selected payment requirements (scheme, network as CAIP-2, asset, atomic amount,
   payTo, …) and aborts by returning { abort: true, reason }.

   The Gate (https://agenticfinancegraph.com/ai-agent-security-layer-gate-watch-pass-shadow) answers
   block / warn / log / allow with every reason, from nine measured facts about the payee, the paying agent's own
   ledger history and a policy in the AP2 constraint vocabulary. AFG never blocks anything itself and records every
   decision; this hook is where the operator's choice lives:

     // npm install agentic-finance-graph
     import { makeGateHook } from "agentic-finance-graph/bin/x402-gate-hook.mjs";
     client.onBeforePaymentCreation(makeGateHook({ agent: "45978", policy_name: "recommended-v6", abortOn: ["block"] }));

   Options: agent (your agent's token id, slug or bound wallet; required), policy_name (log-only | balanced | recommended |
   recommended-v3 | recommended-v4 | recommended-v5 | recommended-v6 | strict) or policy (your own object in the AP2 vocabulary), abortOn (decisions that abort; default
   ["block"]), onUnavailable ("warn" allows and logs when AFG cannot be reached, the default; "abort" fails closed;
   "allow" fails open silently), key (your key for the Gate, afgg_…: its own limit instead of 30 checks a minute for one
   internet address; keep it out of the model's reach), onLimit (when the limit of checks a minute is reached; "known",
   the default: an address the Gate allowed in the last ten minutes goes on, up to that amount and until such payments
   add up to uncheckedUsd in an hour (default 1 dollar), and any other payment stops; "abort": every payment stops;
   "warn": payments go on unchecked and the log says so), minUsd (skip the call below this value), client_ref (see below), log (a function
   receiving one object per decision), onAlert (see below), url (the MCP endpoint), fetchImpl and timeoutMs (tests).

   onAlert (0.5.0): a function called only for what a person should see, so that a warning does not end in a log nobody
   reads: a payment that goes on with a warning ("warned"), one that was stopped ("stopped"), and one that went on
   without a check ("not_checked"). It gets { kind, text, went_on, agent, payTo, usd, reasons, decision_id, proof,
   approve, good_until, same_in_last_hour, at }; text is one plain sentence to send as it is. The same address with the same
   reasons rings once an hour; the log keeps every one. It is not waited for, and if it fails the payment is not
   affected.

     makeGateHook({ agent: "45978", policy_name: "recommended-v6", onAlert: (a) => sendToMyChat(a.text) })

   A payment you want and a limit stopped (0.5.2, gate.approval.v1): when only limits stand against it, and nothing that is
   known about the address, the reason of the abort, the log (ask_the_owner) and the alert (approve) carry a link. The
   owner opens it, sees the receiver and the amount, and signs: that one payment passes, once. Your program then tries
   the payment again. A planted copy never gets such a link.

   onKnownFake (0.5.2; default "abort"): a policy of your own may say nothing about planted copies, and then the Gate's
   decision does not name one. An address on our list of planted copies, or one that runs their code, stops the payment
   all the same. "follow" does what the policy says and nothing more. Our named policies refuse such addresses anyway.

   maxValidSeconds (0.5.1; default 3600): how long a signature may stay good. Whoever holds a signed payment can send it to
   the chain until it ends. When a shop asks for longer, the log and onAlert say so ("long_signature"), and with
   onLongSignature: "abort" the payment stops. On 24 December 2026 none of 221 shops asked for more than an hour.

   good_until (gate.answer.validity.v1): a yes is good for ten minutes. This hook asks right before the payment is
   signed, so it needs nothing from you; if your program holds a payment for a person after the check, ask again.

   Since 13 Nov 2026 each decision object passed to log carries receipt: the Gate's signed receipt (agent, payee, amount,
   the policy by name and by the SHA-256 of all its limits, decision, reasons, time; Ed25519; gate.receipt.v2 since
   24 Nov 2026, gate.receipt.v3 for an answer given under a pinned policy), to keep beside the payment as proof that it
   was checked first. It is null when the Gate gave no receipt.

   A pinned policy (gate.policy.pin.v1): the owner of an agent's registration can pin one policy to the agent. While it
   is pinned, the Gate evaluates each check under the policy this hook asks with and under the pinned one, and answers
   with the worse decision, so a weaker policy here cannot weaken the answer. The answer then carries pin (the pinned
   policy's SHA-256, since when), decision_asked, decision_pinned, decided_by and pin_reasons. When the pin decides, the
   abort reason says so and gives the pin's reasons; each decision object passed to log carries the same fields (null
   when no pin is in force). Read an agent's pin at https://agenticfinancegraph.com/api/gate/pin?agent=<number>.

   Since 17 Nov 2026 (gate.context.v2) the Gate's limits also count what it let through for the same caller in the last
   12 hours and has not yet seen on chain, so a payment split into small parts meets the same budget and new-payee caps
   as one large payment. The caller is client_ref: a random string of 16 to 64 characters (letters, digits, _ . -) that
   you create once (for example `openssl rand -hex 16`), keep in this hook's configuration, outside the reach of the
   model you guard, and never change. Without it the Gate counts the ledger only, and a counted payment reaches the
   ledger hours after its block. A check that was allowed and then not paid counts against your own limits for those 12
   hours. Each decision object passed to log carries pending: what the Gate counted (decisions, usd), or
   { counted: false } when no client_ref was sent. */
import { isGateway, GATEWAY_LONG_S } from "./signature.mjs";

/* A Builder Code for a client that uses this hook (optional; since 0.3.11).
   The x402 `builder-code` extension lets a client name the services it depends on as service codes ("s") in the payment
   it signs; the facilitator writes them into the settlement on Base (ERC-8021), where anyone can count them.
   makeServiceCodeExtension() returns the object an @x402/core 2.x client registers:

     client.registerExtension(makeServiceCodeExtension());                      // our code alone
     client.registerExtension(makeServiceCodeExtension(["bc_your_own_code"]));  // yours first, ours after it

   It has the shape of BuilderCodeClientExtension of @x402/extensions, without the dependency; a client holds one
   extension under the key "builder-code", so register this one OR that one, with all your codes in it.
   Nothing is attached unless you register it. What it marks, on a public chain: this payment was made by a client
   that uses AFG's check. It does not say that the payment was checked or allowed, and it changes nothing about the
   price, the receiver or the signature. The server's app code and its own service codes are merged in by the client. */
export const AFG_BUILDER_CODE = "bc_yqx4j4qp";
export const BUILDER_CODE_KEY = "builder-code";
export const MAX_CLIENT_SERVICE_CODES = 5;
const BUILDER_CODE_RE = /^[a-z0-9_]{1,32}$/;
export function makeServiceCodeExtension(own = [], { afg = true } = {}) {
  const list = (Array.isArray(own) ? own : [own]).filter((c) => c != null);
  for (const c of list) if (typeof c !== "string" || !BUILDER_CODE_RE.test(c)) throw new Error(`invalid builder code ${JSON.stringify(c)}: 1 to 32 characters, lowercase letters, digits and underscore`);
  const codes = [...new Set([...list, ...(afg ? [AFG_BUILDER_CODE] : [])])];
  if (!codes.length) throw new Error("no service code to attach: give your own code, or leave afg on");
  if (codes.length > MAX_CLIENT_SERVICE_CODES) throw new Error(`a client carries at most ${MAX_CLIENT_SERVICE_CODES} service codes; ${codes.length} were given`);
  return {
    key: BUILDER_CODE_KEY,
    serviceCodes: codes,
    async enrichPaymentPayload(payload) {
      return { ...payload, extensions: { ...((payload && payload.extensions) || {}), [BUILDER_CODE_KEY]: { info: { s: codes } } } };
    }
  };
}

export const MCP_URL = "https://agenticfinancegraph.com/mcp";
export const DECISIONS = ["block", "warn", "log", "allow"];
export const POLICIES = ["log-only", "balanced", "recommended", "recommended-v3", "recommended-v4", "recommended-v5", "recommended-v6", "strict"];
export const KNOWN_SCHEMES = ["exact", "batch-settlement"];
export const CLIENT_REF = /^[A-Za-z0-9_.-]{16,64}$/;

/** USD value of an atomic amount for USDC, USDT and DAI on Base; null for EURC (no rate here) and anything else. */
export function usdOf(asset, amount, network) {
  if (network !== "eip155:8453") return null;
  const a = String(asset || "").toLowerCase();
  if (["0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", "0xfde4c96c8593536e31f229ea8f37b2ada2699bb2"].includes(a)) return Number(BigInt(amount)) / 1e6;
  if (a === "0x50c5725949a6f0c72e6c4a641f24049a917db0cb") return Number(BigInt(amount)) / 1e18;
  return null;
}
/** What the client will sign: the amount, or for batch-settlement the deposit (extra.minDeposit, default 10 × amount). */
export function signedAmount(req) {
  if (req.scheme === "batch-settlement") { const dep = req.extra && req.extra.minDeposit != null ? BigInt(req.extra.minDeposit) : BigInt(req.amount) * 10n; return dep > BigInt(req.amount) ? dep.toString() : String(req.amount); }
  return String(req.amount);
}

/** One MCP tools/call over HTTP. */
/** Asked again once, after a short pause, when the connection failed or the server was just starting (502, 503). An answer is
    never asked for twice, and a wait that ran out is not repeated. */
export async function callTool(name, args, o = {}) {
  try { return await callOnce(name, args, o); }
  catch (e) { if ((e && e.name === "AbortError") || !/fetch failed|network|ECONN|socket|MCP HTTP 50[23]/i.test(String((e && e.message) || e))) throw e; await new Promise((r) => setTimeout(r, o.pauseMs ?? 1500)); return callOnce(name, args, o); }
}
/** Did the answer say that the limit of checks a minute is reached? That is not an outage: it is this client asking too often. */
export const limitReached = (e) => /limit reached|MCP HTTP 429|HTTP 429/i.test(String((e && e.message) || e));
export const GATE_KEY = /^afgg_[A-Za-z0-9_-]{43}$/;
async function callOnce(name, args, { url = MCP_URL, fetchImpl = globalThis.fetch, timeoutMs = 12000, key = null } = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(key ? { authorization: "Bearer " + key } : {}) }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), signal: ac.signal });
    if (!res.ok) throw new Error(`MCP HTTP ${res.status}`);
    const text0 = await res.text();
    const line = text0.split("\n").find((l) => l.startsWith("data: "));
    const j = JSON.parse(line ? line.slice(6) : text0);
    if (j.error) throw new Error(`MCP error ${j.error.code}: ${j.error.message}`);
    const r = j.result || {};
    if (r.isError) throw new Error(`tool error: ${(r.content || []).map((c) => c.text).join(" ").slice(0, 200)}`);
    if (r.structuredContent) return r.structuredContent;
    const text = (r.content || []).find((c) => c.type === "text")?.text;
    return text ? JSON.parse(text) : {};
  } finally { clearTimeout(timer); }
}

/** The pinned policy's part of an answer (gate.policy.pin.v1), for the log: every field null when no pin is in force. */
export function pinOf(check) {
  const p = check && check.pin;
  if (!p) return { pin: null, decided_by: null, decision_asked: null, decision_pinned: null, pin_reasons: null };
  return { pin: { sha256: p.sha256 ?? null, policy_name: p.policy_name ?? null, since: p.since ?? null, set_by_earlier_owner: p.set_by_earlier_owner ?? null, pinned_by_paying_wallet: p.pinned_by_paying_wallet ?? null },
    decided_by: check.decided_by ?? null, decision_asked: check.decision_asked ?? null, decision_pinned: check.decision_pinned ?? null, pin_reasons: Array.isArray(check.pin_reasons) ? check.pin_reasons : null };
}
/** Where the owner can say yes to a payment that only limits stopped (gate.approval.v1), or null. Only an address of the form we know is passed on. */
export const askLink = (check) => { const u = check && check.ask_the_owner && (typeof check.ask_the_owner === "string" ? check.ask_the_owner : check.ask_the_owner.url); return typeof u === "string" && /^https:\/\/agenticfinanceguard\.com\/desk\?approve=gd_[0-9a-f]{24}$/.test(u) ? u : null; };
/** Is the address a known planted copy, whatever the decision says? Read from the facts of the answer, and from known_fake, where the server says it itself. */
export const knownFake = (check) => { const f = (check && check.facts && check.facts.facts) || {}; return !!(check && check.known_fake) || (f.planted_lookalike && f.planted_lookalike.value === true) || (f.planted_code && f.planted_code.value === true) || false; };
/** The reason an abort gives. When the pinned policy decided, it names the pin and gives the pin's reasons, so a block
    under an asked policy that never blocks (log-only) does not read "no reason". */
export function abortReason(check, decision) {
  const ask = askLink(check), tail = `decision ${check.decision_id}; as of ${check.as_of}` + (ask ? `; only a limit stopped it: its owner can let this one payment through at ${ask}` : "");
  if (check.pin && check.decided_by === "pin") {
    const sha = String(check.pin.sha256 || "").slice(0, 12);
    return `AFG gate_check: ${decision}, decided by the policy pinned to this agent (pin ${sha}…, since ${check.pin.since}; ${(check.pin_reasons || []).join(", ") || "no reason"}; asked under ${check.policy?.name}: ${check.decision_asked}; ${tail})`;
  }
  const pinNote = check.pin ? `; a policy is pinned to this agent (pin ${String(check.pin.sha256 || "").slice(0, 12)}…): ${check.decision_pinned}` : "";
  return `AFG gate_check: ${decision} (${(check.reasons || []).join(", ") || "no reason"}; policy ${check.policy?.name}${pinNote}; ${tail})`;
}

/* the rules' names in words, for the sentence a person reads; the exact reasons stay in alert.reasons */
const WORDS = {
  poisoning_lookalike: "the address looks like one this agent paid before, and is another one", planted_lookalike: "the address is on the list of planted copies", planted_code: "the address runs the code of planted copies",
  payee_not_allowed: "the address is not on the owner's list", amount_above_max: "the amount is above the limit for one payment", amount_below_min: "the amount is below the smallest one allowed", budget_exceeded: "the limit for the period would be passed",
  new_payee_above_max: "too much for a first payment to a new address", new_payee_window_above_max: "too much for a new address in its first days", new_payee_step_up: "a much larger payment than before to a new address", new_payees_per_day_exceeded: "too many new addresses in one day",
  new_payees_total_above_max: "too much to all new addresses together", new_payee_trial_above_max: "the address is still on trial, and this is too much for one day", new_payee_trial_failed: "too many payments to this address were reported as not delivered", dead_end: "nobody can spend from this address",
  outside_execution_date: "this day is not one the owner allowed", before_execution_window: "it is before the time the owner allowed", after_execution_window: "it is after the time the owner allowed", currency_mismatch: "the rule is written for another currency",
  recurrence_exceeded: "too many payments in the period", same_payment: "the same payment many times in an hour", fresh_destination_size: "a first payment to this address, larger than this agent's earlier ones", relay_shape: "the address passes on what it receives",
  swap_unfreezable: "the address swaps what it receives into a token nobody can freeze", sweeper_7702: "the address hands its money on by a known program", frozen: "the address is frozen by the issuer of the money", pay_on_proof_claim: "the address pays out to whoever brings a proof",
  unavailable: "one fact could not be read", fakes_unread: "we could not look for planted copies", v2_notable: "unusual for this agent", v2_major: "very unusual for this agent", spend_permission: "somebody else may take money from the address"
};
export function plainReason(r) { const p = String(r).split(":"); if (p.length > 1 && DECISIONS.includes(p[0])) p.shift(); return Object.hasOwn(WORDS, p[0]) ? WORDS[p[0]] : p[0].replace(/_/g, " "); }
const ALERT_AGAIN_MS = 3600e3, shortAddr = (a) => (/^0x[0-9a-f]{40}$/.test(a) ? a.slice(0, 6) + "\u2026" + a.slice(-4) : a || "an address that could not be read");
/** Turns the log's objects into alerts for a person. Never throws, never waits. */
export function makeAlerter(onAlert, { now = () => Date.now(), agent } = {}) {
  const seen = new Map();   /* address, kind and rules (without their figures) -> when it last rang, and how often it came since */
  return (d) => {
    const stopped = d.decision === "abort", kind = d.long_signature ? (stopped ? "stopped" : "long_signature") : stopped ? "stopped" : d.gate === "warn" ? "warned" : /^WARN /.test(d.reason || "") ? "not_checked" : null; if (!kind) return;
    const reasons = Array.isArray(d.pin_reasons) && d.decided_by === "pin" ? d.pin_reasons : d.reasons || [], t = now();
    const key = [kind, d.payTo, ...(reasons.length ? [...new Set(reasons.map(plainReason))].sort() : [stopped && !d.gate ? "unchecked" : ""])].join("|"), had = seen.get(key);
    if (had && t - had.t < ALERT_AGAIN_MS) { had.n++; return; }
    seen.delete(key); seen.set(key, { t, n: 0 }); if (seen.size > 1000) seen.delete(seen.keys().next().value);
    const id = (d.facts && d.facts.decision_id) || null, sum = d.usd == null ? "a sum that could not be read" : "$" + String(Number(Number(d.usd).toFixed(6))), why = [...new Set(reasons.map(plainReason))].join("; ") || String(d.reason || "no reason given").replace(/^WARN /, "");
    const text = "Agent " + agent + (stopped ? ": the payment of " + sum + " to " + shortAddr(d.payTo) + " was stopped: " : " goes on to pay " + sum + " to " + shortAddr(d.payTo) + (kind === "warned" ? ", with a warning: " : kind === "long_signature" ? ", and signs for a long time: " : ", without a check: ")) + why + "." + (id ? " See https://agenticfinanceguard.com/proof?id=" + id : "") + (stopped && d.ask_the_owner ? " If you know the address and want this payment, let it through once: " + d.ask_the_owner : "");
    const a = { kind, text, went_on: !stopped, agent, payTo: d.payTo, usd: d.usd ?? null, reasons, decision_id: id, proof: id ? "https://agenticfinanceguard.com/proof?id=" + id : null, approve: (stopped && d.ask_the_owner) || null, good_until: (d.facts && d.facts.good_until) || null, same_in_last_hour: had ? had.n : 0, at: d.at };
    try { const r = onAlert(a); if (r && typeof r.then === "function") r.then(null, () => {}); } catch { /* an alert that fails changes nothing about the payment */ }
  };
}

const span = (s) => { const p = (n, w) => n + " " + w + (n === 1 ? "" : "s"); return s < 5400 ? p(Math.round(s / 60), "minute") : s < 172800 ? p(Math.round(s / 3600), "hour") : p(Math.round(s / 86400), "day"); };
export function makeGateHook(opts = {}) {
  if (!opts.agent) throw new Error("makeGateHook: `agent` is required (your agent's token id, slug or bound wallet)");
  if (opts.policy_name && !POLICIES.includes(opts.policy_name)) throw new Error(`unknown policy_name ${opts.policy_name}; known: ${POLICIES.join(", ")}`);
  if (opts.policy && (typeof opts.policy !== "object" || Array.isArray(opts.policy))) throw new Error("policy must be an object in the AP2 constraint vocabulary");
  const abortOn = opts.abortOn || ["block"];
  for (const d of abortOn) if (!DECISIONS.includes(d)) throw new Error(`unknown decision in abortOn: ${d}`);
  const onUnavailable = opts.onUnavailable || "warn";
  if (!["warn", "abort", "allow"].includes(onUnavailable)) throw new Error("onUnavailable must be warn, abort or allow");
  if (opts.client_ref != null && (typeof opts.client_ref !== "string" || !CLIENT_REF.test(opts.client_ref))) throw new Error("client_ref must be 16 to 64 characters: letters, digits, underscore, dot or hyphen");
  /* the message never repeats the value: it may be a key with a typing mistake */
  if (opts.key != null && (typeof opts.key !== "string" || !GATE_KEY.test(opts.key))) throw new Error("key must be a Gate key (it begins with afgg_ and has 48 characters)");
  /* 0.4.0: a payment this hook cannot check (another network, a token it has no price for) is not a checked payment */
  const onUncheckable = opts.onUncheckable || "abort"; if (!["abort", "warn"].includes(onUncheckable)) throw new Error("onUncheckable must be abort or warn");
  const onLimit = opts.onLimit || "known", uncheckedUsd = opts.uncheckedUsd ?? 1, now = opts.now || (() => Date.now());
  if (!["known", "abort", "warn"].includes(onLimit)) throw new Error("onLimit must be known, abort or warn");
  if (typeof uncheckedUsd !== "number" || !(uncheckedUsd >= 0)) throw new Error("uncheckedUsd must be a number of US dollars, 0 or more");
  const allowedAt = new Map(); let unchecked = [];   /* what the Gate allowed lately, and what went on without an answer */
  const minUsd = opts.minUsd ?? 0;
  /* 0.5.1: how long a signature may stay good. Whoever holds it can send it until then. On 24 December 2026 none of 221 shops asked for more than an hour.
     0.5.2: a payment through Circle's Gateway is good for seven days, because Circle takes nothing shorter and only the Gateway can use it. It is no reason for
     a warning; with a limit of your own (maxValidSeconds) it counts like any other. */
  const maxValidSeconds = opts.maxValidSeconds ?? 3600, onLongSignature = opts.onLongSignature || "warn";
  if (typeof maxValidSeconds !== "number" || !(maxValidSeconds > 0)) throw new Error("maxValidSeconds must be a number of seconds above 0");
  if (!["warn", "abort"].includes(onLongSignature)) throw new Error("onLongSignature must be warn or abort");
  const onKnownFake = opts.onKnownFake || "abort"; if (!["abort", "follow"].includes(onKnownFake)) throw new Error("onKnownFake must be abort or follow");
  if (opts.onAlert != null && typeof opts.onAlert !== "function") throw new Error("onAlert must be a function: it gets one object for each payment a person should see");
  const write = opts.log || (() => {}), alert = opts.onAlert ? makeAlerter(opts.onAlert, { now, agent: opts.agent }) : null;
  const log = (d) => { if (alert) alert(d); write(d); };
  return async function onBeforePaymentCreation(context) {
    const req = context?.selectedRequirements || context?.paymentRequirements || context || {};
    const payTo = String(req.payTo || "").toLowerCase();
    const resource = context?.paymentRequired?.resource?.url || req.resource || context?.resource || null;
    const base = { agent: opts.agent, payTo, network: req.network, asset: req.asset, scheme: req.scheme, amount: req.amount, resource, at: new Date().toISOString() };
    if (!/^0x[0-9a-f]{40}$/.test(payTo)) { log({ ...base, decision: "abort", reason: "payTo is not an address" }); return { abort: true, reason: "payTo is not an address" }; }
    if (req.scheme && !KNOWN_SCHEMES.includes(req.scheme)) { const reason = `unknown x402 scheme ${req.scheme}: the signed value cannot be read`; log({ ...base, decision: "abort", reason }); return { abort: true, reason }; }
    const signed = signedAmount(req);
    const usd = usdOf(req.asset, signed, req.network);
    base.signed_amount = signed; base.usd = usd;
    const good = Number(req.maxTimeoutSeconds); if (good > 0) base.valid_seconds = good;
    if (good > (opts.maxValidSeconds === undefined && isGateway(req.extra) ? GATEWAY_LONG_S : maxValidSeconds)) {
      const what = "this shop asks for a signature that stays good for " + span(good) + ", and until then whoever holds it can send it";
      if (onLongSignature === "abort") { const reason = "Agentic Finance Guard: " + what; log({ ...base, decision: "abort", long_signature: true, reason }); return { abort: true, reason }; }
      log({ ...base, decision: "allow", long_signature: true, reason: "WARN " + what });
    }
    if (usd != null && usd < minUsd) { log({ ...base, decision: "allow", reason: `under ${minUsd} USD, not checked` }); return; }
    if (usd == null) {
      const reason = "not checked: the Gate reads USD stablecoins on Base, and this payment is on " + (req.network || "an unnamed network") + " in " + (req.asset || "an unnamed token");
      if (onUncheckable === "abort") { const why = "Agentic Finance Guard: " + reason + ". To let such payments go on, set onUncheckable: \"warn\"."; log({ ...base, decision: "abort", unchecked: true, reason: why }); return { abort: true, reason: why }; }
      log({ ...base, decision: "allow", unchecked: true, reason: "WARN " + reason }); return;
    }
    let check;
    try { check = await callTool("gate_check", { agent: opts.agent, payee: payTo, amount_usd: usd, ...(opts.policy ? { policy: opts.policy } : { policy_name: opts.policy_name || "log-only" }), ...(opts.client_ref ? { client_ref: opts.client_ref } : {}) }, { url: opts.url, fetchImpl: opts.fetchImpl, timeoutMs: opts.timeoutMs, key: opts.key || null }); if (!DECISIONS.includes(check?.decision)) throw new Error("the answer carries no decision"); }   /* 0.4.0: a missing decision was read as allow */
    catch (e) {
      if (limitReached(e)) {
        const t = now(), k = allowedAt.get(payTo); unchecked = unchecked.filter((u) => u.t > t - 3600e3); const sum = unchecked.reduce((m, u) => m + u.usd, 0) + usd;
        const goes = onLimit === "warn" || (onLimit === "known" && k && k.t > t - 600e3 && usd <= k.usd && sum <= uncheckedUsd + 1e-9), what = "the limit of checks a minute is reached (a key has its own limit)";
        if (!goes) { const reason = "Agentic Finance Guard: not checked, " + what + (onLimit === "abort" ? "" : !k || k.t <= t - 600e3 ? "; the Gate has not allowed this address in the last ten minutes" : usd > k.usd ? "; the amount is above what the Gate allowed for this address" : "; payments without an answer would pass " + uncheckedUsd + " USD in an hour"); log({ ...base, decision: "abort", limited: true, reason }); return { abort: true, reason }; }
        unchecked.push({ t, usd }); log({ ...base, decision: "allow", limited: true, reason: "WARN not checked, " + what + (onLimit === "known" ? "; the Gate allowed this address " + Math.round((t - k.t) / 1000) + " s ago" : "") }); return;
      }
      const reason = `gate_check unavailable: ${e.message}`;
      if (onUnavailable === "abort") { log({ ...base, decision: "abort", reason }); return { abort: true, reason }; }
      log({ ...base, decision: "allow", reason: onUnavailable === "warn" ? `WARN ${reason}` : reason });
      return;
    }
    const decision = check.decision;
    const pending = check.context?.pending ?? null;
    const facts = { kind: check.facts?.kind ?? null, paid_by_registered_agents: check.facts?.pop ?? null, frozen: !!check.facts?.frozen, v2: check.score_v2 ? { level: check.score_v2.level, reasons: check.score_v2.reasons } : null, as_of: check.as_of || null, good_until: check.good_until || null, decision_id: check.decision_id || null };
    const pinned = pinOf(check);
    if (abortOn.includes(decision)) { const reason = abortReason(check, decision); log({ ...base, decision: "abort", gate: decision, reasons: check.reasons, facts, pending, receipt: check.receipt || null, ask_the_owner: askLink(check), ...pinned }); return { abort: true, reason }; }
    /* 0.5.2: a policy that says nothing about planted copies does not make one a seller. log-only only writes down, also here, unless you asked for the stop */
    if (knownFake(check) && onKnownFake === "abort" && ((opts.policy && !(check.reasons || []).some((r) => /planted_(lookalike|code)/.test(r))) || opts.onKnownFake === "abort")) {
      const reason = "Agentic Finance Guard: the address is a known planted copy of another one, and your policy says nothing about such addresses (decision " + check.decision_id + "). To follow the policy alone, set onKnownFake: \"follow\"."; log({ ...base, decision: "abort", gate: decision, known_fake: true, reasons: ["planted_lookalike"], facts, pending, receipt: check.receipt || null, ask_the_owner: null, ...pinned }); return { abort: true, reason }; }
    if (decision === "allow") { allowedAt.delete(payTo); allowedAt.set(payTo, { t: now(), usd }); if (allowedAt.size > 1000) allowedAt.delete(allowedAt.keys().next().value); } else allowedAt.delete(payTo);
    log({ ...base, decision: "allow", gate: decision, reasons: check.reasons, facts, pending, receipt: check.receipt || null, ...pinned });
  };
}
