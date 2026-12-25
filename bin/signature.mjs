/* signature.js (24 Dec 2026): who can use this signature, for how much, and until when?

   An agent that pays over x402 signs a payment and hands the signature to the shop. From then on it lies in other people's hands. What
   they can do with it depends on what was signed, and that stands in the text of it:
     - exact, EIP-3009 (TransferWithAuthorization): whoever holds it can send it to the chain. The money goes to the named address only.
     - exact, Permit2 through x402's own contract: the same, the contract pays the named address only.
     - upto: only the named service can use it, for any sum up to the signed one.
     - ReceiveWithAuthorization: only the receiver can use it.
     - GatewayWalletBatched: only Circle's Gateway can use it, and it pays out of a balance the buyer keeps there. Circle takes nothing that ends
       within seven days (its list of supported payments, read 25 December 2026), so a long life says nothing about the shop.
     - Permit, PermitSingle and the like: not a payment. It opens the wallet for somebody else, who may then send the money anywhere.
   Rules from the x402 specification (specs/schemes/exact and upto, read 24 December 2026), EIP-3009, EIP-2612 and Permit2.

   It reads text and nothing else: no server is asked here, and it does not check whether the signature itself is genuine. */
export const EXACT_PERMIT2 = "0x402085c248eea27d92e8b30b2c58ed07f9e20001", UPTO_PERMIT2 = "0x4020a4f3b7b90cca423b9fabcc0ce57c6c240002", UPTO_3009 = "0x4020ddd34da855d0f7c1ab62f92c304015840006";
/* Circle's Gateway: one address on all main networks, one on all test networks */
export const GATEWAY = ["0x77777777dcc4d5a8b6e418fd04d8997ef11000ee", "0x0077777d7eba4688bdef3e311b846f25870a19b9"], GATEWAY_LONG_S = 8 * 86400;
/** Does this offer, or this signing domain, name Circle's Gateway with Circle's own contract? */
export const isGateway = (x) => !!x && x.name === "GatewayWalletBatched" && GATEWAY.includes(String(x.verifyingContract || "").toLowerCase());
const TOKENS = { "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": ["USDC", 6], "0x036cbd53842c5426634e7929541ec2318f3dcf7e": ["USDC (test money)", 6], "0x60a3e35cc302bfa44cb288bc5a4f316fdb1adb42": ["EURC", 6], "0xfde4c96c8593536e31f229ea8f37b2ada2699bb2": ["USDT", 6], "0x50c5725949a6f0c72e6c4a641f24049a917db0cb": ["DAI", 18] };
export const LONG_S = 3600, MAX_TEXT = 40000;
const ADDR = /^0x[0-9a-fA-F]{40}$/, low = (a) => (ADDR.test(String(a || "")) ? String(a).toLowerCase() : null), short = (a) => a.slice(0, 8) + "…" + a.slice(-4);
const big = (v) => { try { return v === null || v === undefined || v === "" || typeof v === "boolean" || typeof v === "object" ? null : BigInt(v); } catch { return null; } };
const secs = (v) => { const b = big(v); return b === null ? null : b > 253402300799n ? Infinity : Number(b); };
/** the sum as a person reads it: $0.01, 5 EURC, or the bare units when the token is not known */
export function sum(units, token) {
  const n = big(units); if (n === null) return "an amount that is not written in it"; if (n >= 2n ** 159n) return "everything the wallet holds of this token";
  const t = TOKENS[token]; if (!t) return String(n) + " units of the token " + (token ? short(token) : "named in it");
  const s = String(n).padStart(t[1] + 1, "0"), whole = s.slice(0, -t[1]).replace(/\B(?=(\d{3})+$)/g, ","), rest = s.slice(-t[1]).replace(/0+$/, ""), num = whole + (rest ? "." + rest.padEnd(2, "0") : "");
  return /^USDC$/.test(t[0]) ? "$" + num : num + " " + t[0];
}
export const clock = (s, now) => { const d = new Date(s * 1000), day = new Date(now * 1000).toISOString().slice(0, 10) === d.toISOString().slice(0, 10); return (day ? "" : d.getUTCDate() + " " + ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][d.getUTCMonth()] + " " + d.getUTCFullYear() + ", ") + d.toISOString().slice(11, 16) + " UTC"; };
export const span = (s) => { const p = (n, w) => n + " " + w + (n === 1 ? "" : "s"); return s < 90 ? p(Math.round(s), "second") : s < 5400 ? p(Math.round(s / 60), "minute") : s < 172800 ? p(Math.round(s / 3600), "hour") : p(Math.round(s / 86400), "day"); };

