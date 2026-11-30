// One intern's answer to one assignment, plus the admin's review.
import mongoose from 'mongoose';

const submissionSchema = new mongoose.Schema(
  {
    assignment: { type: mongoose.Schema.Types.ObjectId, ref: 'Assignment', required: true },
    intern: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    answer: { type: String, required: true },
    link: { type: String, default: '' },
    status: { type: String, enum: ['submitted', 'approved', 'needs_changes'], default: 'submitted' },
    feedback: { type: String, default: '' },
    submittedAt: { type: Date, required: true },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Older attempts that were reviewed and then replaced.
    history: [
      {
        _id: false,
        answer: String,
        link: String,
        status: String,
        feedback: String,
        submittedAt: Date,
        reviewedAt: Date,
      },
    ],
  },
  { timestamps: true },
);

// The database itself refuses a second submission for the same intern and assignment.
submissionSchema.index({ assignment: 1, intern: 1 }, { unique: true });

export const Submission = mongoose.model('Submission', submissionSchema);
