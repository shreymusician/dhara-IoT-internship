// Puts a backup back into the database. Stop the app first.
//   node server/src/restore.js <file> --info                 only show what is inside
//   node server/src/restore.js <file>                        restore into an empty database
//   node server/src/restore.js <file> --replace <database>   delete current data, then restore
// Add --local to use the practice database even when server/.env points elsewhere.
import path from 'node:path';
import { parseArgs } from 'node:util';
import mongoose from 'mongoose';
import { config } from './config.js';
import { closeDb, connectDb } from './db.js';
import {
  BackupError, backupFileName, checkBackupDir, readBackup, restoreBackup, safeMessage, writeBackup,
} from './utils/backup.js';

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { local: { type: 'boolean' }, info: { type: 'boolean' }, replace: { type: 'string' } },
  });
  if (positionals.length !== 1) {
    throw new BackupError('Usage: node server/src/restore.js <backup file> [--info] [--local] [--replace <database>]');
  }
  const file = path.resolve(positionals[0]);
  const { passphrase } = config.backup;
  const backup = readBackup(file, passphrase);
  console.log(`Backup of "${backup.header.database}" made ${backup.header.createdAt}:`);
  for (const { name, count } of backup.header.collections) console.log(`  ${name}: ${count}`);

  if (!values.info) {
    if (values.local) config.mongoUri = '';
    const { isLocal } = await connectDb();
    const { db } = mongoose.connection;
    const target = isLocal ? 'the local practice database' : 'the MONGODB_URI database';
    console.log(`Restoring into ${target} "${db.databaseName}"...`);
    await restoreBackup(db, backup, {
      replace: values.replace,
      beforeReplace: async () => {
        const safety = path.join(checkBackupDir(config.backup.dir), backupFileName(`before-restore-${db.databaseName}`));
        await writeBackup(db, safety, passphrase);
        console.log(`The current data was first saved to ${safety}`);
      },
    });
    console.log('Restore finished.');
  }
} catch (error) {
  console.error(safeMessage(error));
  process.exitCode = 1;
} finally {
  await closeDb();
}
