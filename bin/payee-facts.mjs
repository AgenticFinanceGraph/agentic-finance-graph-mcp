/* payee-facts.mjs (0.7.0): how this package reads one row of https://agenticfinancegraph.com/api/planted beyond "planted", and the words it uses for it.
   No dependencies: Node 18+ or a browser. Used by guard.mjs, x402-payee-hook.mjs and ows-policy.mjs, so that all three say the same about the same address.

     taken_over   somebody else put a program on this wallet that hands over what arrives (now), or had done so before (before): that takes a signature of the wallet's own key.
                  takes_from_others: the address at the other end, where the money of such wallets comes in.
     dead_end     an address nobody is known to be able to spend from: the zero address, a burn address, the contract of a token, a contract everybody uses, a placeholder.

   A field that is missing, null or not a yes or a no was NOT READ. It is never a "no". */

/** taken over now, or ever before */
export const taken = (r) => !!r && !!r.taken_over && (r.taken_over.now === true || !!r.taken_over.before);
/** planted is a yes or a no, and so is taken over (an address nobody can spend from has no wallet to take over) */
export const inFull = (r) => !!r && typeof r.planted === "boolean" && (!!r.dead_end || taken(r) || (!!r.taken_over && r.taken_over.now === false));
/** { finding: "taken_over", now, takes_from_others, first_seen } or null */
export const takenOf = (r) => (taken(r) ? { finding: "taken_over", now: r.taken_over.now === true, ...(r.taken_over.takes_from_others ? { takes_from_others: true } : {}), first_seen: (r.taken_over.before && r.taken_over.before.first_seen) || null } : null);
/** { finding: "dead_end", kind } or null */
export const deadEndOf = (r) => (r && r.dead_end ? { finding: "dead_end", kind: String(r.dead_end.kind) } : null);

const NOBODY = { "zero address": "is the zero address: nobody holds a key for it", "burn address": "is a burn address: nobody holds a key for it, and what arrives stays there for good", "token contract": "is the contract of a token and no receiver: a payment to it is refused by the token or stays there",
  "shared contract": "is a contract everybody uses to move money and no receiver", "placeholder": "is a placeholder that programs write into a gap: nobody is known to hold a key for it", "part of the blockchain": "is a part of the blockchain itself and belongs to nobody" };
/* our own words: a text that came over the line is never handed on */
export const PAYEE_WORDS = {
  taken_over: (f) => (f.takes_from_others ? "takes in the money of other people's wallets: wallets that somebody else put a program on hand it over to this address" : f.now ? "does not keep what it is paid: a program on this wallet hands the money on at once to an address that takes in the money of other people's wallets"
    : "was taken over before" + (f.first_seen ? ", first seen on " + String(f.first_seen).slice(0, 10) : "") + ": somebody else had put a program on this wallet, and that takes a signature of its key"),
  dead_end: (f) => NOBODY[f.kind] || "is an address nobody is known to be able to spend from",
};
export const ASK_AGAIN = "Ask the party you pay for another address.";
