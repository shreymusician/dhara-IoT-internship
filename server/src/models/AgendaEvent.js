// A private entry on someone's Agenda calendar: a meeting, reminder or personal deadline.
import mongoose from 'mongoose';

export const AGENDA_KINDS = ['event', 'meeting', 'deadline', 'reminder'];

const agendaEventSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true },
    kind: { type: String, enum: AGENDA_KINDS, default: 'event' },
    // "YYYY-MM-DD", plus an optional "HH:MM" start time ('' means all day).
    date: { type: String, required: true },
    time: { type: String, default: '' },
    note: { type: String, default: '' },
    done: { type: Boolean, default: false },
  },
  { timestamps: true },
);
agendaEventSchema.index({ owner: 1, date: 1 });

export const AgendaEvent = mongoose.model('AgendaEvent', agendaEventSchema);
