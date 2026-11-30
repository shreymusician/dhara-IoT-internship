// One class or meeting, and who attended it.
import mongoose from 'mongoose';

export const ATTENDANCE = ['present', 'late', 'absent'];

const sessionSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    date: { type: String, required: true }, // "YYYY-MM-DD"
    records: [
      {
        _id: false,
        intern: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        status: { type: String, enum: ATTENDANCE, required: true },
      },
    ],
  },
  { timestamps: true },
);

export const Session = mongoose.model('Session', sessionSchema);
