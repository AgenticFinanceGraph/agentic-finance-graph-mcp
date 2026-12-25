/* offer.mjs: reads what an x402 shop asks for (its 402 answer) and names what can be seen without paying.
     npx agentic-finance-graph offer https://shop.example/api/thing [--method POST --body '{"a":1}'] [--json]

   One request, the same as any buyer sends before it pays; nothing is signed. For a seller: mistakes that lose money or keep honest buyers out.
   For a buyer's agent: things to know before it signs. On 25 December 2026 we read the offers of 2,057 shops: 23 had something in them that
   can lose money (21 also took test money, 2 were paid at an address nobody holds), 13 something that can keep honest buyers out.

   The names and addresses of USDC were read from the token contracts themselves on 25 December 2026 (name, version, and the signing domain computed
   from them equal to the contract's own). A clean list is no promise: it covers only what is written here. */
import { keccak256 } from "./evmsign.mjs";
const usdc = (address, name = "USD Coin") => ({ address, name, version: "2" });
export const USDC = { 1: usdc("0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"), 10: usdc("0x0b2c639c533813f4aa9d7837caf62653d097ff85"), 137: usdc("0x3c499c542cef5e3811e1192ce70d8cc03d5c3359"), 480: usdc("0x79a02482a880bce3f13e09da970dc34db4cd24d1", "USDC"), 8453: usdc("0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"), 42161: usdc("0xaf88d065e77c8cc2239327c5edb3a432268e5831"), 43114: usdc("0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e"),
  84532: usdc("0x036cbd53842c5426634e7929541ec2318f3dcf7e", "USDC"), 80002: usdc("0x41e94eb019c0762f9bfcf9fb1e58725bfb0e7582", "USDC"), 43113: usdc("0x5425890298aed601595a70ab815c96711a31bc65") };
const OLD_NAMES = { base: 8453, "base-sepolia": 84532, polygon: 137, "polygon-amoy": 80002, arbitrum: 42161, avalanche: 43114, "avalanche-fuji": 43113, optimism: 10, ethereum: 1 };
const TEST = new Set(["eip155:84532", "eip155:80002", "eip155:43113", "eip155:421614", "eip155:11155111", "eip155:11155420", "eip155:97", "eip155:5042002", "eip155:1952", "eip155:1301", "eip155:4801", "eip155:1328", "eip155:998", "base-sepolia", "polygon-amoy", "avalanche-fuji", "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1", "solana-devnet"]);
/* Circle's Gateway: a buyer pays out of a balance it keeps there, with a signature for the Gateway and not for the token. One contract address on all
   main networks, one on all test networks; no signature that ends within seven days is taken (Circle's contract page and its list of supported
   payments, read on 25 December 2026). */
