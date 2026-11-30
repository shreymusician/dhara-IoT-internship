// A person who can log in: either an admin (mentor) or an intern.
import mongoose from 'mongoose';

const text = { type: String, default: undefined };

// Answers from the sign-up form. Accounts created by a mentor have no profile.
const profileSchema = new mongoose.Schema(
  {
    phone: text,
    gender: text,
    dateOfBirth: text, // "YYYY-MM-DD"
    pincode: text,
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
    role: { type: String, enum: ['admin', 'intern'], required: true },
    college: { type: String, default: '' },
    batch: { type: String, default: '' },
    profile: { type: profileSchema, default: undefined },
    // The picture is large, so it is only loaded when we ask for it.
    photo: { type: Buffer, select: false },
    hasPhoto: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    // True for someone who signed up and is waiting for a mentor to approve them.
    pending: { type: Boolean, default: false },
    mustChangePassword: { type: Boolean, default: false },
    // Increasing this number logs the user out everywhere.
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true },
);

// What we are happy to send to the browser.
userSchema.methods.toPublic = function toPublic() {
  const { name, email, role, college, batch, active, mustChangePassword, hasPhoto, createdAt } = this;
  return { id: this.id, name, email, role, college, batch, active, mustChangePassword, hasPhoto, createdAt };
};

// Personal details are added only where a mentor needs to see them.
userSchema.methods.toDetailed = function toDetailed() {
  return { ...this.toPublic(), profile: this.profile ?? null };
};

export const User = mongoose.model('User', userSchema);
