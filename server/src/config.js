// All settings are read here, so the rest of the code never touches process.env.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const envFile = path.join(SERVER_DIR, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const isProduction = process.env.NODE_ENV === 'production';

// While developing we create a random secret once and keep it in a local file,
// so you stay logged in after restarting the server.
function loadJwtSecret() {
  if (process.env.JWT_SECRET) {
    if (process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters.');
    return process.env.JWT_SECRET;
  }
  if (isProduction) throw new Error('JWT_SECRET is required when NODE_ENV=production.');
  const file = path.join(SERVER_DIR, '.local-secret');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(48).toString('hex'));
  return fs.readFileSync(file, 'utf8').trim();
}

export const config = {
  isProduction,
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGODB_URI || '',
  jwtSecret: loadJwtSecret(),
  ai: {
    enabled: process.env.AI_ENABLED === 'true',
    encryptionKey: process.env.AI_ENCRYPTION_KEY || '',
    encryptionKeyVersion: process.env.AI_ENCRYPTION_KEY_VERSION || 'v1',
    oldEncryptionKeys: process.env.AI_ENCRYPTION_OLD_KEYS || '',
    cloudflareAccountId: process.env.CLOUDFLARE_ACCOUNT_ID || '',
    cloudflareModel: process.env.CLOUDFLARE_MODEL || '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    dailyLimit: Number(process.env.AI_DAILY_LIMIT) || 20,
  },
  // Push notifications (shown even when the app is closed). Empty keys turn push off;
  // the in-app list and sound still work.
  push: {
    publicKey: process.env.VAPID_PUBLIC_KEY || '',
    privateKey: process.env.VAPID_PRIVATE_KEY || '',
    // Push services want a contact address for the sender. Set your own if you like.
    subject: process.env.VAPID_SUBJECT || 'mailto:push@dhara.example',
  },
  // Cloudflare Turnstile "are you a person?" check on sign-up and log-in. Empty keys turn it off.
  turnstile: {
    siteKey: process.env.TURNSTILE_SITE_KEY || '',
    secretKey: process.env.TURNSTILE_SECRET_KEY || '',
  },
  timezone: process.env.APP_TIMEZONE || 'Asia/Kolkata',
  admin: {
    name: process.env.ADMIN_NAME || 'DHARA Admin',
    email: process.env.ADMIN_EMAIL || '',
    password: process.env.ADMIN_PASSWORD || '',
  },
  backup: {
    passphrase: process.env.BACKUP_PASSPHRASE || '',
    // By default a "dhara_backups" folder next to the project folder.
    dir: process.env.BACKUP_DIR || path.resolve(SERVER_DIR, '../../dhara_backups'),
    keep: Number(process.env.BACKUP_KEEP || 14),
  },
  pincodeApi: 'https://api.postalpincode.in/pincode/',
  localDbDir: path.join(SERVER_DIR, '.local-db'),
  clientDist: path.resolve(SERVER_DIR, '../client/dist'),
};
