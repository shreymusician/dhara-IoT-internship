import mongoose from 'mongoose';
import { connectDb, closeDb } from './db.js';
import { AIProviderCredential } from './models/AIProviderCredential.js';
import { activeEncryptionKeyVersion, reEncryptEnvelope } from './utils/aiVault.js';

await connectDb();
try {
  const activeVersion = activeEncryptionKeyVersion();
  const records = await AIProviderCredential.find({
    keyVersion: { $ne: activeVersion },
  }).select('+ciphertext +iv +authTag');
  let reEncrypted = 0;
  for (const record of records) {
    const envelope = reEncryptEnvelope(record);
    record.ciphertext = envelope.ciphertext;
    record.iv = envelope.iv;
    record.authTag = envelope.authTag;
    record.keyVersion = envelope.keyVersion;
    await record.save();
    reEncrypted += 1;
  }
  console.log(`Re-encrypted ${reEncrypted} AI credential(s) to ${activeVersion}.`);
} finally {
  await mongoose.disconnect();
  await closeDb();
}
