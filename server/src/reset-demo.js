// Deletes the LOCAL practice database. Atlas data is never touched.
// Stop the app first (Ctrl+C).
import fs from 'node:fs';
import { config } from './config.js';

fs.rmSync(config.localDbDir, { recursive: true, force: true });
console.log('Local practice database cleared. Fresh demo data appears on the next start.');
