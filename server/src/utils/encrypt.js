import crypto from 'crypto';
import { logger } from './logger.js';

const RAW_PRIMARY_KEY = process.env.ENCRYPTION_KEY || '';
const RAW_FALLBACK_KEYS = [
  process.env.LEGACY_ENCRYPTION_KEY,
  process.env.ENCRYPTION_KEY_PREVIOUS,
  process.env.ENCRYPTION_KEY_FALLBACK,
]
  .filter(Boolean)
  .flatMap((value) => String(value).split(','))
  .map((value) => String(value).trim())
  .filter(Boolean);

const PRIMARY_KEY = Buffer.from(RAW_PRIMARY_KEY, 'hex');
const ALGO = 'aes-256-cbc';
const HAS_VALID_PRIMARY_KEY = RAW_PRIMARY_KEY.length === 64 && PRIMARY_KEY.length === 32;
const VALID_DECRYPT_KEYS = [RAW_PRIMARY_KEY, ...RAW_FALLBACK_KEYS]
  .filter((key) => key.length === 64)
  .map((key) => Buffer.from(key, 'hex'))
  .filter((key) => key.length === 32);
let hasWarnedInvalidKey = false;

const warnInvalidKey = (operation) => {
  if (hasWarnedInvalidKey) return;
  hasWarnedInvalidKey = true;
  logger.error(
    `ENCRYPTION_KEY is invalid for ${operation}. Expected 64 hex characters (32 bytes) for ${ALGO}. Update the environment variable to restore field encryption and decryption.`
  );
};

/**
 * Encrypt a value using AES-256-CBC
 * Returns format: "iv:ciphertext" (both hex encoded)
 */
export const encrypt = (text) => {
  if (!text) return text;
  if (!HAS_VALID_PRIMARY_KEY) {
    warnInvalidKey('encryption');
    throw new Error('Invalid encryption key');
  }
  try {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(ALGO, PRIMARY_KEY, iv);
    const encrypted = Buffer.concat([cipher.update(String(text)), cipher.final()]);
    return `${iv.toString('hex')}:${encrypted.toString('hex')}`;
  } catch (error) {
    logger.error(`Encryption error: ${error.message}`);
    throw error;
  }
};

/**
 * Decrypt a value stored in "iv:ciphertext" format
 */
export const decrypt = (hash) => {
  if (!hash || !hash.includes(':')) return hash;
  if (VALID_DECRYPT_KEYS.length === 0) {
    warnInvalidKey('decryption');
    return hash;
  }
  try {
    const [ivHex, encHex] = hash.split(':');
    const iv = Buffer.from(ivHex, 'hex');
    for (const key of VALID_DECRYPT_KEYS) {
      try {
        const decipher = crypto.createDecipheriv(ALGO, key, iv);
        return Buffer.concat([
          decipher.update(Buffer.from(encHex, 'hex')),
          decipher.final(),
        ]).toString();
      } catch (innerError) {
        // Try the next configured key.
      }
    }
    return hash;
  } catch (error) {
    logger.error(`Decryption error: ${error.message}`);
    return hash;
  }
};

/**
 * Decrypt a value stored in "iv:ciphertext" format without logging on failure.
 */
export const decryptSilently = (hash) => {
  if (!hash || !hash.includes(':')) return hash;
  if (VALID_DECRYPT_KEYS.length === 0) {
    return null;
  }

  try {
    const [ivHex, encHex] = hash.split(':');
    const iv = Buffer.from(ivHex, 'hex');
    for (const key of VALID_DECRYPT_KEYS) {
      try {
        const decipher = crypto.createDecipheriv(ALGO, key, iv);
        return Buffer.concat([
          decipher.update(Buffer.from(encHex, 'hex')),
          decipher.final(),
        ]).toString();
      } catch (innerError) {
        // Try the next configured key.
      }
    }
    return null;
  } catch (error) {
    return null;
  }
};
