import mongoose from 'mongoose';

const conversationSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, maxlength: 120 },
    mode: { type: String, enum: ['general'], default: 'general' },
    status: { type: String, enum: ['active', 'deleted'], default: 'active' },
    nextSequence: { type: Number, default: 0 },
  },
  { timestamps: true },
);

conversationSchema.index({ owner: 1, updatedAt: -1 });

export const AIConversation = mongoose.model('AIConversation', conversationSchema);
