// Shared by everything that accepts uploaded files (learning resources and assignments).
import express from 'express';
import { AssignmentFile } from '../models/AssignmentFile.js';
import { Certificate } from '../models/Certificate.js';
import { Resource } from '../models/Resource.js';
import { SubmissionFile } from '../models/SubmissionFile.js';
import { MAX_FILE_BYTES, MAX_LIBRARY_BYTES, disposition } from './files.js';
import { HttpError } from './http.js';

// Reads the request body as raw bytes. Put it AFTER the checks on who may upload, so
// strangers cannot make the server swallow big uploads.
export const receive = (req, res, next) =>
  express.raw({ type: () => true, limit: MAX_FILE_BYTES })(req, res, (error) =>
    next(error?.status === 413 ? new HttpError(413, 'That file is too big. The limit is 10 MB.') : error),
  );

// The title, topic, note and file name travel in the "X-Resource" header as URL-encoded JSON.
export function uploadDetails(req) {
  try {
    const details = JSON.parse(decodeURIComponent(req.get('x-resource') ?? ''));
    if (details && typeof details === 'object') return details;
  } catch {
    // fall through to the friendly error
  }
  throw new HttpError(400, 'Please fill in the details and choose a file.');
}

const sum = async (Model, field) => {
  const [{ total = 0 } = {}] = await Model.aggregate([{ $group: { _id: null, total: { $sum: field } } }]);
  return total;
};

// Refuses an upload when all stored files together would pass the limit.
export async function ensureRoom(extraBytes) {
  const used =
    (await sum(Resource, '$file.size')) + (await sum(AssignmentFile, '$size')) + (await sum(Certificate, '$file.size')) +
    (await sum(SubmissionFile, '$size'));
  if (used + extraBytes > MAX_LIBRARY_BYTES) {
    throw new HttpError(507, 'The file storage is full. Please delete some old files first.');
  }
}

// Opens or downloads a stored file. Pictures and PDFs open in the page; everything else
// downloads. The browser is told not to guess the type, so a file can never turn into a web page.
export function sendFile(res, { name, type, inline }, data, download) {
  res
    .set({
      'Content-Type': type,
      'Content-Disposition': disposition(inline && !download ? 'inline' : 'attachment', name),
      'Content-Length': data.length,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-cache',
    })
    .send(data);
}
