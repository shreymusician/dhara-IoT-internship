// Connects to the database.
//  - MONGODB_URI set   -> MongoDB Atlas (or any MongoDB server)
//  - MONGODB_URI empty -> a private MongoDB that runs on this computer (practice only)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { config } from './config.js';

export const MONGO_VERSION = '8.2.6';

let localServer = null;

export async function startLocalMongo(dbPath) {
  const { MongoMemoryServer } = await import('mongodb-memory-server-core');
  if (dbPath) fs.mkdirSync(dbPath, { recursive: true });
  // The MongoDB program is downloaded once into this folder, then reused.
  return MongoMemoryServer.create({
    binary: { version: MONGO_VERSION, downloadDir: path.join(os.homedir(), '.cache', 'mongodb-binaries') },
    instance: dbPath ? { dbPath, storageEngine: 'wiredTiger' } : {},
  });
}

export async function connectDb() {
  let uri = config.mongoUri;
  const isLocal = !uri;
  if (isLocal) {
    if (config.isProduction) throw new Error('MONGODB_URI is required when NODE_ENV=production.');
    localServer = await startLocalMongo(config.localDbDir);
    uri = localServer.getUri('dhara_iot');
  }
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    // Opening a connection to a distant database takes about half a second, so a
    // few are opened in advance and kept ready for bursts of live updates.
    minPoolSize: 10,
    maxConnecting: 5,
  });
  return { isLocal };
}

export async function closeDb() {
  await mongoose.disconnect();
  // doCleanup: false keeps the practice data on disk.
  if (localServer) await localServer.stop({ doCleanup: false });
  localServer = null;
}
