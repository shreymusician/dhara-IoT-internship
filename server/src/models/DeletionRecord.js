// Who permanently deleted which intern, and when. Only the Cohort Admin sees it.
// It keeps names and nothing else about the person who was removed.
import mongoose from 'mongoose';

// Records are deleted automatically after this long.
export const KEEP_DAYS = 365;

const schema = new mongoose.Schema({
  // The removed account's id, so one deletion is never listed twice.
  intern: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
  internName: { type: String, required: true },
  byName: { type: String, required: true },
  byRole: { type: String, enum: ['admin', 'mentor'], required: true },
  deletedAt: { type: Date, default: Date.now },
});
schema.index({ deletedAt: 1 }, { expireAfterSeconds: KEEP_DAYS * 24 * 60 * 60 });

export const DeletionRecord = mongoose.model('DeletionRecord', schema);
