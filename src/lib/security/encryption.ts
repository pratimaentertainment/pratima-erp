import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 96-bit IV recommended by NIST for AES-GCM
const AUTH_TAG_LENGTH = 16; // 128-bit authentication tag

let hasLoggedMissingEnvKey = false;

const LEGACY_PLATFORM_FALLBACK_INPUT = 'framiq-master-byos-encryption-fallback-key-2026';

/**
 * Derives a strict 256-bit (32-byte) AES key buffer from a raw secret string.
 * Supports 64-char hex, 32-byte UTF-8, 44-char base64, or SHA-256 normalization.
 */
export function deriveEncryptionKeyFromSecret(rawKey: string): Buffer {
  // 1. Check 64-char hex string (32 bytes)
  if (rawKey.length === 64 && /^[0-9a-fA-F]+$/.test(rawKey)) {
    return Buffer.from(rawKey, 'hex');
  }

  // 2. Check 32-character utf-8 string (32 bytes)
  if (Buffer.byteLength(rawKey, 'utf8') === 32) {
    return Buffer.from(rawKey, 'utf8');
  }

  // 3. Attempt base64 decode if 44 characters
  if (rawKey.length === 44) {
    try {
      const b64 = Buffer.from(rawKey, 'base64');
      if (b64.length === 32) {
        return b64;
      }
    } catch {
      // Fall through to SHA-256 derivation
    }
  }

  // 4. Safe normalization: Derive strict 256-bit (32-byte) key using SHA-256
  return crypto.createHash('sha256').update(rawKey).digest();
}

function getLegacyFallbackKeyBuffer(): Buffer {
  return crypto.createHash('sha256').update(LEGACY_PLATFORM_FALLBACK_INPUT).digest();
}

/**
 * Retrieves the primary encryption key (prefers ENCRYPTION_KEY or ENCRYPTION_SECRET_KEY,
 * then NEXTAUTH_SECRET / AUTH_SECRET, then deterministic platform fallback).
 */
function getPrimaryEncryptionKey(): Buffer {
  const rawKey =
    process.env.ENCRYPTION_KEY ||
    process.env.ENCRYPTION_SECRET_KEY ||
    process.env.NEXTAUTH_SECRET ||
    process.env.AUTH_SECRET;

  if (!rawKey) {
    if (!hasLoggedMissingEnvKey) {
      hasLoggedMissingEnvKey = true;
      if (process.env.NODE_ENV === 'production') {
        console.error(
          '[CRITICAL_SECURITY_WARNING] ENCRYPTION_KEY, ENCRYPTION_SECRET_KEY, NEXTAUTH_SECRET, and AUTH_SECRET are all unset in production. Keeping deterministic platform fallback active so existing encrypted StorageIntegration records stay readable. Configure ENCRYPTION_KEY or ENCRYPTION_SECRET_KEY in Vercel and re-encrypt integrations before removing the fallback.'
        );
      } else {
        console.warn(
          '[ENCRYPTION_WARNING] ENCRYPTION_KEY, ENCRYPTION_SECRET_KEY, and NEXTAUTH_SECRET are not configured in environment. Using deterministic platform fallback.'
        );
      }
    }
    return getLegacyFallbackKeyBuffer();
  }

  return deriveEncryptionKeyFromSecret(rawKey);
}

/**
 * Builds ordered unique decryption candidate keys so rows encrypted under
 * historical AUTH_SECRET / NEXTAUTH_SECRET / fallback remain readable during migration.
 */
function getCandidateDecryptionKeys(): Buffer[] {
  const rawCandidates = [
    process.env.ENCRYPTION_KEY,
    process.env.ENCRYPTION_SECRET_KEY,
    process.env.NEXTAUTH_SECRET,
    process.env.AUTH_SECRET,
  ].filter((val): val is string => Boolean(val && val.length > 0));

  const keys: Buffer[] = [];
  const seenHex = new Set<string>();

  for (const raw of rawCandidates) {
    const buf = deriveEncryptionKeyFromSecret(raw);
    const hex = buf.toString('hex');
    if (!seenHex.has(hex)) {
      seenHex.add(hex);
      keys.push(buf);
    }
  }

  const fallbackBuf = getLegacyFallbackKeyBuffer();
  const fallbackHex = fallbackBuf.toString('hex');
  if (!seenHex.has(fallbackHex)) {
    keys.push(fallbackBuf);
  }

  return keys;
}

/**
 * Encrypts plaintext using AES-256-GCM with an explicit 32-byte key buffer.
 */
export function encryptWithKey(text: string, key: Buffer): string {
  if (typeof text !== 'string') {
    throw new TypeError('Plaintext data must be a string');
  }

  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}

/**
 * Decrypts AES-256-GCM ciphertext trying ordered candidate keys cleanly.
 */
export function decryptWithFallbackKeys(encryptedText: string, candidateKeys: Buffer[]): string {
  if (typeof encryptedText !== 'string' || !encryptedText) {
    throw new TypeError('Encrypted text must be a non-empty string');
  }

  const parts = encryptedText.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted data format. Expected iv:authTag:ciphertext');
  }

  const [ivHex, authTagHex, ciphertextHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');

  if (iv.length !== IV_LENGTH) {
    throw new Error(`Corrupted ciphertext: invalid IV length (${iv.length} bytes)`);
  }

  if (authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error(`Corrupted ciphertext: invalid Auth Tag length (${authTag.length} bytes)`);
  }

  let lastError: Error | null = null;
  for (const key of candidateKeys) {
    try {
      const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
        authTagLength: AUTH_TAG_LENGTH,
      });
      decipher.setAuthTag(authTag);
      let decrypted = decipher.update(ciphertextHex, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return decrypted;
    } catch (err: any) {
      lastError = err;
    }
  }

  throw new Error(
    `Decryption failed: Message authentication tag mismatch or corrupted data. ${lastError?.message || ''}`.trim()
  );
}

/**
 * Encrypts arbitrary text using AES-256-GCM.
 * Output format: `<iv_hex>:<auth_tag_hex>:<ciphertext_hex>`
 *
 * @param text Plaintext to encrypt
 * @returns Serialized encrypted string containing IV, Auth Tag, and Ciphertext
 */
export function encryptData(text: string): string {
  return encryptWithKey(text, getPrimaryEncryptionKey());
}

/**
 * Decrypts an AES-256-GCM encrypted string.
 * Expects format: `<iv_hex>:<auth_tag_hex>:<ciphertext_hex>`
 *
 * @param encryptedText Serialized string generated by encryptData
 * @returns Original plaintext
 */
export function decryptData(encryptedText: string): string {
  return decryptWithFallbackKeys(encryptedText, getCandidateDecryptionKeys());
}

/**
 * Helper to encrypt any JSON-serializable object.
 */
export function encryptJSON<T = unknown>(obj: T): string {
  return encryptData(JSON.stringify(obj));
}

/**
 * Helper to decrypt and parse a JSON-serialized object.
 */
export function decryptJSON<T = unknown>(encryptedText: string): T {
  const decrypted = decryptData(encryptedText);
  return JSON.parse(decrypted) as T;
}
