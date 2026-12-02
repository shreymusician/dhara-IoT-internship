import mongoose from 'mongoose';
import { PROVIDER_IDS } from '../ai/providers.js';

const credentialSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    provider: { type: String, enum: PROVIDER_IDS, required: true },
    ciphertext: { type: String, required: true, select: false },
    iv: { type: String, required: true, select: false },
    authTag: { type: String, required: true, select: false },
    keyVersion: { type: String, required: true, default: 'v1' },
    accountId: { type: String, default: '' },
    // The chat models this key can use, filled in by "Test connection".
    models: [String],
    fingerprint: { type: String, required: true },
    status: { type: String, enum: ['untested', 'valid', 'invalid', 'revoked', 'unavailable'], default: 'untested' },
    credentialVersion: { type: Number, default: 1 },
    testedAt: Date,
  },
  { timestamps: true },
);

credentialSchema.index({ user: 1, provider: 1 }, { unique: true });

export const AIProviderCredential = mongoose.model('AIProviderCredential', credentialSchema);
