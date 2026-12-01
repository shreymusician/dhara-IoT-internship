// One intern login: when it began, when it ended, and when the app was last used.
import mongoose from 'mongoose';

// Records are deleted automatically after this long.
export const KEEP_DAYS = 180;

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  loginAt: { type: Date, default: Date.now },
  lastSeenAt: { type: Date, default: Date.now },
  // When the login stops working by itself (8 hours, or 30 days with "Remember me").
  expiresAt: { type: Date, required: true },
  // Stays empty if the person just closed the app without logging out.
  logoutAt: { type: Date, default: null },
  endedBy: { type: String, enum: ['', 'logout', 'password', 'password_reset', 'deactivated'], default: '' },
});
schema.index({ user: 1, loginAt: -1 });
schema.index({ loginAt: 1 }, { expireAfterSeconds: KEEP_DAYS * 24 * 60 * 60 });

export const LoginRecord = mongoose.model('LoginRecord', schema);
