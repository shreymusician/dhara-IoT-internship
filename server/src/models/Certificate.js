// A certificate that staff upload for an intern (a PDF or a picture they made themselves).
// Nothing is generated here. The bytes live in CertificateFile, so lists stay light.
import mongoose from 'mongoose';

const certificateSchema = new mongoose.Schema(
  {
    intern: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    internName: { type: String, required: true },
    title: { type: String, required: true },
    note: { type: String, default: '' },
    // "YYYY-MM-DD".
    issuedOn: { type: String, required: true },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    issuedByName: { type: String, required: true },
    // A reference number, only for telling certificates apart in lists.
    code: { type: String, required: true, unique: true },
    // Empty on certificates made by the earlier automatic version.
    file: {
      name: String,
      kind: String,
      type: { type: String },
      inline: Boolean,
      size: Number,
    },
  },
  { timestamps: true },
);

export const Certificate = mongoose.model('Certificate', certificateSchema);
