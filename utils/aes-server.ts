// Encrypt-Decrypt for board files. SERVER-ONLY.
//
// The shared passphrase must never reach the browser. It is resolved at
// runtime from the single private secret ENCRPT:
//   encrypt/decrypt: ENCRPT
//
// Ciphertext format is unchanged:
//   "CBG1:" + base64(salt|iv|ciphertext+tag)
// AES-256-GCM (WebCrypto) with a PBKDF2-SHA256 derived key (100k iterations,
// the workerd ceiling), random per-message 16-byte salt + 12-byte IV.

if (typeof window !== 'undefined') {
  throw new Error(
    'utils/aes-server.ts is server-only and must not be imported in the browser',
  );
}

const PREFIX = 'CBG1:';
const PBKDF2_ITERATIONS = 100_000; // workerd max (see header comment)

const keyCache = new Map<string, Promise<CryptoKey>>();

function passphrase(): string | undefined {
  return process.env.ENCRPT || undefined;
}

/** True when the server passphrase is configured. */
export function hasAESPassphrase(): boolean {
  return Boolean(passphrase());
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

async function deriveKey(pass: string, salt: Uint8Array): Promise<CryptoKey> {
  const cacheKey = pass + '|' + b64encode(salt);
  let pending = keyCache.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      const base = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(pass),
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
  const pass = passphrase();
  if (!pass) throw new Error('AESEncrypt: no ENCRPT passphrase configured');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(pass, salt);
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

export async function AESDecrypt(text: string): Promise<string> {
  const pass = passphrase();
  if (!pass) throw new Error('AESDecrypt: no ENCRPT passphrase configured');
  if (!text.startsWith(PREFIX)) {
    throw new Error('AESDecrypt: unsupported ciphertext format');
  }
  const raw = b64decode(text.slice(PREFIX.length));
  const salt = raw.subarray(0, 16);
  const iv = raw.subarray(16, 28);
  const cipher = raw.subarray(28);
  const key = await deriveKey(pass, salt);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    cipher as BufferSource,
  );
  return new TextDecoder().decode(plain);
}
