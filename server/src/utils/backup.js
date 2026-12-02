// Reads and writes encrypted backups of the whole database.
// File layout: "DHARABK1" | salt (16) | iv (12) | encrypted data | check tag (16)
// The data is gzipped text: one header line, then one line per record.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import mongoose from 'mongoose';
import { SERVER_DIR } from '../config.js';

const { EJSON } = mongoose.mongo.BSON;
const MAGIC = Buffer.from('DHARABK1');
const PROJECT_DIR = path.resolve(SERVER_DIR, '..');
export const EXTENSION = '.dhbak';
export const MIN_PASSPHRASE = 12;

// A mistake the person running the command can fix.
export class BackupError extends Error {}

export function checkPassphrase(passphrase) {
  if (!passphrase || passphrase.length < MIN_PASSPHRASE) {
    throw new BackupError(`Set BACKUP_PASSPHRASE (at least ${MIN_PASSPHRASE} characters) in server/.env.`);
  }
}

// Follows links and shortcuts, using the nearest folder that already exists.
function realLocation(target) {
  let existing = path.resolve(target);
  const missing = [];
  while (!fs.existsSync(existing) && path.dirname(existing) !== existing) {
    missing.unshift(path.basename(existing));
    existing = path.dirname(existing);
  }
  return path.join(fs.existsSync(existing) ? fs.realpathSync.native(existing) : existing, ...missing);
}

// The GitHub repository is public, so backups may never be written inside the project.
export function checkBackupDir(dir) {
  const relative = path.relative(realLocation(PROJECT_DIR), realLocation(dir));
  const outside = path.isAbsolute(relative) || relative === '..' || relative.startsWith(`..${path.sep}`);
  if (!outside) throw new BackupError('BACKUP_DIR must be outside the project folder, so backups are never committed.');
  return path.resolve(dir);
}

const deriveKey = (passphrase, salt) =>
  crypto.scryptSync(passphrase, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });

function seal(data, passphrase) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(passphrase, salt), iv);
  cipher.setAAD(MAGIC);
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, body, cipher.getAuthTag()]);
}

function unseal(file, passphrase) {
  if (file.length < 52 || !file.subarray(0, 8).equals(MAGIC)) throw new BackupError('This is not a DHARA backup file.');
  const key = deriveKey(passphrase, file.subarray(8, 24));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, file.subarray(24, 36));
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(file.subarray(-16));
  try {
    return Buffer.concat([decipher.update(file.subarray(36, -16)), decipher.final()]);
  } catch {
    throw new BackupError('Cannot open the backup: wrong passphrase, or the file is damaged.');
  }
}

async function listCollections(db) {
  const all = await db.listCollections().toArray();
  return all.filter((c) => c.type !== 'view' && !c.name.startsWith('system.')).map((c) => c.name).sort();
}

export async function countDocuments(db) {
  const counts = {};
  for (const name of await listCollections(db)) counts[name] = await db.collection(name).countDocuments();
  return counts;
}

export async function writeBackup(db, file, passphrase) {
  checkPassphrase(passphrase);
  const collections = [];
  const records = [];
  for (const name of await listCollections(db)) {
    const indexes = (await db.collection(name).indexes())
      .filter((index) => index.name !== '_id_')
      .map(({ v, ns, ...index }) => index);
    let count = 0;
    // Keep every value's exact database type.
    const cursor = db.collection(name).find({}, { promoteValues: false, promoteLongs: false, bsonRegExp: true });
    for await (const doc of cursor) {
      records.push(Buffer.from(`${EJSON.stringify([name, doc], { relaxed: false })}\n`));
      count += 1;
    }
    collections.push({ name, count, indexes });
  }
  const header = { database: db.databaseName, createdAt: new Date().toISOString(), collections };
  const first = Buffer.from(`${EJSON.stringify(header, { relaxed: true })}\n`);
  const sealed = seal(zlib.gzipSync(Buffer.concat([first, ...records])), passphrase);
  // Write under a temporary name, so a half-written file never looks like a backup.
  const partial = `${file}.partial`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(partial, sealed, { mode: 0o600 });
  fs.renameSync(partial, file);
  return header;
}

// Opens and checks the whole file before anything is changed in a database.
export function readBackup(file, passphrase) {
  checkPassphrase(passphrase);
  if (!fs.existsSync(file)) throw new BackupError(`No such file: ${file}`);
  const text = zlib.gunzipSync(unseal(fs.readFileSync(file), passphrase)).toString('utf8');
  const lines = text.split('\n').filter(Boolean);
  const header = EJSON.parse(lines.shift());
  const documents = new Map(header.collections.map((c) => [c.name, []]));
  for (const line of lines) {
    const [name, doc] = EJSON.parse(line, { relaxed: false });
    documents.get(name).push(doc);
  }
  for (const { name, count } of header.collections) {
    if (documents.get(name).length !== count) throw new BackupError(`The backup is incomplete (${name}).`);
  }
  return { header, documents };
}

// Makes the database match the backup. Existing data is only replaced when
// "replace" is exactly the database's name. beforeReplace runs first in that case.
export async function restoreBackup(db, { header, documents }, { replace, beforeReplace } = {}) {
  const current = await countDocuments(db);
  const total = Object.values(current).reduce((sum, n) => sum + n, 0);
  if (total > 0) {
    if (replace !== db.databaseName) {
      throw new BackupError(
        `The database "${db.databaseName}" already holds ${total} records. Nothing was changed.\n`
          + `To delete them and restore the backup, add: --replace ${db.databaseName}`,
      );
    }
    if (beforeReplace) await beforeReplace();
  }
  for (const name of Object.keys(current)) await db.dropCollection(name);
  for (const { name, indexes } of header.collections) {
    const collection = await db.createCollection(name);
    const docs = documents.get(name);
    for (let i = 0; i < docs.length; i += 500) await collection.insertMany(docs.slice(i, i + 500));
    if (indexes.length) await collection.createIndexes(indexes);
  }
}

export function backupFileName(prefix, date = new Date()) {
  return `${prefix}-${date.toISOString().replace(/[-:]/g, '').replace('.', '-')}${EXTENSION}`;
}

// Deletes the oldest backups with exactly this prefix, keeping the newest "keep".
export function pruneBackups(dir, prefix, keep) {
  const stamp = /^\d{8}T\d{6}-\d{3}Z\.dhbak$/;
  const old = fs.readdirSync(dir)
    .filter((name) => name.startsWith(`${prefix}-`) && stamp.test(name.slice(prefix.length + 1)))
    .sort()
    .reverse()
    .slice(keep);
  for (const name of old) fs.rmSync(path.join(dir, name));
  return old.length;
}

// Error text from the database driver must never show the connection string.
export const safeMessage = (error) =>
  String(error?.message || error).replace(/mongodb(\+srv)?:\/\/\S+/gi, '[connection string hidden]');
