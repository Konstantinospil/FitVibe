export const ENCRYPTION_KEY_BYTES = 32;

const HEX_KEY = new RegExp(`^[0-9a-fA-F]{${ENCRYPTION_KEY_BYTES * 2}}$`);

/** Reads a 32-byte key written as 64 hex characters or base64; null when it is neither. */
export function parseEncryptionKey(value: string): Buffer | null {
  if (HEX_KEY.test(value)) {
    return Buffer.from(value, "hex");
  }
  const decoded = Buffer.from(value, "base64");
  return decoded.length === ENCRYPTION_KEY_BYTES ? decoded : null;
}
