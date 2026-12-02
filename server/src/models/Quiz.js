// The Dhara Quiz. There is one quiz for the whole internship, designed by the staff.
import mongoose from 'mongoose';

export const questionSchema = new mongoose.Schema(
  {
    category: String, // Aptitude, Technical or DHARA & Environment
    type: String, // "single" choice, "multiple" choice or written "text"
    prompt: String,
    options: [String],
    correct: [Number], // positions of the right options; never sent to applicants
    marks: Number,
  },
  { _id: false },
);

const quizSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'main', unique: true },
    title: String,
    instructions: String,
    minutes: Number,
    shuffle: { type: Boolean, default: true }, // a different order for each attempt
    questions: [questionSchema],
  },
  { timestamps: true },
);

export const Quiz = mongoose.model('Quiz', quizSchema);
