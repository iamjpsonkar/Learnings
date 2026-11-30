// Passphrase vault for an API key that the learner chooses to keep on this device.
// The key is encrypted with AES-256-GCM using a key derived from their passphrase with PBKDF2-SHA-256, so what sits in
// localStorage is ciphertext. That matters because every GitHub Pages project site under the same user shares one
// origin, and so shares localStorage: other pages could read a plaintext key, but not an encrypted one.
// The provider and origin the key was saved for are bound in as additional authenticated data, so a record cannot be
// moved to a different endpoint without decryption failing. Uses the standard WebCrypto API only (no dependencies).

const ITERATIONS = 600000; // OWASP guidance for PBKDF2-HMAC-SHA256
const enc = new TextEncoder();
const dec = new TextDecoder();

const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(subtle, passphrase, salt, iterations) {
  const base = await subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export const MIN_PASSPHRASE = 8;

/** Returns a JSON-serialisable record. binding: string such as "groq|https://api.groq.com". */
export async function seal(secret, passphrase, binding, { cryptoImpl = globalThis.crypto, iterations = ITERATIONS } = {}) {
  if (String(passphrase).length < MIN_PASSPHRASE) throw new Error(`Use a passphrase of at least ${MIN_PASSPHRASE} characters.`);
  if (!cryptoImpl || !cryptoImpl.subtle) throw new Error('Encryption is not available in this browser (it needs HTTPS or localhost).');
  const salt = cryptoImpl.getRandomValues(new Uint8Array(16));
  const iv = cryptoImpl.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(cryptoImpl.subtle, passphrase, salt, iterations);
  const ct = await cryptoImpl.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(binding) }, key, enc.encode(secret));
  return { v: 1, kdf: 'PBKDF2-SHA256', iter: iterations, salt: toB64(salt), iv: toB64(iv), ct: toB64(ct), binding };
}

/** Resolves to the secret, or throws Error('wrong passphrase or damaged record'). */
export async function open(record, passphrase, expectedBinding, { cryptoImpl = globalThis.crypto } = {}) {
  if (!cryptoImpl || !cryptoImpl.subtle) throw new Error('Encryption is not available in this browser (it needs HTTPS or localhost).');
  if (!record || record.v !== 1 || record.binding !== expectedBinding) throw new Error('wrong passphrase or damaged record');
  try {
    const iter = Number.isInteger(record.iter) && record.iter >= 100000 && record.iter <= 5000000 ? record.iter : ITERATIONS;
    const key = await deriveKey(cryptoImpl.subtle, passphrase, fromB64(record.salt), iter);
    const pt = await cryptoImpl.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(record.iv), additionalData: enc.encode(record.binding) }, key, fromB64(record.ct));
    return dec.decode(pt);
  } catch {
    throw new Error('wrong passphrase or damaged record');
  }
}
