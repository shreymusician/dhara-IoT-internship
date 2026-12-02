import mongoose from 'mongoose';
import { PROVIDER_IDS } from '../ai/providers.js';

const messageSchema = new mongoose.Schema(
  {
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'AIConversation', required: true },
    sequence: { type: Number, required: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true, maxlength: 50000 },
    state: { type: String, enum: ['complete', 'partial', 'failed'], default: 'complete' },
    requestId: { type: String, default: '' },
    provider: { type: String, enum: PROVIDER_IDS, default: 'cloudflare' },
    model: { type: String, default: '' },
    usage: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true },
);

messageSchema.index({ conversation: 1, sequence: 1 }, { unique: true });
messageSchema.index(
  { conversation: 1, requestId: 1, role: 1 },
  { unique: true, partialFilterExpression: { requestId: { $type: 'string' } } },
);

export const AIMessage = mongoose.model('AIMessage', messageSchema);
