// Deprecated server-only alias. The implementation moved to
// utils/aes-server.ts so the passphrase never reaches the browser.
// Do not import this from client code.
export { AESEncrypt, AESDecrypt, hasAESPassphrase } from './aes-server';
