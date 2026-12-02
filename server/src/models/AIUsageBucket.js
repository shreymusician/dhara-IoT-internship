import mongoose from 'mongoose';

const bucketSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    provider: { type: String, enum: ['cloudflare'], required: true },
    day: { type: String, required: true },
    reserved: { type: Number, default: 0 },
  },
  { timestamps: true },
);

bucketSchema.index({ user: 1, provider: 1, day: 1 }, { unique: true });

export const AIUsageBucket = mongoose.model('AIUsageBucket', bucketSchema);
