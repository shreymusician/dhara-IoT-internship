// A short alert for one person, such as "New assignment" or "Your work was reviewed".
// Posts from staff to everyone are Announcements instead; both appear in one list.
import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true },
    message: { type: String, default: '' },
    // The page to open when the alert is tapped, for example "/assignments/abc".
    link: { type: String, default: '/notifications' },
    // The mentor or Cohort Admin whose action caused this alert (so it never arrives anonymously).
    from: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Old alerts clean themselves up after 90 days.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export const Notification = mongoose.model('Notification', notificationSchema);
