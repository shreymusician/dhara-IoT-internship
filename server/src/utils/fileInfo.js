// What the app is told about a stored file (never its bytes).
import { SubmissionFile } from '../models/SubmissionFile.js';

export const fileInfo = (f) => ({
  id: String(f._id),
  name: f.name,
  kind: f.kind,
  size: f.size,
  inline: Boolean(f.inline),
  isImage: f.type?.startsWith('image/') ?? false,
});

// The files one intern handed in for one assignment.
export const submissionFiles = async (assignment, intern) =>
  (await SubmissionFile.find({ assignment, intern }).select('-data').sort({ createdAt: 1 }).lean()).map(fileInfo);
