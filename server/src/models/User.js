// A person who can log in: either an admin (mentor) or an intern.
import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    // select: false means the password hash is never returned unless we ask for it.
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['admin', 'intern'], required: true },
    college: { type: String, default: '' },
    batch: { type: String, default: '' },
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
  const { name, email, role, college, batch, active, mustChangePassword, createdAt } = this;
  return { id: this.id, name, email, role, college, batch, active, mustChangePassword, createdAt };
};

export const User = mongoose.model('User', userSchema);
