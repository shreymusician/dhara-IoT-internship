// A file attached to an assignment (instructions, a circuit picture, a datasheet...).
import mongoose from 'mongoose';

const assignmentFileSchema = new mongoose.Schema(
  {
    assignment: { type: mongoose.Schema.Types.ObjectId, ref: 'Assignment', required: true, index: true },
    name: { type: String, required: true },
    kind: String, // PDF, Image, Document, ...
    type: { type: String, required: true }, // what the browser is told when it opens the file
    inline: Boolean, // opens in the page (images and PDFs) instead of downloading
    size: { type: Number, required: true },
    data: { type: Buffer, required: true, select: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export const AssignmentFile = mongoose.model('AssignmentFile', assignmentFileSchema);