/** the text a person pasted -> an object, or null. Base64 as in the header, or JSON; the name of the header may stand before it. */
export function parse(text) {
  let t = String(text || "").trim(); if (!t || t.length > MAX_TEXT) return null; t = t.replace(/^(x-payment|payment-signature|payment-required)\s*:\s*/i, "").replace(/^["'`]+|["'`]+$/g, "").trim();
  const json = (s) => { try { const o = JSON.parse(s); return o && typeof o === "object" ? o : null; } catch { return null; } }; if (/^[{[]/.test(t)) return json(t);
  if (!/^[A-Za-z0-9+/_=\s-]+$/.test(t)) return null; try { const b = atob(t.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/")); return json(new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0)))); } catch { return null; }
}
const shape = (kind, o) => ({ kind, from: null, to: null, by: null, units: null, token: null, after: null, before: null, nonce: null, network: null, ...o });
/** what was signed, in one form, whatever it came as */
export function normal(o) {
  if (!o) return null;
  if (Array.isArray(o.accepts) && !o.payload) return shape("price_tag", { list: o.accepts });
  const acc = o.accepted || o.paymentRequirements || {}, net = String(acc.network || o.network || (o.domain && o.domain.chainId ? "eip155:" + Number(o.domain.chainId) : "")), p = o.payload || o, scheme = String(acc.scheme || o.scheme || "");
  const network = { base: "eip155:8453", "base-sepolia": "eip155:84532" }[net] || net || null, dom = low(o.domain && o.domain.verifyingContract), token = low(acc.asset) || dom || (network === "eip155:8453" && !o.primaryType ? "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" : null);
  if (p.permit2Authorization) { const a = p.permit2Authorization, w = a.witness || {}, per = a.permitted || {}; const by = low(a.spender); return shape(by === EXACT_PERMIT2 ? "anyone" : by === UPTO_PERMIT2 ? "service" : "spender", { from: low(a.from), to: low(w.to), by: by === UPTO_PERMIT2 ? low(w.facilitator) : by, units: per.amount, token: low(per.token), after: secs(w.validAfter), before: secs(a.deadline), nonce: String(a.nonce ?? ""), network, permit2: true, upto: by === UPTO_PERMIT2 }); }
  if (p.authorization && acc.extra && acc.extra.name === "GatewayWalletBatched") { const a = p.authorization, ours = isGateway(acc.extra); return shape(ours ? "gateway" : "spender", { from: low(a.from), to: low(a.to), by: ours ? null : low(acc.extra.verifyingContract), units: a.value, token, after: secs(a.validAfter), before: secs(a.validBefore), nonce: a.nonce, network, permit2: true }); }
  if (p.authorization) { const a = p.authorization, to = low(a.to), upto = scheme === "upto" || to === UPTO_3009; return shape(upto ? "service" : "anyone", { from: low(a.from), to: upto ? low(acc.payTo) : to, by: upto ? low((acc.extra || {}).facilitatorAddress) : null, units: a.value, token, after: secs(a.validAfter), before: secs(a.validBefore), nonce: a.nonce, network, upto }); }
  const m = o.message, type = String(o.primaryType || "");
  if (m && type === "TransferWithAuthorization" && o.domain && o.domain.name === "GatewayWalletBatched") { const salt = /^0x0{24}([0-9a-fA-F]{40})$/.exec(String(o.domain.salt || "")), ours = isGateway(o.domain); return shape(ours ? "gateway" : "spender", { from: low(m.from), to: low(m.to), by: ours ? null : dom, units: m.value, token: salt ? "0x" + salt[1].toLowerCase() : network === "eip155:8453" ? "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" : network === "eip155:84532" ? "0x036cbd53842c5426634e7929541ec2318f3dcf7e" : null, after: secs(m.validAfter), before: secs(m.validBefore), nonce: m.nonce, network, permit2: true }); }
  if (m && type === "TransferWithAuthorization") return shape("anyone", { from: low(m.from), to: low(m.to), units: m.value, token, after: secs(m.validAfter), before: secs(m.validBefore), nonce: m.nonce, network });
  if (m && type === "ReceiveWithAuthorization") return shape("receiver", { from: low(m.from), to: low(m.to), units: m.value, token, after: secs(m.validAfter), before: secs(m.validBefore), nonce: m.nonce, network });
  if (m && type === "Permit") return shape("door", { from: low(m.owner || m.holder), by: low(m.spender), units: m.value ?? (m.allowed ? 2n ** 256n - 1n : 0n), token, before: secs(m.deadline ?? m.expiry), network });
  if (m && /^PermitSingle$/.test(type) && m.details) return shape("door", { by: low(m.spender), units: m.details.amount, token: low(m.details.token), before: secs(m.sigDeadline), ends: secs(m.details.expiration), network });
  if (m && /^Permit(Batch|Transfer|Witness|Batch\w*)\w*$/.test(type)) return shape("door", { by: low(m.spender), units: (m.permitted && !Array.isArray(m.permitted) && m.permitted.amount) || null, token: low(m.permitted && m.permitted.token), before: secs(m.sigDeadline ?? m.deadline), several: Array.isArray(m.details) || Array.isArray(m.permitted), network });
  if (p.transaction && /^solana/.test(network || "")) return shape("solana", { network });
  return null;
}
/** text -> { ok, tone: "no" | "mid" | "ok", head, lines: [{ tone, text }], ask }; ask: what can be asked about it on the chain. now: unix seconds */
export function readSignature(text, { now = Math.floor(Date.now() / 1000) } = {}) {
  const o = parse(text), s = normal(o); if (!String(text || "").trim()) return { ok: false, why: "Paste a signed payment first." };
  if (!s) return { ok: false, why: o ? "This is no signed payment we know. We read x402 payments (exact and upto) and the permits of EIP-2612 and Permit2." : "This could not be read. Paste the whole PAYMENT-SIGNATURE or X-PAYMENT header, or the JSON your wallet shows before it signs." };
  const lines = [], add = (tone, t) => lines.push({ tone, text: t }), done = (tone, head, more = {}) => ({ ok: true, kind: s.kind, tone, head, lines, ask: null, ...more });
  if (s.kind === "price_tag") { const a = s.list[0] || {}, t = Number(a.maxTimeoutSeconds); add("ok", "It is the shop's price: " + sum(a.amount ?? a.maxAmountRequired, low(a.asset)) + (low(a.payTo) ? " to " + short(low(a.payTo)) : "") + "."); const gate = isGateway(a.extra), much = t > (gate ? GATEWAY_LONG_S : LONG_S); if (t > 0) add(much ? "no" : "ok", "The shop asks for a signature that is good for " + span(t) + "." + (much ? " A purchase needs a minute or two." : gate ? " It is paid through Circle's Gateway, which takes nothing shorter than seven days." : "")); return done("ok", "Nothing is signed yet."); }
  if (s.kind === "solana") { add("mid", "On Solana the agent signs a whole transaction, and the service that pays the fee has to sign it as well. We do not read these yet."); return done("mid", "A payment on Solana."); }
  const what = sum(s.units, s.token), until = s.before === null ? null : s.before === Infinity ? "for ever" : "until " + clock(s.before, now), over = s.before !== null && s.before <= now, early = s.after !== null && s.after > now + 60, life = s.before === null ? null : s.before - Math.max(s.after || 0, s.after ? s.after : now);
  if (s.kind === "door") {
    const who = s.by ? short(s.by) : "the address named in it"; if (over) { add("ok", "It could be switched on until " + clock(s.before, now) + ". If nobody did that in time, it is worth nothing. If somebody did, the permission stands: look at the permissions of this wallet."); return done("mid", "Too late to switch it on. It was a permission, not a payment."); }
    add("no", "It lets " + who + " take " + (s.several ? "several tokens" : big(s.units) !== null && big(s.units) < 2n ** 159n ? "up to " + what : what) + " from the wallet" + (s.from ? " " + short(s.from) : "") + " and send it anywhere."); if (until) add("no", "Anybody who holds it can switch it on " + until + ".");
    add("no", s.ends ? "Once it is on, it stays on until " + (s.ends === Infinity ? "somebody takes it back" : clock(s.ends, now)) + "." : s.permit2 ? "" : "Once it is on, it has no end: it stays until it is used up or taken back."); add("mid", "Sign something like this only when you know exactly whose address that is, and why it needs it.");
    lines.splice(0, lines.length, ...lines.filter((l) => l.text)); return done("no", "This is not a payment. It opens the wallet.");
  }
  if (over) { add("ok", "It ended at " + clock(s.before, now) + ". If it was not used by then, no money moved and none can."); return done("ok", "Nobody any more.", { ask: asks(s) }); }
  const gateway = s.kind === "gateway", LONG = gateway ? GATEWAY_LONG_S : LONG_S;
  const holder = { gateway: "Only Circle's Gateway", anyone: "Anybody who holds it", receiver: "Only the receiver" + (s.to ? ", " + short(s.to) : ""), service: "Only one service" + (s.by ? ", " + short(s.by) : ""), spender: "Whoever may use the contract " + (s.by ? short(s.by) : "named in it") }[s.kind];
  if (early) add("mid", "Not before " + clock(s.after, now) + ".");
  add("ok", (s.to ? "The money can only go to " + short(s.to) : "The receiver is not written in it") + ": " + (s.upto ? "any sum up to " + what : what) + (s.from ? ", from " + short(s.from) : "") + ", once.");
  if (s.kind === "anyone") add("ok", "Whoever sends it cannot change the amount or the receiver. But they choose the moment, also when the shop gave you nothing.");
  if (gateway) add("ok", "It is paid out of the balance this wallet keeps in Circle's Gateway, not out of the wallet itself.");
  if (s.kind === "service") add("mid", "The service decides how much of it is taken, up to the signed sum.");
  if (s.kind === "spender") add("no", "We do not know this contract. Whether it sends the money on to the right address is up to its code.");
  if (s.before === Infinity || life > LONG) add("no", s.before === Infinity ? "It never ends. A purchase needs a minute or two." : "It is good for " + span(life) + ". A purchase needs a minute or two: a shop that asks for more can cash it long after you have forgotten it."); else if (life !== null) add("ok", "It is good for " + span(life) + " in all." + (gateway ? " Circle takes nothing shorter than seven days." : ""));
  add("mid", "Deleting it does not take it back. " + (gateway ? "It ends by itself." : (s.permit2 ? "The wallet can make its number invalid on the chain" : "The wallet can cancel it on the chain (cancelAuthorization)") + ", or it ends by itself."));
  const long = s.before === Infinity || life > LONG; return done(long || s.kind === "spender" ? "no" : "mid", holder + (until ? ", " + until : "") + ".", { ask: asks(s) });
}
/* only an EIP-3009 payment in USDC on Base can be asked about: the address of the wallet and the payment's number, never the signature */
const asks = (s) => (!s.permit2 && s.network === "eip155:8453" && s.token === "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" && s.from && /^0x[0-9a-fA-F]{64}$/.test(String(s.nonce)) ? { from: s.from, nonce: String(s.nonce).toLowerCase() } : null);

export const HELP = `signature <file, or - to paste it>
Who can use this signed payment, for how much, and until when? Reads a PAYMENT-SIGNATURE or X-PAYMENT header, or the JSON a wallet shows before it signs.
Everything happens on this computer. Do not write the signature into the command line: it would stay in your shell's history.`;
export async function run(argv, print = console.log, read = null) {
  const a = argv[0]; if (!a || a === "--help" || a === "-h") { print(HELP); return a ? 0 : 2; } if (argv.length > 1 || (a !== "-" && (a.length > 300 || /^[{"]|^eyJ/.test(a)))) { print("Give a file, or - and paste it.\n" + HELP); return 2; }
  let text; try { text = read ? read(a) : (await import("node:fs")).readFileSync(a === "-" ? 0 : a, "utf8"); } catch { print("This file could not be read: " + a); return 2; }
  const r = readSignature(text); if (!r.ok) { print(r.why); return 2; } print(r.head); for (const l of r.lines) print("  " + (l.tone === "no" ? "LOOK  " : "      ") + l.text); return r.tone === "no" ? 1 : 0;
}
