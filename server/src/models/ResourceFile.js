// The bytes of a file attached to a resource (kept apart from the resource itself).
import mongoose from 'mongoose';

const resourceFileSchema = new mongoose.Schema({
  resource: { type: mongoose.Schema.Types.ObjectId, ref: 'Resource', required: true, unique: true },
  data: { type: Buffer, required: true, select: false },
});

export const ResourceFile = mongoose.model('ResourceFile', resourceFileSchema);
