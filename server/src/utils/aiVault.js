import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config, SERVER_DIR } from '../config.js';
import { HttpError } from './http.js';

function localKeyPath() {
  return path.join(SERVER_DIR, '.ai-local-key');
}

// These messages are safe to show: they hold no secrets and say what the Cohort Admin must fix.
const NOT_SET =
  'DHARA AI cannot store keys yet: the server has no AI_ENCRYPTION_KEY. The Cohort Admin must add it in the hosting settings (see the README).';
const NOT_VALID = 'The AI_ENCRYPTION_KEY on the server is not valid. It must be 64 hex characters (32 bytes).';
const setupError = (message) => new HttpError(503, message, true);

function decodeKey(value) {
  if (/^[0-9a-f]{64}$/i.test(value)) return Buffer.from(value, 'hex');
  const decoded = Buffer.from(value, 'base64');
  if (decoded.length === 32) return decoded;
  throw setupError(NOT_VALID);
}

function activeMasterKey() {
  if (config.ai.encryptionKey) return decodeKey(config.ai.encryptionKey);
  if (!config.isProduction) {
    const file = localKeyPath();
    if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
    try {
      const stat = fs.statSync(file);
      if ((stat.mode & 0o077) !== 0) fs.chmodSync(file, 0o600);
      return decodeKey(fs.readFileSync(file, 'utf8').trim());
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw setupError('The local AI encryption key file (server/.ai-local-key) cannot be read.');
    }
  }
  throw setupError(NOT_SET);
}

function historicalKey(version) {
  if (!config.ai.oldEncryptionKeys) {
    throw new HttpError(500, `No historical AI encryption key is configured for ${version}.`);
  }
  let keys;
  try {
    keys = JSON.parse(config.ai.oldEncryptionKeys);
  } catch {
    throw new HttpError(500, 'Historical AI encryption key configuration is invalid.');
  }
  if (!Object.prototype.hasOwnProperty.call(keys, version)) {
    throw new HttpError(500, `No historical AI encryption key is configured for ${version}.`);
  }
  return decodeKey(keys[version]);
}

// Empty when keys can be stored; otherwise what is wrong (shown on the Setup tab).
export function encryptionProblem() {
  try {
    activeMasterKey();
    return '';
  } catch (error) {
    return error instanceof HttpError ? error.message : 'AI key storage is not working.';
  }
}

export function activeEncryptionKeyVersion() {
  return config.ai.encryptionKeyVersion || 'v1';
}

function masterKey(version) {
  if (!version || version === activeEncryptionKeyVersion()) return activeMasterKey();
  return historicalKey(version);
}

export function encryptSecret(secret) {
  const keyVersion = activeEncryptionKeyVersion();
  const key = masterKey(keyVersion);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
    keyVersion,
  };
}

export function decryptSecret(record) {
  try {
    const key = masterKey(record.keyVersion || 'v1');
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(record.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(record.authTag, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(record.ciphertext, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    throw new HttpError(
      500,
      'A saved AI key cannot be read, probably because the AI_ENCRYPTION_KEY on the server changed. Remove the key and add it again.',
      true,
    );
  }
}

export function reEncryptEnvelope(record) {
  const plaintext = decryptSecret(record);
  return encryptSecret(plaintext);
}
