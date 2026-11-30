// A learning link (tutorial, datasheet, simulator...) filed under a topic.
import mongoose from 'mongoose';
import { TOPICS } from '../topics.js';

const resourceSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    topic: { type: String, enum: TOPICS, required: true },
    link: { type: String, required: true },
    note: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export const Resource = mongoose.model('Resource', resourceSchema);
