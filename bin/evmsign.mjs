/* evmsign.mjs: Keccak-256 and a secp256k1 signature, in plain JavaScript, for one purpose: the shop test signs its deliberately wrong
   payments with a key it makes up for one run and throws away. Not written to protect a key: the arithmetic takes a different time
   for different keys. Never use it for a wallet that holds money. */
import { randomBytes, createHmac } from "node:crypto";

/* ---- Keccak-256 ---- */
const M64 = (1n << 64n) - 1n, RC = [1n, 0x8082n, 0x800000000000808an, 0x8000000080008000n, 0x808bn, 0x80000001n, 0x8000000080008081n, 0x8000000000008009n, 0x8an, 0x88n, 0x80008009n, 0x8000000an, 0x8000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n, 0x8000000000008002n, 0x8000000000000080n, 0x800an, 0x800000008000000an, 0x8000000080008081n, 0x8000000000008080n, 0x80000001n, 0x8000000080008008n];
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14].map(BigInt), rol = (x, n) => (n ? ((x << n) | (x >> (64n - n))) & M64 : x);
function permute(s) {
  for (let r = 0; r < 24; r++) {
    const c = [0, 1, 2, 3, 4].map((x) => s[x] ^ s[x + 5] ^ s[x + 10] ^ s[x + 15] ^ s[x + 20]), d = c.map((_, x) => c[(x + 4) % 5] ^ rol(c[(x + 1) % 5], 1n)); for (let i = 0; i < 25; i++) s[i] ^= d[i % 5];
    const b = new Array(25); for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) b[y + 5 * ((2 * x + 3 * y) % 5)] = rol(s[x + 5 * y], ROT[x + 5 * y]);
    for (let y = 0; y < 25; y += 5) for (let x = 0; x < 5; x++) s[y + x] = b[y + x] ^ (~b[y + ((x + 1) % 5)] & M64 & b[y + ((x + 2) % 5)]); s[0] ^= RC[r];
  }
}
export function keccak256(bytes) {
  const rate = 136, p = Buffer.alloc((Math.floor(bytes.length / rate) + 1) * rate); Buffer.from(bytes).copy(p); p[bytes.length] ^= 1; p[p.length - 1] ^= 0x80; const s = new Array(25).fill(0n);
  for (let o = 0; o < p.length; o += rate) { for (let i = 0; i < rate / 8; i++) s[i] ^= p.readBigUInt64LE(o + i * 8); permute(s); }
  const out = Buffer.alloc(32); for (let i = 0; i < 4; i++) out.writeBigUInt64LE(s[i], i * 8); return out;
}

/* ---- secp256k1 ---- */
const P = 2n ** 256n - 2n ** 32n - 977n, N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n, G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n];
const mod = (a, m) => ((a % m) + m) % m, inv = (a, m) => { let [x, y, u, v] = [mod(a, m), m, 1n, 0n]; while (x > 1n) { const q = y / x; [x, y] = [y - q * x, x]; [u, v] = [v - q * u, u]; } return mod(u, m); };
const add = (a, b) => { if (!a) return b; if (!b) return a; if (a[0] === b[0] && mod(a[1] + b[1], P) === 0n) return null; const l = a[0] === b[0] ? mod(3n * a[0] * a[0] * inv(2n * a[1], P), P) : mod((b[1] - a[1]) * inv(b[0] - a[0], P), P), x = mod(l * l - a[0] - b[0], P); return [x, mod(l * (a[0] - x) - a[1], P)]; };
const mul = (k, p = G) => { let r = null, q = p; for (; k > 0n; k >>= 1n) { if (k & 1n) r = add(r, q); q = add(q, q); } return r; };
const big = (b) => BigInt("0x" + Buffer.from(b).toString("hex")), b32 = (n) => Buffer.from(n.toString(16).padStart(64, "0"), "hex");
export const newKey = () => { for (;;) { const k = randomBytes(32), n = big(k); if (n > 0n && n < N) return k; } };
export const addressOf = (key) => { const p = mul(big(key)); return "0x" + keccak256(Buffer.concat([b32(p[0]), b32(p[1])])).subarray(12).toString("hex"); };
/** Signs a 32-byte digest (RFC 6979, low s). Returns 0x r s v, 65 bytes. */
export function sign(digest, key) {
  const z = big(digest) % N, d = big(key), h1 = b32(z), hm = (k, ...m) => createHmac("sha256", k).update(Buffer.concat(m)).digest(); let v = Buffer.alloc(32, 1), k = Buffer.alloc(32, 0);
  k = hm(k, v, Buffer.from([0]), Buffer.from(key), h1); v = hm(k, v); k = hm(k, v, Buffer.from([1]), Buffer.from(key), h1); v = hm(k, v);
  for (;;) { v = hm(k, v); const t = big(v); if (t > 0n && t < N) { const R = mul(t), r = R[0] % N; let s = mod(inv(t, N) * (z + r * d), N); if (r && s) { let y = Number(R[1] & 1n); if (s > N / 2n) { s = N - s; y ^= 1; } return "0x" + b32(r).toString("hex") + b32(s).toString("hex") + (27 + y).toString(16); } } k = hm(k, v, Buffer.from([0])); v = hm(k, v); }
}

/* ---- EIP-712 for EIP-3009 transferWithAuthorization ---- */
const T = (s) => keccak256(Buffer.from(s)), word = (x) => (typeof x === "string" && /^0x[0-9a-f]{40}$/i.test(x) ? Buffer.concat([Buffer.alloc(12), Buffer.from(x.slice(2), "hex")]) : typeof x === "string" && /^0x[0-9a-f]{64}$/i.test(x) ? Buffer.from(x.slice(2), "hex") : b32(BigInt(x)));
const DOMAIN = T("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"), TWA = T("TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)");
export function digest3009({ name, version, chainId, token }, a) {
  const dom = keccak256(Buffer.concat([DOMAIN, T(name), T(version), word(chainId), word(token)])), msg = keccak256(Buffer.concat([TWA, word(a.from), word(a.to), word(a.value), word(a.validAfter), word(a.validBefore), word(a.nonce)]));
  return keccak256(Buffer.concat([Buffer.from([0x19, 1]), dom, msg]));
}
