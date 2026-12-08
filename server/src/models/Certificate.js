// A completion certificate that staff issue to an intern. The name is copied onto it when it
// is issued, so it still reads correctly if the intern's profile changes later. Anyone holding
// the code can check it is genuine on the public verify page.
import mongoose from 'mongoose';

const certificateSchema = new mongoose.Schema(
  {
    intern: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    internName: { type: String, required: true },
    title: { type: String, required: true },
    // A line about what the intern did, printed under their name.
    citation: { type: String, default: '' },
    // "YYYY-MM-DD".
    issuedOn: { type: String, required: true },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    issuedByName: { type: String, required: true },
    code: { type: String, required: true, unique: true },
  },
  { timestamps: true },
);

export const Certificate = mongoose.model('Certificate', certificateSchema);
