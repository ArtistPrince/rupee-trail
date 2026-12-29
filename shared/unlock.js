// Opens a password-protected .xlsx on the device itself (Microsoft's "agile" and "standard" encryption).
// The password is used here and goes nowhere else.
import { sha1 } from '@noble/hashes/legacy.js';
import { sha256, sha384, sha512 } from '@noble/hashes/sha2.js';
import { cbc, ecb } from '@noble/ciphers/aes.js';

const HASH = { SHA1: sha1, SHA256: sha256, SHA384: sha384, SHA512: sha512, 'SHA-1': sha1, 'SHA-256': sha256, 'SHA-384': sha384, 'SHA-512': sha512 };
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const le32 = (n) => new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
const utf16 = (s) => { const o = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); o[i * 2] = c & 255; o[i * 2 + 1] = c >> 8; } return o; };
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const fit = (b, n, pad = 0x36) => { if (b.length >= n) return b.slice(0, n); const o = new Uint8Array(n).fill(pad); o.set(b); return o; };
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const wrong = () => Object.assign(new Error('That password did not open the file.'), { code: 'PASSWORD' });

function spin(hash, salt, password, count) {
  let h = hash(cat(salt, utf16(password)));
  const buf = new Uint8Array(4 + h.length);
  for (let i = 0; i < count; i++) { buf[0] = i & 255; buf[1] = (i >>> 8) & 255; buf[2] = (i >>> 16) & 255; buf[3] = (i >>> 24) & 255; buf.set(h, 4); h = hash(buf); }
  return h;
}

/** `cfb` is SheetJS's container reader. Returns the plain .xlsx bytes. */
export function unlockWorkbook(bytes, password, cfb) {
  const box = cfb.read(bytes, { type: 'array' });
  const file = (n) => { const f = cfb.find(box, n); return f ? new Uint8Array(f.content) : null; };
  const info = file('EncryptionInfo'), pack = file('EncryptedPackage');
  if (!info || !pack) return null;
  if (!password) throw Object.assign(new Error('This file needs a password.'), { code: 'PASSWORD_NEEDED' });
  const view = new DataView(info.buffer, info.byteOffset, info.byteLength);
  const major = view.getUint16(0, true), minor = view.getUint16(2, true);
  const size = Number(new DataView(pack.buffer, pack.byteOffset, 8).getBigUint64(0, true));
  const body = pack.slice(8);

  if (major === 4 && minor === 4) {
    const xml = new TextDecoder().decode(info.slice(8));
    const tag = (name) => { const t = new RegExp(`<(?:\\w+:)?${name}\\b([^>]*)>`).exec(xml)?.[1] || ''; return Object.fromEntries([...t.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]])); };
    const data = tag('keyData'), key = tag('encryptedKey');
    const kh = HASH[key.hashAlgorithm], dh = HASH[data.hashAlgorithm];
    if (!kh || !dh || !/AES/i.test(key.cipherAlgorithm)) throw new Error('This file uses a lock this app cannot open. Save a copy without a password and upload that.');
    const base = spin(kh, b64(key.saltValue), password, Number(key.spinCount));
    const open = (block, value) => cbc(fit(kh(cat(base, new Uint8Array(block))), Number(key.keyBits) / 8), fit(b64(key.saltValue), 16), { disablePadding: true }).decrypt(b64(value));
    const check = kh(open([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79], key.encryptedVerifierHashInput).slice(0, Number(key.saltSize)));
    if (!same(check, open([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e], key.encryptedVerifierHashValue).slice(0, check.length))) throw wrong();
    const secret = open([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6], key.encryptedKeyValue).slice(0, Number(data.keyBits) / 8);
    const out = new Uint8Array(body.length), salt = b64(data.saltValue);
    for (let i = 0, n = 0; i < body.length; i += 4096, n++) {
      const part = body.slice(i, i + 4096), whole = part.slice(0, part.length - (part.length % 16));
      if (whole.length) out.set(cbc(secret, fit(dh(cat(salt, le32(n))), 16), { disablePadding: true }).decrypt(whole), i);
    }
    return out.slice(0, size);
  }
  if (minor === 2) {
    const headerSize = view.getUint32(8, true), keyBits = view.getUint32(12 + 16, true), v = 12 + headerSize;
    const saltSize = view.getUint32(v, true), salt = info.slice(v + 4, v + 4 + saltSize), verifier = info.slice(v + 20, v + 36), hashSize = view.getUint32(v + 36, true), verifierHash = info.slice(v + 40, v + 72);
    const h = sha1(cat(spin(sha1, salt, password, 50000), le32(0)));
    const x = (fill) => { const b = new Uint8Array(64).fill(fill); h.forEach((c, i) => { b[i] ^= c; }); return sha1(b); };
    const secret = cat(x(0x36), x(0x5c)).slice(0, keyBits / 8);
    const plain = (b) => ecb(secret, { disablePadding: true }).decrypt(b.slice(0, b.length - (b.length % 16)));
    if (!same(sha1(plain(verifier)), plain(verifierHash).slice(0, hashSize))) throw wrong();
    return plain(body).slice(0, size);
  }
  throw new Error('This file uses a lock this app cannot open. Save a copy without a password and upload that.');
}
