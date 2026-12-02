import './env.js'; // must stay first
// Checks backup and restore, using a throw-away database and made-up data only.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import mongoose from 'mongoose';
import { SERVER_DIR } from '../src/config.js';
import { startLocalMongo } from '../src/db.js';
import {
  backupFileName, checkBackupDir, pruneBackups, readBackup, restoreBackup, safeMessage, writeBackup,
} from '../src/utils/backup.js';

const run = promisify(execFile);
const passphrase = 'made-up test passphrase';
const { Int32, Double, Long, Binary, ObjectId } = mongoose.mongo.BSON;
let mongo;
let db;
let dir;

const person = {
  _id: new ObjectId(),
  name: 'Made Up Intern ಧಾರಾ\nsecond line',
  phone: '9000000000',
  born: new Date('2005-01-02T00:00:00Z'),
  photo: new Binary(Buffer.from([1, 2, 3, 255])),
  small: new Int32(5),
  whole: new Double(7),
  big: Long.fromString('9007199254740993'),
};
// The stored bytes, to compare values and their types exactly.
const raw = async () => Buffer.from(await db.collection('people').findOne({}, { raw: true }));

before(async () => {
  mongo = await startLocalMongo();
  await mongoose.connect(mongo.getUri('backup_test'));
  db = mongoose.connection.db;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dhara-backup-test-'));
  await db.collection('people').insertOne({ ...person });
  await db.collection('people').createIndex({ phone: 1 }, { unique: true });
  await db.createCollection('empty');
});

after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

test('a backup is encrypted and restores data, types and indexes exactly', async () => {
  const file = path.join(dir, 'one.dhbak');
  const original = await raw();
  await writeBackup(db, file, passphrase);
  const bytes = fs.readFileSync(file);
  assert.ok(!bytes.includes('9000000000') && !bytes.includes('Made Up Intern'));
  assert.throws(() => readBackup(file, 'some other passphrase'), /wrong passphrase/);
  assert.throws(() => readBackup(file, 'short'), /BACKUP_PASSPHRASE/);

  const damaged = path.join(dir, 'damaged.dhbak');
  const copy = Buffer.from(bytes);
  copy[40] ^= 1;
  fs.writeFileSync(damaged, copy);
  assert.throws(() => readBackup(damaged, passphrase), /damaged/);

  await db.dropDatabase();
  await restoreBackup(db, readBackup(file, passphrase));
  assert.deepEqual(await raw(), original);
  assert.equal(await db.collection('empty').countDocuments(), 0);
  const index = (await db.collection('people').indexes()).find((i) => i.name === 'phone_1');
  assert.equal(index.unique, true);
});

test('restore will not overwrite data without the database name', async () => {
  const file = path.join(dir, 'two.dhbak');
  await writeBackup(db, file, passphrase);
  const backup = readBackup(file, passphrase);
  await db.collection('later').insertOne({ note: 'added after the backup' });

  for (const replace of [undefined, 'wrong_name']) {
    await assert.rejects(restoreBackup(db, backup, { replace }), /--replace backup_test/);
  }
  assert.equal(await db.collection('later').countDocuments(), 1);

  // If the safety copy fails, nothing may be deleted.
  const beforeReplace = async () => { throw new Error('disk full'); };
  await assert.rejects(restoreBackup(db, backup, { replace: 'backup_test', beforeReplace }), /disk full/);
  assert.equal(await db.collection('later').countDocuments(), 1);

  await restoreBackup(db, backup, { replace: 'backup_test' });
  const names = (await db.listCollections().toArray()).map((c) => c.name).sort();
  assert.deepEqual(names, ['empty', 'people']);
});

test('the commands back up, refuse to overwrite, and restore when confirmed', async () => {
  const out = path.join(dir, 'cli');
  // MONGODB_URI is set to the throw-away database, which wins over server/.env.
  const env = {
    ...process.env,
    MONGODB_URI: mongo.getUri('backup_test'),
    BACKUP_DIR: out,
    BACKUP_PASSPHRASE: passphrase,
    BACKUP_KEEP: '2',
  };
  const command = (script, args = [], extra = {}) =>
    run(process.execPath, [fileURLToPath(new URL(`../src/${script}`, import.meta.url)), ...args], { env: { ...env, ...extra } });

  await command('backup.js');
  const [name] = fs.readdirSync(out).filter((f) => f.endsWith('.dhbak'));
  const file = path.join(out, name);
  await db.collection('people').deleteMany({});
  await db.collection('later').insertOne({ n: 1 });

  await assert.rejects(command('restore.js', [file]), (error) => /Nothing was changed/.test(error.stderr));
  assert.equal(await db.collection('later').countDocuments(), 1);
  assert.match((await command('restore.js', [file, '--info'])).stdout, /people: 1/);

  const { stdout } = await command('restore.js', [file, '--replace', 'backup_test']);
  assert.match(stdout, /Restore finished/);
  assert.equal(await db.collection('people').countDocuments(), 1);
  assert.equal(fs.readdirSync(out).filter((f) => f.startsWith('before-restore-')).length, 1);
  assert.match(fs.readFileSync(path.join(out, 'backup.log'), 'utf8'), /Backed up 1 records/);

  await assert.rejects(
    command('backup.js', [], { BACKUP_PASSPHRASE: '' }),
    (error) => /BACKUP_PASSPHRASE/.test(error.stderr),
  );
});

test('backups stay outside the project, old ones are trimmed, addresses are hidden', () => {
  for (const inside of [path.resolve(SERVER_DIR, '..'), path.join(SERVER_DIR, 'backups'), path.resolve(SERVER_DIR, '../..hidden')]) {
    assert.throws(() => checkBackupDir(inside), /outside the project/);
  }
  assert.equal(checkBackupDir(dir), path.resolve(dir));

  const folder = path.join(dir, 'prune');
  fs.mkdirSync(folder);
  const names = [1, 2, 3, 4].map((day) => backupFileName('dhara-server-x', new Date(Date.UTC(2026, 0, day))));
  const others = [backupFileName('dhara-server-x-other'), backupFileName('before-restore-x'), 'dhara-server-x-notes.txt'];
  for (const name of [...names, ...others]) fs.writeFileSync(path.join(folder, name), '');
  assert.equal(pruneBackups(folder, 'dhara-server-x', 2), 2);
  assert.deepEqual(fs.readdirSync(folder).sort(), [...names.slice(2), ...others].sort());

  assert.ok(!safeMessage(new Error('bad mongodb+srv://user:secret@host/db')).includes('secret'));
});
