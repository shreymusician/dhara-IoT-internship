// One try at the quiz. It keeps its own copy of the questions, so editing the
// quiz never changes a test that someone is taking or has already taken.
import mongoose from 'mongoose';
import { questionSchema } from './Quiz.js';

const attemptSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    number: { type: Number, required: true }, // 1 or 2
    title: String,
    questions: [questionSchema],
    // By question position: { "0": [1], "1": [0, 2], "2": "written answer" }
    answers: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    // Marks given by staff for written answers, by question position.
    marks: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    deadline: { type: Date, required: true },
    submittedAt: { type: Date, default: null },
    endedBy: { type: String, enum: ['', 'applicant', 'time', 'violations'], default: '' },
    // "key" comes from the browser, so a report that is sent again is counted once.
    violations: [{ _id: false, type: { type: String }, at: Date, key: String }],
  },
  { timestamps: true, minimize: false },
);
// Stops two clicks on "Start" from creating two attempts with the same number.
attemptSchema.index({ user: 1, number: 1 }, { unique: true });

export const QuizAttempt = mongoose.model('QuizAttempt', attemptSchema);
