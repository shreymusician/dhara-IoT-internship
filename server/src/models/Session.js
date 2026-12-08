// One class or meeting: when it is, how to join, and who attended it.
import mongoose from 'mongoose';

export const ATTENDANCE = ['present', 'late', 'absent'];

const sessionSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    date: { type: String, required: true }, // "YYYY-MM-DD"
    time: { type: String, default: '' }, // "HH:MM", or '' when no time was given
    link: { type: String, default: '' }, // the video-call address
    note: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    // The short-lived check-in link staff share in the meeting chat once it is over.
    // Only a fingerprint of the secret is kept, so a database leak cannot reveal live links.
    checkIn: {
      hash: { type: String, index: true, sparse: true },
      expiresAt: Date,
      // true once interns who did not check in have been marked absent
      settled: { type: Boolean, default: false },
    },
    records: [
      {
        _id: false,
        intern: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        status: { type: String, enum: ATTENDANCE, required: true },
        // Filled in when the intern checks in through the link.
        checkedInAt: Date,
        rating: { type: Number, min: 1, max: 5 },
        feedback: { type: String, default: '' },
      },
    ],
  },
  { timestamps: true },
);

export const Session = mongoose.model('Session', sessionSchema);
