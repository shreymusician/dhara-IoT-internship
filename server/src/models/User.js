// A person who can log in. Roles, from the top:
//   "admin" (shown as Cohort Admin) -> "mentor" -> "intern"
import mongoose from 'mongoose';

const text = { type: String, default: undefined };

// Answers from the sign-up form. Accounts created by a mentor have no profile.
const profileSchema = new mongoose.Schema(
  {
    phone: text,
    gender: text,
    dateOfBirth: text, // "YYYY-MM-DD"
    pincode: text,
    organisation: text, // mentors
    jobRole: text, // mentors
    city: text,
    state: text,
    education: {
      status: text,
      institution: text,
      grade: text,
      board: text,
      year: text,
      stream: text,
      branch: text,
      semester: text,
      role: text,
      experience: text,
    },
    interests: [String],
    heardFrom: text,
    heardOther: text,
    consentAt: Date,
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    // select: false means the password hash is never returned unless we ask for it.
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['admin', 'mentor', 'intern'], required: true },
    college: { type: String, default: '' },
    batch: { type: String, default: '' },
    profile: { type: profileSchema, default: undefined },
    // The picture is large, so it is only loaded when we ask for it.
    photo: { type: Buffer, select: false },
    hasPhoto: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    // True for someone who signed up and is waiting for a mentor to approve them.
    pending: { type: Boolean, default: false },
    // True when a mentor declined the application. Such accounts also stay "pending",
    // so they never count as interns.
    rejected: { type: Boolean, default: false },
    // When a mentor approved the application (or added the intern). Older accounts have none.
    approvedAt: { type: Date, default: null },
    mustChangePassword: { type: Boolean, default: false },
    // When this person last had the app open.
    lastSeenAt: Date,
    // Everything in the notification list newer than this counts as unread.
    notificationsSeenAt: Date,
    // When staff sent the Dhara Quiz to an applicant.
    quizSentAt: Date,
    // Increasing this number logs the user out everywhere.
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true },
);

// One word that says what this account is allowed to do.
userSchema.methods.status = function status() {
  if (!this.active) return 'deactivated';
  if (this.rejected) return 'rejected';
  return this.pending ? 'pending' : 'approved';
};

// What we are happy to send to the browser.
userSchema.methods.toPublic = function toPublic() {
  const { name, email, role, college, batch, active, mustChangePassword, hasPhoto, createdAt, updatedAt } = this;
  const status = this.status();
  return {
    id: this.id, name, email, role, college, batch, active, status, mustChangePassword, hasPhoto, createdAt,
    updatedAt,
  };
};

// Personal details are added only where a mentor needs to see them.
userSchema.methods.toDetailed = function toDetailed() {
  return { ...this.toPublic(), profile: this.profile ?? null };
};

export const User = mongoose.model('User', userSchema);
