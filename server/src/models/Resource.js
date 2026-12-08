// A learning resource filed under a topic: a web link, an uploaded file, or both.
// The bytes of a file live in ResourceFile, so lists of resources stay light.
import mongoose from 'mongoose';
import { TOPICS } from '../topics.js';

const resourceSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    topic: { type: String, enum: TOPICS, required: true },
    link: { type: String, default: '' },
    note: { type: String, default: '' },
    file: {
      name: String,
      kind: String, // PDF, Image, Document, ...
      type: { type: String }, // what the browser is told when it opens the file
      inline: Boolean, // opens in the page (images and PDFs) instead of downloading
      size: Number,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export const Resource = mongoose.model('Resource', resourceSchema);
