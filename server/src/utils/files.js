// Which files may be attached to a learning resource, and how they are checked.
// The browser's own claim about a file's type is never trusted: the type comes from the
// file's ending, and the first bytes must match it. Pages that could run scripts (HTML,
// SVG, JavaScript) are not allowed at all.
import { HttpError } from './http.js';

export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB each
export const MAX_LIBRARY_BYTES = 300 * 1024 * 1024; // all files together

const starts = (bytes) => (buffer) => bytes.every((b, i) => buffer[i] === b);
const PDF = starts([0x25, 0x50, 0x44, 0x46]); // %PDF
const PNG = starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPG = starts([0xff, 0xd8, 0xff]);
const GIF = starts([0x47, 0x49, 0x46, 0x38]); // GIF8
const ZIP = starts([0x50, 0x4b, 0x03, 0x04]); // also .docx, .xlsx, .pptx
const OLE = starts([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); // old .doc, .xls, .ppt
const WEBP = (b) => starts([0x52, 0x49, 0x46, 0x46])(b) && b.subarray(8, 12).toString('latin1') === 'WEBP';
// Plain text has no signature; it just must not contain binary zeros.
const TEXT = (b) => !b.subarray(0, 4096).includes(0);
// Program code is sent as plain text and always downloads; it never runs in the browser.
const CODE = ['Code', 'text/plain; charset=utf-8', false, TEXT];

// ending -> [what it is, type sent to the browser, can open in the page, signature check]
const TYPES = {
  pdf: ['PDF', 'application/pdf', true, PDF],
  png: ['Image', 'image/png', true, PNG],
  jpg: ['Image', 'image/jpeg', true, JPG],
  jpeg: ['Image', 'image/jpeg', true, JPG],
  gif: ['Image', 'image/gif', true, GIF],
  webp: ['Image', 'image/webp', true, WEBP],
  doc: ['Document', 'application/msword', false, OLE],
  docx: ['Document', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', false, ZIP],
  xls: ['Spreadsheet', 'application/vnd.ms-excel', false, OLE],
  xlsx: ['Spreadsheet', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', false, ZIP],
  ppt: ['Slides', 'application/vnd.ms-powerpoint', false, OLE],
  pptx: ['Slides', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', false, ZIP],
  txt: ['Text', 'text/plain; charset=utf-8', false, TEXT],
  csv: ['Spreadsheet', 'text/csv; charset=utf-8', false, TEXT],
  zip: ['Archive', 'application/zip', false, ZIP],
  ino: CODE,
  cpp: CODE,
  h: CODE,
  py: CODE,
};

export const ALLOWED_ENDINGS = Object.keys(TYPES);

// A safe file name: no folders, no odd characters, never empty.
export function cleanName(raw) {
  const name = String(raw ?? '')
    .split(/[\\/]/)
    .pop()
    .replace(/[\u0000-\u001f\u007f"<>:*?|]/g, '')
    .trim()
    .slice(-120);
  return name || 'file';
}

// Returns { name, ending, kind, type, inline } or throws a friendly error.
export function inspect(rawName, buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new HttpError(400, 'Please choose a file.');
  if (buffer.length > MAX_FILE_BYTES) throw new HttpError(413, 'That file is too big. The limit is 10 MB.');
  const name = cleanName(rawName);
  const ending = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  const rule = TYPES[ending];
  if (!rule) {
    throw new HttpError(400, `That kind of file is not allowed. Use: ${ALLOWED_ENDINGS.join(', ')}.`);
  }
  const [kind, type, inline, matches] = rule;
  if (!matches(buffer)) throw new HttpError(400, `That file does not look like a real .${ending} file.`);
  return { name, ending, kind, type, inline };
}

// The Content-Disposition header, safe for any file name.
export function disposition(mode, name) {
  const plain = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${mode}; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
