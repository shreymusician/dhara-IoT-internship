// The bytes of an uploaded certificate (kept apart from the certificate itself).
import mongoose from 'mongoose';

const certificateFileSchema = new mongoose.Schema({
  certificate: { type: mongoose.Schema.Types.ObjectId, ref: 'Certificate', required: true, unique: true },
  data: { type: Buffer, required: true, select: false },
});

export const CertificateFile = mongoose.model('CertificateFile', certificateFileSchema);
