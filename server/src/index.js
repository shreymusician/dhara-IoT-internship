// The starting point: connect to the database, then listen for requests.
import { createApp } from './app.js';
import { config } from './config.js';
import { closeDb, connectDb } from './db.js';
import { attachLive } from './live.js';
import { ensureAdmin, seedDemoData } from './seed.js';

const { isLocal } = await connectDb();
console.log(isLocal ? 'Using the local practice database.' : 'Connected to your MongoDB database.');

if (isLocal && !config.admin.email) {
  if (await seedDemoData()) console.log('Added made-up demo data. Logins are listed in server/src/seed.js');
} else {
  await ensureAdmin();
}

// While developing, only this computer can reach the server.
const host = config.isProduction ? '0.0.0.0' : '127.0.0.1';
const server = createApp().listen(config.port, host, (error) => {
  if (error) throw error;
  console.log(`API ready on http://localhost:${config.port}`);
});

// WebSocket for live updates, on the same address as the API.
const closeLive = attachLive(server);

async function shutdown() {
  closeLive();
  server.close();
  await closeDb();
  process.exit(0);
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