const GATEWAY = { main: "0x77777777dcc4d5a8b6e418fd04d8997ef11000ee", test: "0x0077777d7eba4688bdef3e311b846f25870a19b9", least: 604800 };
const SOLANA = new Set(["5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp", "EtWTRABZaYq6iMfeYKouRu166VU2xqa1", "4uhcVJyU9pJkvQyS88uRDiswHXSCkY3z"]);
export const chainOf = (n) => (/^eip155:\d+$/.test(n || "") ? Number(n.split(":")[1]) : Object.hasOwn(OLD_NAMES, n) ? OLD_NAMES[n] : undefined);
const lower = (x) => String(x || "").toLowerCase(), EVM = /^0x[0-9a-f]{40}$/;
/* zero, the chain's own functions (0x01 to 0x11, 0x100) and the burn address 0x…dead: nobody holds a key for them */
export const nobodys = (a) => /^0x0{36}[0-9a-f]{4}$/.test(lower(a)) && (BigInt(a) <= 0x11n || BigInt(a) === 0x100n || BigInt(a) === 0xdeadn);
/* the capital letters of an address are a checksum (EIP-55); one that is all small or all capital carries none */
const badSum = (a) => { const h = String(a).slice(2); if (!/^[0-9a-fA-F]{40}$/.test(h) || h === h.toLowerCase() || h === h.toUpperCase()) return false; const k = Buffer.from(keccak256(Buffer.from(h.toLowerCase()))).toString("hex"); return [...h].some((c, i) => /[a-fA-F]/.test(c) && (parseInt(k[i], 16) >= 8) !== (c === c.toUpperCase())); };
/* whose site is it: the last two parts of the name, three where many people share the ending */
const SHARED = new Set(["co", "com", "org", "net", "gov", "ac", "edu", "or", "ne", "go"]), HOSTS = new Set(["workers.dev", "pages.dev", "vercel.app", "netlify.app", "onrender.com", "fly.dev", "herokuapp.com", "railway.app", "supabase.co", "github.io", "replit.app", "val.run", "deno.dev", "web.app", "run.app", "duckdns.org", "sslip.io", "zo.space", "trycloudflare.com", "ngrok.app", "ngrok-free.app"]);
const site = (h) => { const p = String(h).toLowerCase().split("."), two = p.slice(-2).join("."); return HOSTS.has(two) || (p.length > 2 && p.at(-1).length === 2 && SHARED.has(p.at(-2))) ? p.slice(-3).join(".") : two; };
const span = (s) => (s >= 172800 ? Math.round(s / 86400) + " days" : s >= 7200 ? Math.round(s / 3600) + " hours" : s >= 120 ? Math.round(s / 60) + " minutes" : s + " seconds");

