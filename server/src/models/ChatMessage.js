// One post in the group chat: plain text, an attached file, or a poll.
// A file's bytes live in ChatFile, so loading the chat stays light.
import mongoose from 'mongoose';

const optionSchema = new mongoose.Schema(
  { text: { type: String, required: true }, voters: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }] },
  { _id: false },
);

const chatMessageSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Copied when posted, so the message still reads correctly if the profile changes later.
    authorName: { type: String, required: true },
    authorRole: { type: String, required: true },
    text: { type: String, default: '' },
    file: {
      name: String,
      kind: String,
      type: { type: String },
      inline: Boolean,
      size: Number,
    },
    poll: {
      question: String,
      multiple: Boolean,
      closed: Boolean,
      options: [optionSchema],
    },
    pinned: { type: Boolean, default: false },
  },
  { timestamps: true },
);
chatMessageSchema.index({ createdAt: -1 });

export const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);
