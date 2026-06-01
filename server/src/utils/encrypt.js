import crypto from 'crypto';
import { logger } from './logger.js';

const RAW_KEY = process.env.ENCRYPTION_KEY || '';
const KEY = Buffer.from(RAW_KEY, 'hex');
const ALGO = 'aes-256-cbc';
const HAS_VALID_KEY = RAW_KEY.length === 64 && KEY.length === 32;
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
  if (!HAS_VALID_KEY) {
    warnInvalidKey('encryption');
    throw new Error('Invalid encryption key');
  }
  try {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(ALGO, KEY, iv);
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
  if (!HAS_VALID_KEY) {
    warnInvalidKey('decryption');
    return hash;
  }
  try {
    const [ivHex, encHex] = hash.split(':');
    const iv = Buffer.from(ivHex, 'hex');
    const decipher = crypto.createDecipheriv(ALGO, KEY, iv);
    return Buffer.concat([
      decipher.update(Buffer.from(encHex, 'hex')),
      decipher.final(),
    ]).toString();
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
  if (!HAS_VALID_KEY) {
    return null;
  }

  try {
    const [ivHex, encHex] = hash.split(':');
    const iv = Buffer.from(ivHex, 'hex');
    const decipher = crypto.createDecipheriv(ALGO, KEY, iv);
    return Buffer.concat([
      decipher.update(Buffer.from(encHex, 'hex')),
      decipher.final(),
    ]).toString();
  } catch (error) {
    return null;
  }
};
