import mongoose from 'mongoose';
import { PROVIDER_IDS } from '../ai/providers.js';

const preferenceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    provider: { type: String, enum: PROVIDER_IDS, default: 'cloudflare' },
    model: { type: String, default: '' },
    noticeVersion: { type: String, default: '' },
    acceptedAt: Date,
  },
  { timestamps: true },
);

export const AIUserPreference = mongoose.model('AIUserPreference', preferenceSchema);
