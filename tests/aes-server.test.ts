// Server-side AES round trip. Run with `bun test tests/`.
import { afterAll, beforeEach, describe, expect, it } from 'bun:test';
import { AESDecrypt, AESEncrypt, hasAESPassphrase } from '../utils/aes-server';

const VARS = ['ENCRPT'] as const;
const saved: Record<string, string | undefined> = {};
for (const v of VARS) saved[v] = process.env[v];

function clearPassphrases() {
  for (const v of VARS) delete process.env[v];
}

beforeEach(clearPassphrases);
afterAll(() => {
  for (const v of VARS) {
    if (saved[v] === undefined) delete process.env[v];
    else process.env[v] = saved[v];
  }
});

describe('server AES', () => {
  it('round-trips with the private ENCRPT passphrase', async () => {
    process.env.ENCRPT = 'primary-pass';
    const cipher = await AESEncrypt('console.log(1)');
    expect(cipher.startsWith('CBG1:')).toBe(true);
    expect(await AESDecrypt(cipher)).toBe('console.log(1)');
  });

  it('only uses ENCRPT: a different passphrase cannot decrypt', async () => {
    process.env.ENCRPT = 'primary-pass';
    const cipher = await AESEncrypt('x');
    process.env.ENCRPT = 'other-pass';
    await expect(AESDecrypt(cipher)).rejects.toBeDefined();
  });

  it('rejects unsupported (non-CBG1) ciphertext', async () => {
    process.env.ENCRPT = 'primary-pass';
    await expect(AESDecrypt('U2FsdGVkX1+legacy')).rejects.toBeDefined();
  });

  it('reports no passphrase and refuses to encrypt', async () => {
    expect(hasAESPassphrase()).toBe(false);
    await expect(AESEncrypt('x')).rejects.toBeDefined();
    await expect(AESDecrypt('CBG1:AAAA')).rejects.toBeDefined();
  });
});
