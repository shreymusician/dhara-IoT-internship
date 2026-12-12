// A file an intern hands in with their work (a photo of the circuit, code, a report...).
// It belongs to (assignment, intern), so it can be added before the answer is sent.
import mongoose from 'mongoose';

const submissionFileSchema = new mongoose.Schema(
  {
    assignment: { type: mongoose.Schema.Types.ObjectId, ref: 'Assignment', required: true },
    intern: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true },
    kind: String, // PDF, Image, Code, ...
    type: { type: String, required: true }, // what the browser is told when it opens the file
    inline: Boolean, // opens in the page (images and PDFs) instead of downloading
    size: { type: Number, required: true },
    data: { type: Buffer, required: true, select: false },
  },
  { timestamps: true },
);
submissionFileSchema.index({ assignment: 1, intern: 1 });

export const SubmissionFile = mongoose.model('SubmissionFile', submissionFileSchema);
