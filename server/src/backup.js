// Saves an encrypted copy of the database:  npm run backup
// "node server/src/backup.js --local" backs up the practice database even when
// server/.env points elsewhere.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import mongoose from 'mongoose';
import { config } from './config.js';
import { closeDb, connectDb } from './db.js';
import {
  BackupError, backupFileName, checkBackupDir, checkPassphrase, pruneBackups, safeMessage, writeBackup,
} from './utils/backup.js';

let dir;
// Scheduled runs have no window to read, so results are also noted in backup.log.
function report(message, failed = false) {
  (failed ? console.error : console.log)(message);
  if (!dir) return;
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'backup.log'), `${new Date().toISOString()} ${failed ? 'FAILED ' : ''}${message}\n`);
  } catch {
    // The folder itself may be the problem; the console already has the message.
  }
}

try {
  const { values } = parseArgs({ options: { local: { type: 'boolean' } } });
  if (values.local) config.mongoUri = '';
  dir = checkBackupDir(config.backup.dir);
  checkPassphrase(config.backup.passphrase);
  const { keep } = config.backup;
  if (!Number.isInteger(keep) || keep < 1) throw new BackupError('BACKUP_KEEP must be a whole number, 1 or more.');

  const { isLocal } = await connectDb();
  const { db } = mongoose.connection;
  const prefix = `dhara-${isLocal ? 'practice' : 'server'}-${db.databaseName}`;
  const file = path.join(dir, backupFileName(prefix));
  const { collections } = await writeBackup(db, file, config.backup.passphrase);
  const total = collections.reduce((sum, c) => sum + c.count, 0);
  const source = isLocal ? 'the local practice database' : 'the MONGODB_URI database';
  report(`Backed up ${total} records from ${source} "${db.databaseName}" to ${file}`);
  // An empty database must not push real backups out.
  if (total > 0) {
    const removed = pruneBackups(dir, prefix, keep);
    if (removed) report(`Removed ${removed} old backup(s); the newest ${keep} are kept.`);
  }
} catch (error) {
  report(safeMessage(error), true);
  process.exitCode = 1;
} finally {
  await closeDb();
}
