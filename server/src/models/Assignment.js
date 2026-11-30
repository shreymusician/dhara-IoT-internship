// A task created by an admin and given to one or more interns.
import mongoose from 'mongoose';
import { TOPICS } from '../topics.js';

const assignmentSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    topic: { type: String, enum: TOPICS, required: true },
    description: { type: String, required: true },
    // Stored as "YYYY-MM-DD" text, or "" when there is no due date.
    dueDate: { type: String, default: '' },
    assignedTo: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export const Assignment = mongoose.model('Assignment', assignmentSchema);
