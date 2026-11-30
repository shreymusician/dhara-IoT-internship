// A one-time link that lets a person register as a mentor.
// Only "hashes" (one-way scrambles) of the secrets are stored, never the secrets.
import mongoose from 'mongoose';

const inviteSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    // Set when the link is first opened; only that device may continue.
    deviceHash: { type: String, default: null },
    usedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

// MongoDB deletes old invitations by itself, one day after they expire.
inviteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

export const Invite = mongoose.model('Invite', inviteSchema);
