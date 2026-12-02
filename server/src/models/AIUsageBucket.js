import mongoose from 'mongoose';
import { PROVIDER_IDS } from '../ai/providers.js';

const bucketSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // "any": the daily limit counts questions, whichever company answers.
    provider: { type: String, enum: [...PROVIDER_IDS, 'any'], required: true },
    day: { type: String, required: true },
    reserved: { type: Number, default: 0 },
  },
  { timestamps: true },
);

bucketSchema.index({ user: 1, provider: 1, day: 1 }, { unique: true });

export const AIUsageBucket = mongoose.model('AIUsageBucket', bucketSchema);
