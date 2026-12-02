import mongoose from 'mongoose';
import { PROVIDER_IDS } from '../ai/providers.js';

const preferenceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    // A model the person pinned to be tried first. Empty means fully automatic.
    provider: { type: String, enum: [...PROVIDER_IDS, null], default: null },
    model: { type: String, default: '' },
    noticeVersion: { type: String, default: '' },
    acceptedAt: Date,
  },
  { timestamps: true },
);

export const AIUserPreference = mongoose.model('AIUserPreference', preferenceSchema);
