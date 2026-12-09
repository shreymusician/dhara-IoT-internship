// The bytes of a file attached to a chat message (kept apart from the message itself).
import mongoose from 'mongoose';

const chatFileSchema = new mongoose.Schema({
  message: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatMessage', required: true, unique: true },
  data: { type: Buffer, required: true, select: false },
});

export const ChatFile = mongoose.model('ChatFile', chatFileSchema);