/** The offer of a 402 answer: the PAYMENT-REQUIRED header (version 2) or the body (version 1). null when there is none we can read. */
export function offerOf(headers, body) {
  const h = headers && headers.get ? headers.get("payment-required") : null; let j = null;
  if (h) { try { j = JSON.parse(Buffer.from(h, "base64").toString("utf8")); } catch { /* the body may hold it */ } }
  if (!j || !Array.isArray(j.accepts)) { try { j = JSON.parse(body); } catch { j = null; } }
  return j && Array.isArray(j.accepts) ? j : null;
}
/** What can be seen in the offer. loses: the seller can lose money by it. stops: it can keep an honest buyer out. know: good to know before signing. */
export function offerNotes(offer, url) {
  const out = [], add = (kind, what, where) => { if (!out.some((x) => x.what === what)) out.push({ kind, what, ...(where ? { where } : {}) }); }, all = (offer.accepts || []).filter((x) => x && typeof x === "object"), v = Number(offer.x402Version) || 1;
  const test = all.filter((x) => TEST.has(x.network)), real = all.filter((x) => !TEST.has(x.network));
  if (test.length && real.length) add("loses", "It also takes test money (" + [...new Set(test.map((x) => x.network))].join(", ") + "), which costs nothing. If the same page is handed over for it, it is given away.");
  else if (test.length) add("know", "It takes test money only (" + [...new Set(test.map((x) => x.network))].join(", ") + ").");
  for (const x of all) {
    const at = String(x.network || "no network"), chain = chainOf(x.network), amount = x.amount ?? x.maxAmountRequired, pay = lower(x.payTo), asset = lower(x.asset), known = chain && USDC[chain], life = Number(x.maxTimeoutSeconds), extra = x.extra && typeof x.extra === "object" ? x.extra : {}, gate = extra.name === "GatewayWalletBatched";
    if (chain !== undefined && !EVM.test(pay)) add("stops", "The address to pay is not an address: " + JSON.stringify(String(x.payTo ?? "").slice(0, 60)) + ".", at);
    else if (chain !== undefined && nobodys(pay)) add("loses", "It is paid at " + pay + ". Nobody holds a key for that address: the money is gone.", at);
    else if (chain !== undefined && pay === asset) add("loses", "It is paid at the address of the token itself. What arrives there cannot be sent on.", at);
    /* whole units are the rule on EVM networks and Solana; XRPL for one writes a price with a point */
    if (chain === undefined && !/^(eip155:|solana)/.test(at)) { /* another kind of network: its own rule */ }
    else if (amount === undefined || !/^\d+$/.test(String(amount))) add("stops", "The price " + JSON.stringify(amount ?? null) + " is not a whole number of the token's smallest unit, so a wallet cannot sign it.", at);
    else if (/^0+$/.test(String(amount))) add("know", "The price is zero. Some shops do that on purpose, for example to know who asks.", at);
    if (gate) {
      if (lower(extra.verifyingContract) !== (TEST.has(x.network) ? GATEWAY.test : GATEWAY.main)) add("stops", "It names Circle's Gateway, but the contract " + String(extra.verifyingContract ?? "(none)").slice(0, 60) + " is not Circle's.", at);
      if (Number.isFinite(life) && life < GATEWAY.least) add("stops", "It is paid through Circle's Gateway, which takes no signature that ends within seven days. This offer gives " + span(life) + ".", at);
      else add("know", "One way to pay goes through Circle's Gateway, out of a balance the buyer keeps there. Such a signature stays good for " + (Number.isFinite(life) ? span(life) : "at least 7 days") + ", because Circle takes nothing shorter than seven days.");
    } else if (Number.isFinite(life) && life > 3600) add("know", "A signed payment stays good for " + span(life) + ": it can be cashed at any moment until then, also long after the goods were due.", at);
    else if (Number.isFinite(life) && life < 10) add("stops", "A signed payment ends after " + span(life) + ", perhaps before it is settled.", at);
    if (!x.network) add("stops", "One way to pay names no network.");
    else if (v >= 2 && Object.hasOwn(OLD_NAMES, x.network)) add("stops", "Version 2 names a network like eip155:" + chain + "; this offer says " + JSON.stringify(x.network) + ", the old name.", at);
    else if (/^solana:/.test(at) && !SOLANA.has(at.slice(7))) add("stops", "No Solana network has the name " + JSON.stringify(at.slice(0, 60)) + ". One wrong letter is enough.", at);
    for (const [name, y] of [["address to pay", x.payTo], ["address of the token", x.asset]]) if (chain !== undefined && EVM.test(lower(y)) && badSum(y)) add("know", "The capital letters in the " + name + " " + y + " do not fit: they are a checksum. Some wallets refuse it, and it can be the sign of a typing mistake.", at);
    if (known && asset !== known.address) {
      if (EVM.test(asset) && (asset.slice(0, 10) === known.address.slice(0, 10) || (asset.slice(-6) === known.address.slice(-6) && asset.slice(0, 4) === known.address.slice(0, 4)))) add("stops", "The token " + asset + " looks like USDC and is another address. USDC there is " + known.address + ".", at);
      else if (/^(usd coin|usdc)$/i.test(String(extra.name || ""))) add("stops", "It calls the token " + extra.name + ", but " + (EVM.test(asset) ? asset : "the address given") + " is not USDC there. USDC is " + known.address + ".", at);
    }
    if (known && asset === known.address && (x.scheme || "exact") === "exact" && (extra.assetTransferMethod || "eip3009") === "eip3009" && !gate && extra.verifyingContract === undefined) {
      if (extra.name !== undefined && extra.name !== known.name) add("stops", "The token's contract calls itself " + JSON.stringify(known.name) + ", the offer says " + JSON.stringify(String(extra.name).slice(0, 40)) + ". The token refuses a signature made for the wrong name; a wallet that knows the right one gets through.", at);
      else if (extra.version !== undefined && String(extra.version) !== known.version) add("stops", "The token's signing version is " + known.version + ", the offer says " + JSON.stringify(String(extra.version).slice(0, 20)) + ". Such a signature is refused by the token.", at);
      else if (extra.name === undefined || extra.version === undefined) add("know", "The offer does not say the token's name and version (" + known.name + ", " + known.version + "). Some wallets need both to sign.", at);
    }
  }
  if (!all.length) add("stops", "The offer lists no way to pay.");
  try { const said = offer.resource && (offer.resource.url || offer.resource), of = typeof said === "string" ? said : (all[0] || {}).resource, a = of && new URL(String(of), url), b = url && new URL(url); if (a && b && a.hostname !== b.hostname) { if (/^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.)/.test(a.hostname)) add("know", "The offer is made out for " + a.hostname + ", a name that only means the shop's own computer."); else if (site(a.hostname) !== site(b.hostname)) add("know", "The offer is made out for another site: " + a.hostname + "."); } } catch { /* no address in it that can be compared */ }
  return out;
}

