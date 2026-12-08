// Encrypt-Decrypt for board files.
//
// Same key model as the original app: a single shared passphrase from
// NEXT_PUBLIC_ENCRPT (decrypt falls back to NEXT_PUBLIC_KEY, as before).
// New ciphertexts use AES-256-GCM (WebCrypto, available in browsers and
// Workers) with a PBKDF2-SHA256 derived key (100k iterations — the workerd
// WebCrypto ceiling; it rejects higher counts — random per-message salt +
// IV). Format: "CBG1:" + base64(salt|iv|ciphertext+tag).
// Legacy CryptoJS OpenSSL-salted ciphertexts (written by the original app)
// are still readable as a fallback so pre-migration boards keep working.
import CryptoJS from 'crypto-js';

const PREFIX = 'CBG1:';
const PBKDF2_ITERATIONS = 100_000; // workerd max (see header comment)

const keyCache = new Map<string, Promise<CryptoKey>>();

function envPassphrases(): string[] {
  const out: string[] = [];
  for (const v of [process.env.NEXT_PUBLIC_ENCRPT, process.env.NEXT_PUBLIC_KEY]) {
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

function b64encode(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function b64decode(text: string): Uint8Array {
  const bin = atob(text);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const cacheKey = passphrase + '|' + b64encode(salt);
  let pending = keyCache.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      const base = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(passphrase),
        'PBKDF2',
        false,
        ['deriveKey'],
      );
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
        base,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
      );
    })();
    keyCache.set(cacheKey, pending);
  }
  return pending;
}

export async function AESEncrypt(text: string): Promise<string> {
  const passphrase = process.env.NEXT_PUBLIC_ENCRPT || process.env.NEXT_PUBLIC_KEY;
  if (!passphrase) throw new Error('AESEncrypt: no ENCRPT/KEY passphrase configured');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    new TextEncoder().encode(text),
  );
  const body = new Uint8Array(salt.length + iv.length + cipher.byteLength);
  body.set(salt, 0);
  body.set(iv, salt.length);
  body.set(new Uint8Array(cipher), salt.length + iv.length);
  return PREFIX + b64encode(body);
}

async function decryptGCM(text: string, passphrase: string): Promise<string> {
  const raw = b64decode(text.slice(PREFIX.length));
  const salt = raw.subarray(0, 16);
  const iv = raw.subarray(16, 28);
  const cipher = raw.subarray(28);
  const key = await deriveKey(passphrase, salt);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    cipher as BufferSource,
  );
  return new TextDecoder().decode(plain);
}

function decryptLegacy(text: string, passphrase: string): unknown {
  const bytes = CryptoJS.AES.decrypt(text, passphrase);
  return JSON.parse(bytes.toString(CryptoJS.enc.Utf8));
}

export async function AESDecrypt(text: string): Promise<string> {
  const passphrases = envPassphrases();
  if (!passphrases.length) throw new Error('AESDecrypt: no ENCRPT/KEY passphrase configured');
  let lastErr: unknown;
  for (const passphrase of passphrases) {
    try {
      if (text.startsWith(PREFIX)) return await decryptGCM(text, passphrase);
      return decryptLegacy(text, passphrase) as string;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('AESDecrypt failed');
}
