/** Platform-neutral hashing and ids (Node and browser): SHA-256 from @noble/hashes, UUIDs from Web Crypto. */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

export function sha256Hex(text: string): string {
  return bytesToHex(sha256(utf8ToBytes(text)));
}

export function uuid(): string {
  return globalThis.crypto.randomUUID();
}