export const OFFER_HELP = `offer <address of a paid route of any x402 shop> [--method POST] [--body '{"a":1}'] [--json]
Reads what the shop asks for, with one ordinary request, and names what can be seen without paying. Nothing is signed.`;
/* 20000 units of a token we know: $0.02 in USDC */
const price = (w) => { const k = USDC[chainOf(w.network)], n = String(w.amount ?? ""); return k && lower(w.asset) === k.address && /^\d+$/.test(n) ? "$" + String(Number(n) / 1e6) + " in USDC" : (n || "no price") + " units of " + String(w.asset || "no token").slice(0, 10); };
const WORD = { loses: "can lose money ", stops: "can stop buyers", know: "good to know   " };
export const line = (n) => "  " + WORD[n.kind] + "  " + n.what + (n.where ? "  [" + n.where + "]" : "");
export async function runOffer(argv, print = console.log, get = fetch) {
  let url = null, method, body, json = false; for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === "--method") method = String(argv[++i] || "").toUpperCase(); else if (a === "--body") body = argv[++i]; else if (a === "--json") json = true; else if (a === "--help" || a === "-h") { print(OFFER_HELP); return 0; } else if (!a.startsWith("--") && !url) url = a; else { print("I do not know " + a + "\n" + OFFER_HELP); return 2; } }
  const stop = (error) => { print(json ? JSON.stringify({ ok: false, error }) : error); return 2; }; if (!url) { print(OFFER_HELP); return 2; }
  let u; try { u = new URL(url); if (!/^https?:$/.test(u.protocol)) throw 0; } catch { return stop("give the full address of one paid route, with https://"); }
  let r, text; try { r = await get(u.href, { method: method || (body === undefined ? "GET" : "POST"), body, headers: { accept: "application/json", "user-agent": "agentic-finance-graph offer", ...(body === undefined ? {} : { "content-type": "application/json" }) }, redirect: "manual", signal: AbortSignal.timeout(20000) }); text = (await r.text()).slice(0, 200000); } catch (e) { return stop("the shop did not answer: " + String((e && e.message) || e).slice(0, 120)); }
  if (r.status !== 402) return stop("the route answered " + r.status + "; a paid route answers 402");
  const offer = offerOf(r.headers, text); if (!offer) return stop("the 402 answer carries no offer that can be read (no PAYMENT-REQUIRED header and no accepts in the body)");
  const notes = offerNotes(offer, u.href), ways = offer.accepts.filter((x) => x && typeof x === "object").map((x) => ({ network: x.network, scheme: x.scheme, amount: x.amount ?? x.maxAmountRequired, asset: x.asset, pay_to: x.payTo }));
  if (json) { print(JSON.stringify({ ok: true, url: u.href, version: Number(offer.x402Version) || 1, ways, notes }, null, 2)); return notes.some((n) => n.kind !== "know") ? 1 : 0; }
  print(ways.length + (ways.length === 1 ? " way" : " ways") + " to pay:"); for (const w of ways.slice(0, 12)) print("  " + price(w) + " on " + w.network + ", to " + w.pay_to); if (ways.length > 12) print("  and " + (ways.length - 12) + " more");
  print(notes.length ? "\nWhat stands out:" : "\nNothing stands out in this offer. That is not a statement about the shop."); for (const n of notes) print(line(n));
  return notes.some((n) => n.kind !== "know") ? 1 : 0;
}
