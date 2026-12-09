import './env.js'; // must stay first
// Automatic checks of the main flows. Run with: npm test
// Uses a throw-away database, so your real and practice data are not touched.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import http from 'node:http';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { startLocalMongo } from '../src/db.js';
import { Invite } from '../src/models/Invite.js';
import { Submission } from '../src/models/Submission.js';
import { AssignmentFile } from '../src/models/AssignmentFile.js';
import { ResourceFile } from '../src/models/ResourceFile.js';
import { User } from '../src/models/User.js';
import { WebSocket } from 'ws';
import { attachLive } from '../src/live.js';
import { hashPassword } from '../src/utils/passwords.js';
import { Notification } from '../src/models/Notification.js';
import { QuizAttempt } from '../src/models/QuizAttempt.js';
import { LoginRecord } from '../src/models/LoginRecord.js';
import { AIConversation } from '../src/models/AIConversation.js';
import { AIMessage } from '../src/models/AIMessage.js';
import { Assignment } from '../src/models/Assignment.js';
import { CertificateFile } from '../src/models/CertificateFile.js';
import { ChatFile } from '../src/models/ChatFile.js';
import { Session } from '../src/models/Session.js';
import { DEMO, seedDemoData } from '../src/seed.js';
import { daysUntil, today } from '../src/utils/progress.js';
import { countsPerCategory, makeQuestions } from '../src/utils/quiz.js';
import { POOL } from '../src/quizPool/index.js';

let mongo;
let server;
let closeLive;
let base;

// A tiny "browser" that remembers its cookies.
function client() {
  const jar = new Map();
  return async (method, url, body) => {
    const cookie = [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    for (const set of res.headers.getSetCookie()) {
      const [pair] = set.split(';');
      const [name, value] = pair.split('=');
      // An empty value means "delete this cookie".
      if (value) jar.set(name, value);
      else jar.delete(name);
    }
    // AI replies arrive as a stream of text instead of JSON.
    const streamed = res.headers.get('content-type')?.startsWith('text/event-stream');
    return { status: res.status, body: streamed ? await res.text() : await res.json() };
  };
}

const admin = client();
const intern = client();
const other = client();
const newPassword = 'My-New-Pass-97531';
let internId;
let tempPassword;
let assignmentId;
let submissionId;

before(async () => {
  mongo = await startLocalMongo();
  await mongoose.connect(mongo.getUri('test'));
  await Promise.all([User.init(), Submission.init(), QuizAttempt.init()]);
  await seedDemoData();
  server = createApp().listen(0, '127.0.0.1');
  closeLive = attachLive(server);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  closeLive?.();
  server?.close();
  await mongoose.disconnect();
  await mongo?.stop();
});

test('visitors who are not logged in are blocked', async () => {
  for (const url of ['/interns', '/assignments', '/submissions', '/dashboard']) {
    assert.equal((await client()('GET', url)).status, 401, url);
  }
});

test('wrong password and injection tricks are rejected', async () => {
  const wrong = await client()('POST', '/auth/login', { email: DEMO.admin.email, password: 'nope' });
  assert.equal(wrong.status, 401);
  const trick = await client()('POST', '/auth/login', { email: { $ne: null }, password: { $ne: null } });
  assert.equal(trick.status, 400);
});

test('remember me extends the login cookie to 30 days', async () => {
  const checkCookie = async (rememberMe) => {
    const response = await fetch(base + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...DEMO.admin, rememberMe }),
    });
    assert.equal(response.status, 200);
    return response.headers.getSetCookie().find((cookie) => cookie.startsWith('dhara_session='));
  };
  const standardCookie = await checkCookie(false);
  const rememberedCookie = await checkCookie(true);
  assert.match(standardCookie, /Max-Age=28800/i);
  assert.match(rememberedCookie, /Max-Age=2592000/i);
});

test('admin logs in and adds an intern', async () => {
  const login = await admin('POST', '/auth/login', DEMO.admin);
  assert.equal(login.status, 200);
  assert.equal(login.body.user.passwordHash, undefined);

  const details = { name: 'Test Intern', email: 'test@dhara.test' };
  const added = await admin('POST', '/interns', details);
  assert.equal(added.status, 201);
  ({ tempPassword } = added.body);
  internId = added.body.intern.id;
  assert.equal((await admin('POST', '/interns', details)).status, 409);
});

test('admin creates an assignment; bad input is rejected', async () => {
  const good = {
    title: 'Wi-Fi scan',
    topic: 'Wireless Communication',
    description: 'List nearby networks.',
    assignedTo: [internId],
  };
  assert.equal((await admin('POST', '/assignments', { ...good, assignedTo: [] })).status, 400);
  assert.equal((await admin('POST', '/assignments', { ...good, topic: 'Other' })).status, 400);
  assert.equal((await admin('POST', '/assignments', { ...good, dueDate: '2030-02-30' })).status, 400);
  const created = await admin('POST', '/assignments', good);
  assert.equal(created.status, 201);
  assignmentId = created.body.assignment.id;
});

test('new intern must change the temporary password first', async () => {
  const login = await intern('POST', '/auth/login', { email: 'test@dhara.test', password: tempPassword });
  assert.equal(login.body.user.mustChangePassword, true);
  assert.equal((await intern('GET', '/assignments')).status, 403);
  const changed = await intern('POST', '/auth/password', { currentPassword: tempPassword, newPassword });
  assert.equal(changed.status, 200);
  assert.equal((await intern('GET', '/assignments')).body.assignments.length, 1);
});

test('interns cannot use admin features or see others’ work', async () => {
  assert.equal((await intern('GET', '/interns')).status, 403);
  assert.equal((await intern('GET', '/submissions')).status, 403);
  assert.equal((await intern('POST', '/assignments', {})).status, 403);
  await other('POST', '/auth/login', { email: DEMO.interns[0].email, password: DEMO.internPassword });
  assert.equal((await other('GET', `/assignments/${assignmentId}`)).status, 404);
  assert.equal((await other('PUT', `/assignments/${assignmentId}/submission`, { answer: 'x' })).status, 404);
});

test('submit, ask for changes, resubmit, approve, see progress', async () => {
  const url = `/assignments/${assignmentId}/submission`;
  assert.equal((await intern('PUT', url, { answer: 'x', link: 'javascript:alert(1)' })).status, 400);
  const first = await intern('PUT', url, { answer: 'First try', link: 'https://example.com/code' });
  assert.equal(first.status, 201);
  submissionId = first.body.submission._id;

  const review = (body) => admin('PATCH', `/submissions/${submissionId}/review`, body);
  const seen = first.body.submission.submittedAt;
  assert.equal((await review({ status: 'needs_changes', submittedAt: seen })).status, 400);
  assert.equal((await review({ status: 'needs_changes', feedback: 'Add RSSI', submittedAt: seen })).status, 200);

  const second = await intern('PUT', url, { answer: 'Second try with RSSI' });
  assert.equal(second.body.submission.history.length, 1);
  // Approving an out-of-date version is refused.
  assert.equal((await review({ status: 'approved', submittedAt: seen })).status, 409);
  const latest = second.body.submission.submittedAt;
  assert.equal((await review({ status: 'approved', feedback: 'Great', submittedAt: latest })).status, 200);
  assert.equal((await intern('PUT', url, { answer: 'late edit' })).status, 409);

  const mine = await intern('GET', '/dashboard');
  assert.equal(mine.body.overall.percent, 100);
  assert.equal(mine.body.interns, undefined);
  const all = await admin('GET', '/dashboard');
  assert.equal(all.body.interns.find((i) => i.id === internId).progress.approved, 1);
});

test('past due date shows as overdue', async () => {
  const created = await admin('POST', '/assignments', {
    title: 'Old task',
    topic: 'Dashboards',
    description: 'Past due.',
    dueDate: '2000-01-01',
    assignedTo: [internId],
  });
  assert.equal(created.status, 201);
  assert.equal((await intern('GET', '/dashboard')).body.overall.overdue, 1);
});

test('deactivating an intern logs them out', async () => {
  assert.equal((await admin('PATCH', `/interns/${internId}/active`, { active: false })).status, 200);
  assert.equal((await intern('GET', '/assignments')).status, 401);
  // They can still log in, but only to see that the account is deactivated.
  const again = client();
  const login = await again('POST', '/auth/login', { email: 'test@dhara.test', password: newPassword });
  assert.equal(login.body.user.status, 'deactivated');
  assert.equal((await again('GET', '/assignments')).status, 403);
});

// A complete, made-up sign-up form.
const signupForm = (changes = {}) => ({
  name: 'New Joiner',
  email: 'joiner@dhara.test',
  phone: '0000000000',
  gender: 'Female',
  dateOfBirth: '2005-06-15',
  pincode: '110001',
  city: 'Sample City',
  state: 'Sample State',
  education: { status: 'Degree', institution: 'Sample College A', branch: 'ECE', semester: '5' },
  consent: true,
  password: newPassword,
  ...changes,
});
// The smallest thing that looks like a JPEG file.
const tinyPhoto = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64')}`;

test('sign-up form rejects missing or wrong answers', async () => {
  const bad = [
    { consent: false },
    { consent: 'true' },
    { phone: '123' },
    { phone: '00000000000' },
    { phone: '+91 00000 00000' },
    { phone: 'call me maybe' },
    { dateOfBirth: '' },
    { dateOfBirth: '2099-01-01' },
    { city: '' },
    { pincode: '' },
    { pincode: '012345' },
    { pincode: '12345' },
    { state: '' },
    { gender: '' },
    { gender: 'Other' },
    { heardFrom: 'Radio' },
    { interests: ['Cooking'] },
    { education: { status: 'Wizard' } },
    { education: { status: 'Degree', institution: 'X', branch: 'ECE' } },
    { education: { status: 'School' } },
    { photo: 'data:image/svg+xml;base64,PHN2Zz4=' },
    { photo: `data:image/jpeg;base64,${Buffer.from('not a picture').toString('base64')}` },
    { photo: `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(160 * 1024)]).toString('base64')}` },
  ];
  const visitor = client();
  for (const change of bad) {
    const res = await visitor('POST', '/auth/signup', signupForm(change));
    assert.equal(res.status, 400, JSON.stringify(change).slice(0, 80));
  }
  assert.equal(await User.countDocuments({ email: 'joiner@dhara.test' }), 0);
  assert.equal((await visitor('GET', '/signup-options')).status, 200);
});

test('pincode lookup fills city and state', async () => {
  // A pretend pincode service, so the test needs no internet.
  const asked = [];
  const fake = http.createServer((req, res) => {
    asked.push(req.url);
    if (req.url === '/500000') return res.writeHead(500).end();
    const found = req.url === '/110001';
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify([{ PostOffice: found ? [{ District: 'Sample District', State: 'Sample State' }] : null }]));
  });
  await new Promise((resolve) => fake.listen(0, '127.0.0.1', resolve));
  const real = config.pincodeApi;
  config.pincodeApi = `http://127.0.0.1:${fake.address().port}/`;
  try {
    const visitor = client();
    const found = await visitor('GET', '/pincode/110001');
    assert.deepEqual(found.body, { city: 'Sample District', state: 'Sample State' });
    await visitor('GET', '/pincode/110001');
    assert.equal(asked.length, 1, 'the second answer comes from memory');
    assert.equal((await visitor('GET', '/pincode/999999')).status, 404);
    assert.equal((await visitor('GET', '/pincode/500000')).status, 503);
    assert.equal((await visitor('GET', '/pincode/abc')).status, 400);
    assert.equal(asked.length, 3, 'bad pincodes are never sent out');
  } finally {
    config.pincodeApi = real;
    fake.close();
  }
});

test('sign up, wait for approval, then log in', async () => {
  const details = signupForm({
    photo: tinyPhoto,
    interests: ['Dashboards'],
    heardFrom: 'Other',
    heardOther: 'A poster',
    // Answers that do not belong to "Degree" are thrown away.
    education: { status: 'Degree', institution: 'Sample College A', branch: 'ECE', semester: '5', role: 'x' },
    // A visitor must not be able to choose these.
    role: 'admin',
    pending: false,
  });
  const visitor = client();
  assert.equal((await visitor('POST', '/auth/signup', { ...details, password: 'short' })).status, 400);
  assert.equal((await visitor('POST', '/auth/signup', details)).status, 202);
  // Signing up twice gives the same answer and creates nothing new.
  assert.equal((await visitor('POST', '/auth/signup', details)).status, 202);
  assert.equal(await User.countDocuments({ email: details.email }), 1);
  assert.equal((await User.findOne({ email: details.email })).role, 'intern');

  const login = () => visitor('POST', '/auth/login', { email: details.email, password: newPassword });
  // An applicant can log in and see the status, but nothing else.
  const waiting = await login();
  assert.equal(waiting.status, 200);
  assert.equal(waiting.body.user.status, 'pending');
  assert.equal((await visitor('GET', '/auth/me')).body.user.status, 'pending');
  for (const url of ['/dashboard', '/assignments', '/announcements', '/resources', '/attendance', '/interns']) {
    assert.equal((await visitor('GET', url)).status, 403, url);
  }

  const { body } = await admin('GET', '/interns/requests');
  assert.equal(body.requests.length, 1);
  const { id, profile, hasPhoto, college } = body.requests[0];
  assert.equal(profile.education.semester, '5');
  assert.equal(profile.education.role, undefined);
  assert.equal(profile.heardOther, 'A poster');
  assert.ok(profile.consentAt);
  assert.equal(hasPhoto, true);
  assert.equal(college, 'Sample College A');
  assert.equal(body.requests[0].photo, undefined);
  assert.equal((await admin('GET', `/interns/${id}`)).status, 404);
  const early = { title: 't', topic: 'Dashboards', description: 'd', assignedTo: [id] };
  assert.equal((await admin('POST', '/assignments', early)).status, 400);
  // Applicants cannot approve themselves.
  assert.equal((await visitor('POST', `/interns/requests/${id}/approve`)).status, 403);
  assert.equal((await client()('POST', `/interns/requests/${id}/approve`)).status, 401);

  assert.equal((await admin('POST', `/interns/requests/${id}/approve`)).status, 200);
  // The same login now has access, without logging in again.
  assert.equal((await visitor('GET', '/auth/me')).body.user.status, 'approved');
  assert.equal((await visitor('GET', '/dashboard')).status, 200);
  // Photos: the person and mentors only. Personal details stay out of /me.
  assert.equal((await visitor('GET', '/auth/me')).body.user.profile, undefined);
  const stranger = await demoIntern();
  assert.equal((await stranger.session('GET', `/photos/${id}`)).status, 404);
  assert.equal((await client()('GET', `/photos/${id}`)).status, 401);
  const cookie = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: details.email, password: newPassword }),
  });
  const picture = await fetch(`${base}/photos/${id}`, {
    headers: { Cookie: cookie.headers.get('set-cookie').split(';')[0] },
  });
  assert.equal(picture.headers.get('content-type'), 'image/jpeg');
  assert.equal((await picture.arrayBuffer()).byteLength, 4);
  // An approved account cannot be declined through the "reject" button.
  assert.equal((await admin('POST', `/interns/requests/${id}/reject`)).status, 404);
});

test('a rejected applicant sees the decision and may apply again', async () => {
  const details = signupForm({ name: 'Nope', email: 'nope@dhara.test', photo: tinyPhoto });
  await client()('POST', '/auth/signup', details);
  const { body } = await admin('GET', '/interns/requests');
  const { id } = body.requests[0];
  assert.equal((await admin('POST', `/interns/requests/${id}/reject`)).status, 200);

  const saved = await User.findById(id).select('+photo');
  assert.equal(saved.profile, undefined);
  assert.equal(saved.photo, undefined);
  assert.equal((await admin('GET', '/interns/requests')).body.requests.length, 0);
  assert.equal((await admin('GET', '/dashboard')).body.requestCount, 0);
  assert.equal((await admin('GET', `/interns/${id}`)).status, 404);
  assert.equal((await admin('POST', `/interns/requests/${id}/approve`)).status, 404);

  const applicant = client();
  const login = await applicant('POST', '/auth/login', { email: details.email, password: newPassword });
  assert.equal(login.body.user.status, 'rejected');
  assert.equal((await applicant('GET', '/dashboard')).status, 403);

  assert.equal((await client()('POST', '/auth/signup', details)).status, 202);
  assert.equal((await admin('GET', '/interns/requests')).body.requests.length, 1);
  assert.equal(await User.countDocuments({ email: details.email }), 1);
  // Tidy up for the tests that follow.
  await User.deleteOne({ email: details.email });
});

// An approved, logged-in demo intern for the tests below.
async function demoIntern() {
  const session = client();
  const { body } = await session('POST', '/auth/login', {
    email: DEMO.interns[1].email,
    password: DEMO.internPassword,
  });
  return { session, id: body.user.id };
}

test('announcements and resources: mentors write, interns read', async () => {
  const { session } = await demoIntern();
  const note = { title: 'Kit day', message: 'Bring your ESP32.' };
  const link = { title: 'Simulator', topic: 'Circuit Design', link: 'https://example.com/sim' };
  for (const [url, body] of [['/announcements', note], ['/resources', link]]) {
    assert.equal((await client()('GET', url)).status, 401);
    assert.equal((await session('POST', url, body)).status, 403);
    assert.equal((await admin('POST', url, body)).status, 201);
  }
  assert.equal((await admin('POST', '/resources', { ...link, link: 'javascript:alert(1)' })).status, 400);
  assert.equal((await admin('POST', '/resources', { ...link, link: '' })).status, 400);
  const { announcements } = (await session('GET', '/announcements')).body;
  assert.equal(announcements[0].title, 'Kit day');
  assert.equal((await session('DELETE', `/announcements/${announcements[0]._id}`)).status, 403);
  assert.equal((await admin('DELETE', `/announcements/${announcements[0]._id}`)).status, 200);
});

// Logs in and returns a function for raw requests (file uploads and downloads).
async function rawSession(email, password) {
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  return (url, options = {}) => fetch(base + url, { ...options, headers: { Cookie: cookie, ...options.headers } });
}

const PDF_BYTES = Buffer.from('%PDF-1.4 minimal test file');
const upload = (raw, filename, bytes, extra = {}) =>
  raw('/resources/file', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Resource': encodeURIComponent(JSON.stringify({ title: 'Datasheet', topic: 'Circuit Design', filename, ...extra })),
    },
    body: bytes,
  });

test('resources: staff attach files, everyone can open them, and unsafe files are refused', async () => {
  const boss = await rawSession(DEMO.admin.email, DEMO.admin.password);
  const learner = await rawSession(DEMO.interns[1].email, DEMO.internPassword);

  // Interns cannot upload; strangers are not even listened to.
  assert.equal((await upload(learner, 'a.pdf', PDF_BYTES)).status, 403);
  assert.equal((await fetch(`${base}/resources/file`, { method: 'POST', body: PDF_BYTES })).status, 401);

  // A real PDF is accepted and listed with its details but no bytes.
  const made = await upload(boss, 'Sensor datasheet.pdf', PDF_BYTES, { note: 'Page 4 matters' });
  assert.equal(made.status, 201);
  const { resource } = await made.json();
  const { resources } = await (await boss('/resources')).json();
  const listed = resources.find((r) => r._id === resource._id);
  assert.deepEqual(listed.file, { name: 'Sensor datasheet.pdf', kind: 'PDF', size: PDF_BYTES.length, inline: true, isImage: false });
  assert.equal(listed.link, '');
  assert.equal(listed.canDelete, true);

  // Interns can open it; it is served safely and can be downloaded instead.
  const opened = await learner(`/resources/${resource._id}/file`);
  assert.equal(opened.status, 200);
  assert.equal(opened.headers.get('content-type'), 'application/pdf');
  assert.equal(opened.headers.get('x-content-type-options'), 'nosniff');
  assert.match(opened.headers.get('content-disposition'), /^inline;/);
  assert.deepEqual(Buffer.from(await opened.arrayBuffer()), PDF_BYTES);
  const saved = await learner(`/resources/${resource._id}/file?download=1`);
  assert.match(saved.headers.get('content-disposition'), /^attachment;/);
  assert.equal((await fetch(`${base}/resources/${resource._id}/file`)).status, 401);

  // Pictures work; the file's real bytes must match its ending.
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const picture = await (await upload(boss, 'wiring.PNG', png)).json();
  assert.equal((await (await boss('/resources')).json()).resources.find((r) => r._id === picture.resource._id).file.isImage, true);
  assert.equal((await upload(boss, 'fake.pdf', Buffer.from('<html><script>alert(1)</script></html>'))).status, 400);
  assert.equal((await upload(boss, 'page.html', Buffer.from('<h1>hi</h1>'))).status, 400);
  assert.equal((await upload(boss, 'logo.svg', Buffer.from('<svg onload="alert(1)"/>'))).status, 400);
  assert.equal((await upload(boss, 'notes.txt', Buffer.from('plain words'))).status, 201);
  assert.equal((await upload(boss, 'binary.txt', Buffer.from([65, 0, 66]))).status, 400);
  assert.equal((await upload(boss, '../../evil.pdf', PDF_BYTES)).status, 201, 'folders in a name are dropped');
  assert.equal((await upload(boss, 'empty.pdf', Buffer.alloc(0))).status, 400);
  assert.equal((await upload(boss, 'a.pdf', PDF_BYTES, { topic: 'Nonsense' })).status, 400);
  assert.equal((await upload(boss, 'a.pdf', PDF_BYTES, { title: '' })).status, 400);
  const big = Buffer.concat([PDF_BYTES, Buffer.alloc(10 * 1024 * 1024)]);
  assert.equal((await upload(boss, 'big.pdf', big)).status, 413);

  // Deleting a resource removes its file too.
  assert.equal((await boss(`/resources/${resource._id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await boss(`/resources/${resource._id}/file`)).status, 404);
  assert.equal(await ResourceFile.countDocuments({ resource: resource._id }), 0);
});

test('assignments: staff attach files, only assigned interns can open them', async () => {
  const { session, id } = await demoIntern();
  const boss = await rawSession(DEMO.admin.email, DEMO.admin.password);
  const guide = await rawSession(DEMO.mentor.email, DEMO.mentor.password);
  const learner = await rawSession(DEMO.interns[1].email, DEMO.internPassword);
  const outsider = await rawSession(DEMO.interns[2].email, DEMO.internPassword);

  const made = await admin('POST', '/assignments', {
    title: 'Blink task', topic: 'ESP32 Programming', description: 'See the brief.', assignedTo: [id],
  });
  const base1 = `/assignments/${made.body.assignment.id}`;
  const send = (who, name, bytes) =>
    who(`${base1}/files`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Resource': encodeURIComponent(JSON.stringify({ filename: name })) },
      body: bytes,
    });

  // Only the creator or Cohort Admin may attach; interns and other mentors may not.
  assert.equal((await send(learner, 'brief.pdf', PDF_BYTES)).status, 403);
  assert.equal((await send(guide, 'brief.pdf', PDF_BYTES)).status, 403, 'a mentor who did not create it');
  assert.equal((await fetch(`${base}${base1}/files`, { method: 'POST', body: PDF_BYTES })).status, 401);

  const added = await send(boss, 'Brief.pdf', PDF_BYTES);
  assert.equal(added.status, 201);
  const { file } = await added.json();
  assert.deepEqual({ ...file, id: undefined }, { id: undefined, name: 'Brief.pdf', kind: 'PDF', size: PDF_BYTES.length, inline: true, isImage: false });

  // Unsafe or odd files are refused, and the files never mix up the list.
  assert.equal((await send(boss, 'page.html', Buffer.from('<script>alert(1)</script>'))).status, 400);
  assert.equal((await send(boss, 'fake.pdf', Buffer.from('not a pdf'))).status, 400);
  assert.equal((await send(boss, 'empty.pdf', Buffer.alloc(0))).status, 400);

  // The assigned intern sees the file in the assignment and the list, and can open it.
  const detail = (await session('GET', base1)).body;
  assert.deepEqual(detail.files.map((f) => f.name), ['Brief.pdf']);
  assert.equal(detail.files[0].data, undefined, 'the bytes are never in the details');
  assert.equal((await session('GET', '/assignments')).body.assignments[0].fileCount, 1);
  const opened = await learner(`${base1}/files/${file.id}`);
  assert.equal(opened.status, 200);
  assert.equal(opened.headers.get('content-type'), 'application/pdf');
  assert.equal(opened.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await opened.arrayBuffer()), PDF_BYTES);
  assert.match((await learner(`${base1}/files/${file.id}?download=1`)).headers.get('content-disposition'), /^attachment;/);

  // An intern who was not given the assignment cannot see or open anything of it.
  assert.equal((await outsider(`${base1}/files/${file.id}`)).status, 404);

  // At most 8 files; deleting works only for those who may change the assignment.
  for (let i = 1; i < 8; i += 1) assert.equal((await send(boss, `extra${i}.pdf`, PDF_BYTES)).status, 201);
  assert.equal((await send(boss, 'ninth.pdf', PDF_BYTES)).status, 400);
  assert.equal((await learner(`${base1}/files/${file.id}`, { method: 'DELETE' })).status, 403);
  assert.equal((await boss(`${base1}/files/${file.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await boss(`${base1}/files/${file.id}`)).status, 404);

  // Deleting the assignment removes its files.
  assert.equal((await admin('DELETE', base1)).status, 200);
  assert.equal(await AssignmentFile.countDocuments({ assignment: made.body.assignment.id }), 0);
});

test('everything staff send to interns shows who sent it, and interns can see staff pictures', async () => {
  const { session, id } = await demoIntern();
  const mentorAccount = await User.findOne({ email: DEMO.mentor.email });
  await User.updateOne({ _id: mentorAccount._id }, { photo: Buffer.from([1, 2, 3, 4]), hasPhoto: true });
  const guide = client();
  await guide('POST', '/auth/login', { email: DEMO.mentor.email, password: DEMO.mentor.password });
  const asIntern = await rawSession(DEMO.interns[1].email, DEMO.internPassword);
  const person = { id: String(mentorAccount._id), name: mentorAccount.name, role: 'mentor', hasPhoto: true };

  // A mentor posts, assigns, shares and reviews.
  await guide('POST', '/announcements', { title: 'Lab hours', message: 'Open on Friday.' });
  const made = await guide('POST', '/assignments', { title: 'Sender task', topic: 'Dashboards', description: 'd', assignedTo: [id] });
  await guide('POST', '/resources', { title: 'Guide', topic: 'Dashboards', link: 'https://example.com/guide' });
  const taskId = made.body.assignment.id;
  const sent = await session('PUT', `/assignments/${taskId}/submission`, { answer: 'done' });
  await guide('PATCH', `/submissions/${sent.body.submission._id}/review`, {
    status: 'needs_changes', feedback: 'Add a diagram.', submittedAt: sent.body.submission.submittedAt,
  });
  const sameSender = (got) => assert.deepEqual({ ...got, updatedAt: undefined }, { ...person, updatedAt: undefined });

  sameSender((await session('GET', '/announcements')).body.announcements.find((a) => a.title === 'Lab hours').sender);
  sameSender((await session('GET', '/assignments')).body.assignments.find((a) => a.id === taskId).sender);
  const detail = (await session('GET', `/assignments/${taskId}`)).body;
  sameSender(detail.assignment.sender);
  sameSender(detail.submission.reviewer);
  sameSender((await session('GET', '/resources')).body.resources.find((r) => r.title === 'Guide').sender);

  // Alerts and posts in the notification list name their sender too.
  const items = (await session('GET', '/notifications')).body.items;
  sameSender(items.find((i) => i.kind === 'post' && i.title === 'Lab hours').sender);
  sameSender(items.find((i) => i.title === 'New assignment: Sender task').sender);
  sameSender(items.find((i) => i.title === 'Changes requested on your work').sender);

  // Pictures: staff pictures are open to every signed-in member, other interns' are not.
  const photo = await asIntern(`/photos/${person.id}`);
  assert.equal(photo.status, 200);
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), Buffer.from([1, 2, 3, 4]));
  assert.equal((await asIntern(`/photos/${(await User.findOne({ email: DEMO.interns[2].email })).id}`)).status, 404);
  assert.equal((await fetch(`${base}/photos/${person.id}`)).status, 401);
  await User.updateOne({ _id: mentorAccount._id }, { active: false });
  assert.equal((await asIntern(`/photos/${person.id}`)).status, 404, 'a deactivated mentor is hidden again');
  await User.updateOne({ _id: mentorAccount._id }, { active: true, photo: null, hasPhoto: false });
});

test('attendance is recorded, edited and private', async () => {
  const { session, id } = await demoIntern();
  const other = await User.findOne({ email: DEMO.interns[2].email });
  const day = { title: 'Session one', date: '2030-01-01', records: { [id]: 'present', [other.id]: 'absent' } };
  assert.equal((await session('POST', '/attendance', day)).status, 403);
  // A meeting can be scheduled before anyone is marked, so empty marks are fine now.
  assert.equal((await admin('POST', '/attendance', { ...day, records: {} })).status, 201);
  assert.equal((await admin('POST', '/attendance', { ...day, records: { [id]: 'maybe' } })).status, 400);
  assert.equal((await admin('POST', '/attendance', { ...day, date: '' })).status, 400);
  const created = await admin('POST', '/attendance', day);
  assert.equal(created.status, 201);

  let mine = (await session('GET', '/attendance')).body;
  assert.equal(mine.summary.percent, 100);
  // No one else's record is included.
  assert.equal(JSON.stringify(mine).includes(other.id), false);

  const url = `/attendance/${created.body.session._id}`;
  assert.equal((await admin('PUT', url, { ...day, records: { [id]: 'absent' } })).status, 200);
  mine = (await session('GET', '/attendance')).body;
  assert.equal(mine.summary.percent, 0);
  assert.equal((await admin('GET', `/interns/${id}`)).body.attendance.absent, 1);
});

test('spreadsheet export is admin only and blocks formulas', async () => {
  const { session } = await demoIntern();
  assert.equal((await session('GET', '/interns/export.csv')).status, 403);
  await admin('POST', '/interns', { name: '=HYPERLINK("x")', email: 'formula@dhara.test' });
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(DEMO.admin),
  });
  const res = await fetch(`${base}/interns/export.csv`, {
    headers: { Cookie: login.headers.get('set-cookie').split(';')[0] },
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /attachment; filename="?dhara-intern-progress-/);
  const file = await res.text();
  assert.ok(file.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(file.includes(DEMO.interns[0].email));
});

test('a mentor can edit their own name, email and photo', async () => {
  const boss = client();
  await boss('POST', '/auth/login', DEMO.admin);
  const same = { name: 'New Mentor Name', email: DEMO.admin.email };
  assert.equal((await boss('PATCH', '/auth/profile', same)).body.user.name, 'New Mentor Name');

  const moved = { ...same, email: 'new.mentor@dhara.test' };
  assert.equal((await boss('PATCH', '/auth/profile', moved)).status, 400);
  assert.equal((await boss('PATCH', '/auth/profile', { ...moved, currentPassword: 'wrong' })).status, 400);
  const taken = { ...same, email: DEMO.interns[0].email, currentPassword: DEMO.admin.password };
  assert.equal((await boss('PATCH', '/auth/profile', taken)).status, 409);
  const ok = await boss('PATCH', '/auth/profile', { ...moved, currentPassword: DEMO.admin.password, photo: tinyPhoto });
  assert.equal(ok.body.user.email, 'new.mentor@dhara.test');
  assert.equal(ok.body.user.hasPhoto, true);
  // Extra fields such as a role are ignored.
  const sneaky = await boss('PATCH', '/auth/profile', { ...moved, role: 'intern', active: false });
  assert.equal(sneaky.body.user.role, 'admin');
  assert.equal(sneaky.body.user.hasPhoto, true);
  assert.equal((await boss('PATCH', '/auth/profile', { ...moved, photo: null })).body.user.hasPhoto, false);
  const login = await client()('POST', '/auth/login', { email: moved.email, password: DEMO.admin.password });
  assert.equal(login.status, 200);

});

// Logs in and returns a client for that person.
async function loginAs({ email, password }) {
  const session = client();
  const res = await session('POST', '/auth/login', { email, password });
  assert.equal(res.status, 200, email);
  return session;
}

test('DHARA AI says plainly when the server has no encryption key, instead of "something went wrong"', async () => {
  const { session } = await demoIntern();
  const before = { production: config.isProduction, key: config.ai.encryptionKey };
  try {
    // Like a freshly deployed server: production, and no AI_ENCRYPTION_KEY yet.
    config.isProduction = true;
    config.ai.encryptionKey = '';
    const info = (await session('GET', '/ai/config')).body;
    assert.match(info.problem, /AI_ENCRYPTION_KEY/);
    const saved = await session('PUT', '/ai/credentials/openai', { secret: 'sk-test-secret' });
    assert.equal(saved.status, 503);
    assert.match(saved.body.error, /AI_ENCRYPTION_KEY/);
    assert.ok(!saved.body.error.includes('Something went wrong'));

    config.ai.encryptionKey = 'not-a-valid-key';
    assert.match((await session('PUT', '/ai/credentials/openai', { secret: 'sk-test-secret' })).body.error, /not valid/);

    // With a real key, saving works and no problem is reported.
    config.ai.encryptionKey = 'ab'.repeat(32);
    assert.equal((await session('GET', '/ai/config')).body.problem, '');
    assert.equal((await session('PUT', '/ai/credentials/openai', { secret: 'sk-test-secret' })).status, 200);
    await session('DELETE', '/ai/credentials/openai');
  } finally {
    config.isProduction = before.production;
    config.ai.encryptionKey = before.key;
  }
});

test('DHARA AI config and credential lifecycle stay owner-scoped', async () => {
  assert.equal((await client()('GET', '/ai/config')).status, 401);
  const { session } = await demoIntern();
  const config = await session('GET', '/ai/config');
  assert.equal(config.status, 200);
  assert.equal(config.body.enabled, false);
  assert.deepEqual(config.body.providers.map((p) => p.id), ['openai', 'gemini', 'openrouter', 'groq', 'cloudflare', 'nvidia']);
  assert.ok(config.body.providers.every((p) => p.credential === null));

  const saved = await session('PUT', '/ai/credentials/cloudflare', {
    secret: 'test-cloudflare-token',
    accountId: 'test-account',
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.credential.provider, 'cloudflare');
  assert.equal(saved.body.credential.status, 'untested');
  assert.equal(saved.body.credential.ciphertext, undefined);

  assert.equal((await session('PUT', '/ai/preferences', { noticeVersion: 'ai-notice-v3', accepted: true })).status, 200);

  assert.equal((await session('DELETE', '/ai/credentials/cloudflare')).status, 200);
  const cleared = (await session('GET', '/ai/config')).body;
  assert.ok(cleared.providers.every((p) => p.credential === null));
});

test('DHARA AI consent and conversations are owned and delete safely', async () => {
  const { session } = await demoIntern();
  assert.equal((await session('PUT', '/ai/preferences', {
    provider: 'cloudflare',
    noticeVersion: 'ai-notice-v3',
    accepted: false,
  })).status, 400);
  assert.equal((await session('PUT', '/ai/preferences', { noticeVersion: 'ai-notice-v3', accepted: true })).status, 200);

  const created = await session('POST', '/ai/conversations', { title: 'Private test' });
  assert.equal(created.status, 201);
  const conversationId = created.body.conversation.id;
  assert.equal((await session('GET', `/ai/conversations/${conversationId}/messages`)).status, 200);

  const stranger = client();
  await stranger('POST', '/auth/login', {
    email: DEMO.interns[0].email,
    password: DEMO.internPassword,
  });
  assert.equal((await stranger('GET', `/ai/conversations/${conversationId}/messages`)).status, 404);
  assert.equal((await stranger('DELETE', `/ai/conversations/${conversationId}`)).status, 404);
  assert.equal((await stranger('PATCH', `/ai/conversations/${conversationId}`, { title: 'Hijack' })).status, 404);
  const renamed = await session('PATCH', `/ai/conversations/${conversationId}`, { title: 'Circuit questions' });
  assert.equal(renamed.body.conversation.title, 'Circuit questions');
  assert.equal((await session('PATCH', `/ai/conversations/${conversationId}`, { title: '  ' })).status, 400);
  assert.equal((await stranger('POST', `/ai/conversations/${conversationId}/messages`, { message: 'hello' })).status, 404);

  assert.equal((await session('DELETE', `/ai/conversations/${conversationId}`)).status, 200);
  assert.equal((await session('GET', `/ai/conversations/${conversationId}/messages`)).status, 404);
});

test('hierarchy: the Cohort Admin manages accounts, mentors run the internship', async () => {
  const boss = await loginAs({ email: 'new.mentor@dhara.test', password: DEMO.admin.password });
  const idOf = async (email) => String((await User.findOne({ email }))._id);
  const [asha, ravi, meera] = await Promise.all(DEMO.interns.map((i) => idOf(i.email)));
  const guideId = await idOf(DEMO.mentor.email);

  // A second mentor joins through an invitation link.
  const { token } = (await boss('POST', '/invites')).body;
  const second = client();
  await second('POST', '/invites/open', { token });
  assert.equal((await second('POST', '/invites/accept', mentorForm(token, 'second@dhara.test'))).status, 201);
  assert.equal((await boss('POST', '/mentors', { name: 'x', email: 'x@dhara.test' })).status, 404);

  // Every mentor sees the whole internship.
  const guide = await loginAs(DEMO.mentor);
  for (const mentor of [guide, second]) {
    const ids = (await mentor('GET', '/interns')).body.interns.map((i) => i.id);
    for (const id of [asha, ravi, meera]) assert.ok(ids.includes(id));
    assert.equal((await mentor('GET', `/interns/${meera}`)).status, 200);
  }
  // Mentors see join requests (and their photos) and can decide them.
  await client()('POST', '/auth/signup', signupForm({ email: 'asking@dhara.test', photo: tinyPhoto }));
  const waiting = await guide('GET', '/interns/requests');
  assert.equal(waiting.status, 200);
  const asking = waiting.body.requests.find((r) => r.email === 'asking@dhara.test');
  assert.equal((await guide('GET', '/dashboard')).body.requestCount, waiting.body.requests.length);
  // The test helper reads JSON, so a photo that is allowed fails to parse instead of answering 404.
  await assert.rejects(guide('GET', `/photos/${asking.id}`), SyntaxError);
  assert.equal((await guide('POST', `/interns/requests/${asking.id}/approve`)).status, 200);
  await User.deleteOne({ _id: asking.id });
  await client()('POST', '/auth/signup', signupForm({ email: 'asking2@dhara.test' }));
  const next = (await guide('GET', '/interns/requests')).body.requests.find((r) => r.email === 'asking2@dhara.test');
  assert.equal((await guide('POST', `/interns/requests/${next.id}/reject`)).status, 200);
  await User.deleteOne({ _id: next.id });

  // Things only the Cohort Admin may do.
  const forbidden = [
    ['GET', '/mentors'],
    ['POST', '/invites'],
    ['GET', '/invites'],
    ['PATCH', `/mentors/${guideId}`, { active: false }],
    ['POST', '/interns', { name: 'x', email: 'y@dhara.test' }],
    ['PATCH', `/interns/${asha}`, { name: 'Changed by a mentor' }],
  ];
  for (const [method, url, body] of forbidden) {
    assert.equal((await guide(method, url, body)).status, 403, `${method} ${url}`);
  }

  // Assignments: any mentor can give them; only the creator or Cohort Admin changes them.
  const task = { title: 'Mentor task', topic: 'Dashboards', description: 'd', assignedTo: [asha, meera] };
  const made = await guide('POST', '/assignments', task);
  assert.equal(made.status, 201);
  const url = `/assignments/${made.body.assignment.id}`;
  assert.equal((await second('GET', url)).body.canEdit, false);
  assert.equal((await second('DELETE', url)).status, 403);
  assert.equal((await guide('PATCH', url, task)).status, 200);
  assert.equal((await boss('PATCH', url, task)).status, 200);

  // Any mentor can review work.
  const asAsha = await loginAs({ email: DEMO.interns[0].email, password: DEMO.internPassword });
  const sent = await asAsha('PUT', `${url}/submission`, { answer: 'done' });
  const review = `/submissions/${sent.body.submission._id}`;
  const decision = { status: 'approved', submittedAt: sent.body.submission.submittedAt };
  assert.equal((await second('PATCH', `${review}/review`, decision)).status, 200);

  // Announcements reach everyone; mentors delete only their own.
  const note = await second('POST', '/announcements', { title: 'For everyone', message: 'm' });
  const titles = (await asAsha('GET', '/announcements')).body.announcements.map((a) => a.title);
  assert.ok(titles.includes('For everyone'));
  assert.equal((await guide('DELETE', `/announcements/${note.body.announcement._id}`)).status, 403);
  assert.equal((await asAsha('GET', '/mentors')).status, 403);

  // A deactivated mentor loses access at once.
  assert.equal((await boss('PATCH', `/mentors/${guideId}`, { active: false })).status, 200);
  assert.equal((await guide('GET', '/interns')).status, 401);
});

// A complete, made-up mentor form.
function mentorForm(token, email, changes = {}) {
  return {
    token,
    name: 'Invited Mentor',
    email,
    phone: '0000000000',
    gender: 'Female',
    dateOfBirth: '1995-01-15',
    pincode: '110001',
    city: 'Sample City',
    state: 'Sample State',
    interests: ['Dashboards'],
    consent: true,
    password: newPassword,
    ...changes,
  };
}

test('mentor invitations: 10 minutes, one device, one use', async () => {
  const boss = await loginAs({ email: 'new.mentor@dhara.test', password: DEMO.admin.password });
  assert.equal((await client()('POST', '/invites')).status, 401);
  const made = await boss('POST', '/invites');
  assert.equal(made.status, 201);
  const { token, id } = made.body;
  assert.ok(made.body.secondsLeft > 590 && made.body.secondsLeft <= 600);
  // The secret itself is never stored or listed.
  assert.notEqual((await Invite.findById(id)).tokenHash, token);
  assert.equal(JSON.stringify((await boss('GET', '/invites')).body).includes(token), false);

  const phone = client();
  const laptop = client();
  assert.equal((await phone('POST', '/invites/open', { token: 'made-up' })).status, 404);
  // Without opening it first, the form cannot be sent.
  assert.equal((await phone('POST', '/invites/accept', mentorForm(token, 'm1@dhara.test'))).status, 403);
  assert.equal((await phone('POST', '/invites/open', { token })).status, 200);
  // The same device may reload; any other device is refused.
  assert.equal((await phone('POST', '/invites/open', { token })).status, 200);
  assert.equal((await laptop('POST', '/invites/open', { token })).status, 403);
  assert.equal((await laptop('POST', '/invites/accept', mentorForm(token, 'm1@dhara.test'))).status, 403);
  assert.equal((await boss('GET', '/invites')).body.invites.find((i) => i.id === id).opened, true);

  // Mistakes do not use up the link.
  assert.equal((await phone('POST', '/invites/accept', mentorForm(token, 'm1@dhara.test', { consent: false }))).status, 400);
  assert.equal((await phone('POST', '/invites/accept', mentorForm(token, DEMO.interns[0].email))).status, 409);
  const done = await phone('POST', '/invites/accept', mentorForm(token, 'm1@dhara.test', { role: 'admin' }));
  assert.equal(done.status, 201);
  assert.equal(done.body.user.role, 'mentor');
  // They are logged in straight away, and the link is finished.
  assert.equal((await phone('GET', '/interns')).status, 200);
  assert.equal((await phone('POST', '/invites/open', { token })).status, 410);
  assert.equal((await phone('POST', '/invites/accept', mentorForm(token, 'm2@dhara.test'))).status, 410);
  const listed = (await boss('GET', '/mentors')).body.mentors.find((m) => m.email === 'm1@dhara.test');
  assert.equal(listed.profile.city, 'Sample City');

  // Expired and cancelled links do not work.
  const old = (await boss('POST', '/invites')).body;
  const holder = client();
  await holder('POST', '/invites/open', { token: old.token });
  await Invite.updateOne({ _id: old.id }, { expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await holder('POST', '/invites/open', { token: old.token })).status, 410);
  assert.equal((await holder('POST', '/invites/accept', mentorForm(old.token, 'm3@dhara.test'))).status, 410);
  const gone = (await boss('POST', '/invites')).body;
  assert.equal((await boss('DELETE', `/invites/${gone.id}`)).status, 200);
  assert.equal((await client()('POST', '/invites/open', { token: gone.token })).status, 404);

  // Two devices opening at the same moment: only one wins.
  const race = (await boss('POST', '/invites')).body;
  const results = await Promise.all([1, 2, 3].map(() => client()('POST', '/invites/open', { token: race.token })));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 403, 403]);
});

test('everyone can edit their own details, and nothing else', async () => {
  const { session, id } = await demoIntern();
  const basic = { name: 'Ravi Edited', email: DEMO.interns[1].email };
  const details = {
    phone: '0000011111',
    gender: 'Male',
    dateOfBirth: '2004-03-02',
    pincode: '110001',
    city: 'New City',
    state: 'New State',
    interests: ['Circuit Design'],
    education: { status: 'Degree', institution: 'New Institute', branch: 'CSE', semester: '3' },
  };
  assert.equal((await client()('GET', '/auth/profile')).status, 401);
  // First time for an account added by the admin: consent is needed.
  assert.equal((await session('PATCH', '/auth/profile', { ...basic, details })).status, 400);
  const sneaky = { role: 'admin', batch: 'Hacked', active: false, pending: true, id: 'someone-else' };
  const saved = await session('PATCH', '/auth/profile', {
    ...basic,
    ...sneaky,
    details: { ...details, ...sneaky },
    consent: true,
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.user.role, 'intern');
  assert.equal(saved.body.user.batch, 'Demo Batch');
  assert.equal(saved.body.user.college, 'New Institute');
  const mine = (await session('GET', '/auth/profile')).body.user;
  assert.equal(mine.id, id);
  assert.equal(mine.profile.city, 'New City');
  const firstConsent = mine.profile.consentAt;
  // Later edits keep the original consent and need no new tick.
  const again = await session('PATCH', '/auth/profile', { ...basic, details: { ...details, city: 'Third City' } });
  assert.equal(again.status, 200);
  const after = (await session('GET', '/auth/profile')).body.user.profile;
  assert.equal(after.city, 'Third City');
  assert.equal(after.consentAt, firstConsent);
  const bad = { ...basic, details: { ...details, phone: '12' } };
  assert.equal((await session('PATCH', '/auth/profile', bad)).status, 400);
  // Changing the email still needs the password.
  const moved = { ...basic, email: 'ravi.new@dhara.test' };
  assert.equal((await session('PATCH', '/auth/profile', moved)).status, 400);
  const ok = { ...moved, currentPassword: DEMO.internPassword };
  assert.equal((await session('PATCH', '/auth/profile', ok)).status, 200);
});

test('deleting an assignment removes its submissions', async () => {
  assert.equal((await admin('DELETE', `/assignments/${assignmentId}`)).status, 200);
  assert.equal(await Submission.countDocuments({ assignment: assignmentId }), 0);
});

test('changing the password keeps a "remember me" login long', async () => {
  const send = (url, body, cookie = '') =>
    fetch(base + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify(body),
    });
  const session = (response) => response.headers.getSetCookie().find((c) => c.startsWith('dhara_session='));
  const { email } = DEMO.interns[2];
  for (const [rememberMe, maxAge, from, to] of [
    [true, 2592000, DEMO.internPassword, 'first-new-password-1'],
    [false, 28800, 'first-new-password-1', 'second-new-password-2'],
  ]) {
    const login = await send('/auth/login', { email, password: from, rememberMe });
    const cookie = session(login).split(';')[0];
    const changed = await send('/auth/password', { currentPassword: from, newPassword: to }, cookie);
    assert.equal(changed.status, 200);
    assert.match(session(changed), new RegExp(`Max-Age=${maxAge}`, 'i'));
  }
});

test('live updates: only our own logged-in pages are told about changes', async () => {
  const web = base.replace('/api', '');
  const login = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // An earlier test moved the Cohort Admin to this email.
    body: JSON.stringify({ email: 'new.mentor@dhara.test', password: DEMO.admin.password }),
  });
  const cookie = login.headers.getSetCookie()[0].split(';')[0];

  const connect = (headers) =>
    new Promise((resolve) => {
      const socket = new WebSocket(base.replace('http', 'ws') + '/live', { headers });
      socket.messages = [];
      // "presence" (someone came online) is a separate message, tested below.
      socket.on('message', (data) => String(data) !== 'presence' && socket.messages.push(String(data)));
      socket.on('open', () => resolve({ socket }));
      socket.on('unexpected-response', (request, response) => {
        resolve({ status: response.statusCode });
        request.destroy();
      });
      socket.on('error', () => {});
    });
  assert.equal((await connect({ Origin: web })).status, 401);
  assert.equal((await connect({ Origin: 'http://evil.example', Cookie: cookie })).status, 403);
  assert.equal((await connect({ Cookie: cookie })).status, 403);
  const { socket } = await connect({ Origin: web, Cookie: cookie });
  assert.ok(socket);

  const pause = () => new Promise((resolve) => setTimeout(resolve, 250));
  const send = (method, url, body) =>
    fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
  await pause();
  socket.messages.length = 0;

  await send('GET', '/announcements');
  assert.equal((await send('POST', '/announcements', {})).status, 400);
  await pause();
  assert.deepEqual(socket.messages, [], 'reading or failing sends nothing');

  assert.equal((await send('POST', '/announcements', { title: 'Hello', message: 'Live' })).status, 201);
  await pause();
  assert.deepEqual(socket.messages, ['changed'], 'a change sends one short message and no data');
  socket.terminate();
});

/* ---------- Dhara Quiz ---------- */

// A fresh mentor, because earlier tests change the demo accounts.
async function quizMentor() {
  const account = { email: 'quiz.mentor@dhara.test', password: 'quiz-mentor-pass' };
  if (!(await User.exists({ email: account.email }))) {
    await User.create({ name: 'Quiz Mentor', email: account.email, role: 'mentor', passwordHash: await hashPassword(account.password) });
  }
  const mentor = client();
  assert.equal((await mentor('POST', '/auth/login', account)).status, 200);
  return mentor;
}

test('optional education questions can be left empty', async () => {
  const form = (education, email) => signupForm({ email, education });
  const cases = [
    { status: 'School', institution: 'Sample School' },
    { status: 'Pre-University', institution: 'Sample College' },
    { status: 'Employed', institution: 'Sample Company' },
  ];
  for (const [i, education] of cases.entries()) {
    const result = await client()('POST', '/auth/signup', form(education, `optional${i}@dhara.test`));
    assert.equal(result.status, 202, education.status);
  }
  // Required ones are still required.
  const missing = await client()('POST', '/auth/signup', form({ status: 'Degree', institution: 'X' }, 'missing@dhara.test'));
  assert.equal(missing.status, 400);
});

test('mentors can deactivate and reactivate interns, but not edit them', async () => {
  const mentor = await quizMentor();
  const target = await User.create({
    name: 'Access Test', email: 'access@dhara.test', role: 'intern', passwordHash: await hashPassword(DEMO.internPassword),
  });
  const theirs = client();
  await theirs('POST', '/auth/login', { email: target.email, password: DEMO.internPassword });
  assert.equal((await theirs('PATCH', `/interns/${target.id}/active`, { active: false })).status, 403);
  assert.equal((await mentor('PATCH', `/interns/${target.id}`, { name: 'Changed' })).status, 403);
  assert.equal((await mentor('PATCH', `/interns/${target.id}/active`, { active: 'no' })).status, 400);
  assert.equal((await mentor('PATCH', `/interns/${target.id}/active`, { active: false })).status, 200);
  assert.equal((await theirs('GET', '/assignments')).status, 401);
  assert.equal((await mentor('PATCH', `/interns/${target.id}/active`, { active: true })).status, 200);
  assert.equal((await User.findById(target.id)).active, true);
});

// Answers for a running attempt, read from the database: the first "right" questions
// are answered correctly and every other one wrongly.
async function answersFor(attemptId, right) {
  const attempt = await QuizAttempt.findById(attemptId);
  return Object.fromEntries(
    attempt.questions.map((q, i) => [i, i < right ? q.correct : [q.correct[0] === 0 ? 1 : 0]]),
  );
}

// A waiting applicant who is already signed in (made directly, so the tests do not use up
// the sign-up rate limit).
async function applicantWith(email) {
  const { user, session } = await person('intern', 'Waiting Applicant', email, { pending: true });
  return { applicant: session, user };
}

test('Dhara Quiz: a unique 25-question quiz is made for each applicant', async () => {
  const mentor = await quizMentor();
  const one = await applicantWith('auto1@dhara.test');
  const two = await applicantWith('auto2@dhara.test');

  // Nothing can be started or read before it is sent, and applicants cannot send it.
  assert.equal((await one.applicant('GET', '/quiz/mine')).body.sent, false);
  assert.equal((await one.applicant('POST', '/quiz/mine/start')).status, 409);
  assert.equal((await one.applicant('POST', `/quiz/send/${one.user.id}`)).status, 403);
  assert.equal((await one.applicant('GET', '/quiz')).status, 404, 'there is no quiz designer any more');
  assert.equal((await mentor('POST', `/quiz/send/${one.user.id}`)).status, 200);

  const info = (await one.applicant('GET', '/quiz/mine')).body;
  assert.equal(info.sent, true);
  assert.equal(info.questionCount, 25);
  assert.equal(info.passPercent, 40);
  assert.equal(info.passMarks, 10);
  assert.deepEqual(info.parts.map((p) => p.count), [10, 10, 5]);

  const first = (await one.applicant('POST', '/quiz/mine/start')).body;
  assert.equal(first.current.questions.length, 25);
  assert.ok(!JSON.stringify(first).includes('"correct"'), 'right answers are never sent during the test');
  assert.equal((await one.applicant('POST', '/quiz/mine/start')).body.current.id, first.current.id);

  const stored = await QuizAttempt.findById(first.current.id);
  const count = (category) => stored.questions.filter((q) => q.category === category).length;
  assert.equal(count('Technical'), 10);
  assert.equal(count('DHARA & Environment'), 10);
  assert.equal(count('Aptitude'), 5);
  assert.ok(stored.questions.every((q) => q.type === 'single' && q.options.length === 4 && q.correct.length === 1 && q.marks === 1));
  assert.equal(new Set(stored.questions.map((q) => q.pool)).size, 25, 'no question twice');

  // Another applicant gets a different quiz.
  await mentor('POST', `/quiz/send/${two.user.id}`);
  const other = await QuizAttempt.findById((await two.applicant('POST', '/quiz/mine/start')).body.current.id);
  assert.notDeepEqual(other.questions.map((q) => q.pool), stored.questions.map((q) => q.pool));
});

test('Dhara Quiz: scoring, 40% pass mark, transparent results and a fresh second attempt', async () => {
  const mentor = await quizMentor();
  const { applicant, user } = await applicantWith('scoring@dhara.test');
  await mentor('POST', `/quiz/send/${user.id}`);
  const requestOf = async () => (await mentor('GET', '/interns/requests')).body.requests.find((r) => r.email === user.email);

  // 9 of 25 is 36%: not enough.
  const first = (await applicant('POST', '/quiz/mine/start')).body.current;
  const answers9 = await answersFor(first.id, 9);
  assert.equal((await applicant('PUT', '/quiz/mine/answers', { attempt: first.id, answers: answers9 })).status, 200);
  const failed = (await applicant('POST', '/quiz/mine/submit', { attempt: first.id, answers: answers9 })).body;
  assert.equal(failed.current, null);
  assert.equal(failed.history[0].score, 9);
  assert.equal(failed.history[0].total, 25);
  assert.equal(failed.history[0].percent, 36);
  assert.equal(failed.history[0].passed, false);
  assert.equal(failed.passed, false);
  assert.equal(failed.history[0].byCategory.reduce((sum, p) => sum + p.score, 0), 9);
  assert.equal(failed.history[0].review.length, 25);
  assert.equal(failed.history[0].review.filter((r) => r.right).length, 9);
  assert.equal((await applicant('PUT', '/quiz/mine/answers', { attempt: first.id, answers: {} })).status, 409);

  // The second attempt has all-new questions. 10 of 25 is exactly 40%: a pass.
  const second = (await applicant('POST', '/quiz/mine/start')).body.current;
  const firstIds = (await QuizAttempt.findById(first.id)).questions.map((q) => q.pool);
  const secondIds = (await QuizAttempt.findById(second.id)).questions.map((q) => q.pool);
  assert.equal(secondIds.filter((id) => firstIds.includes(id)).length, 0, 'questions are not repeated');
  const answers10 = await answersFor(second.id, 10);
  const passed = (await applicant('POST', '/quiz/mine/submit', { attempt: second.id, answers: answers10 })).body;
  assert.equal(passed.history[1].score, 10);
  assert.equal(passed.history[1].passed, true);
  assert.equal(passed.passed, true);
  assert.equal(passed.best.score, 10);
  assert.equal((await applicant('POST', '/quiz/mine/start')).status, 409, 'only two attempts');

  // Staff see the same numbers, and were told when each attempt finished.
  const summary = (await requestOf()).quiz;
  assert.deepEqual(summary.best, { score: 10, total: 25, percent: 40 });
  assert.equal(summary.passed, true);
  const results = (await mentor('GET', `/quiz/results/${user.id}`)).body;
  assert.deepEqual(results.attempts.map((a) => [a.score, a.passed]), [[9, false], [10, true]]);
  assert.equal(results.attempts[1].byCategory.length, 3);
  assert.equal((await applicant('GET', `/quiz/results/${user.id}`)).status, 403);
  await new Promise((resolve) => setTimeout(resolve, 400)); // alerts are saved just after the reply
  const mentorAccount = await User.findOne({ email: 'quiz.mentor@dhara.test' });
  const alerts = await Notification.find({ user: mentorAccount._id, title: /Scoring|finished the quiz/ }).lean();
  assert.ok(alerts.some((a) => a.message.includes('10/25') && a.message.includes('passed')));

  // Approved interns can no longer take it.
  await mentor('POST', `/interns/requests/${user.id}/approve`);
  assert.equal((await applicant('GET', '/quiz/mine')).status, 403);
});

test('Dhara Quiz: the second violation ends an attempt, and "send to all" reaches everyone waiting', async () => {
  const mentor = await quizMentor();
  const { applicant, user } = await applicantWith('violations@dhara.test');
  const late = await applicantWith('late@dhara.test');
  const sent = (await mentor('POST', '/quiz/send-all')).body.sent;
  assert.ok(sent >= 2, 'both new applicants received it');
  assert.equal((await mentor('POST', '/quiz/send-all')).body.sent, 0, 'nobody gets it twice');
  assert.equal((await applicant('POST', '/quiz/send-all')).status, 403);
  assert.equal(Boolean((await User.findById(late.user.id)).quizSentAt), true);

  const attempt = (await applicant('POST', '/quiz/mine/start')).body.current.id;
  const violate = (type) => applicant('POST', '/quiz/mine/violation', { attempt, type, answers: { 0: [0] } });
  assert.equal((await violate('left')).body.current.violations, 1);
  assert.equal((await violate('copy')).body.current.violations, 1, 'instant repeats count once');
  await new Promise((resolve) => setTimeout(resolve, 1600));
  const ended = (await violate('paste')).body;
  assert.equal(ended.current, null);
  assert.equal(ended.history[0].endedBy, 'violations');
  const results = (await mentor('GET', `/quiz/results/${user.id}`)).body;
  assert.equal(results.attempts[0].violations.length, 2);
});

test('Dhara Quiz: marks can still be given to written answers from older quizzes', async () => {
  const mentor = await quizMentor();
  const { user } = await applicantWith('legacy@dhara.test');
  const attempt = await QuizAttempt.create({
    user: user._id,
    number: 1,
    title: 'Old quiz',
    questions: [{ category: 'Aptitude', type: 'text', prompt: 'Why?', marks: 5, options: [], correct: [] }],
    answers: { 0: 'Because.' },
    deadline: new Date(Date.now() - 1000),
    submittedAt: new Date(),
    endedBy: 'applicant',
  });
  const mark = (marks) => mentor('PATCH', `/quiz/attempts/${attempt.id}/marks`, { marks });
  assert.equal((await mark({ 0: 6 })).status, 400);
  assert.equal((await mark({ 1: 1 })).status, 400);
  assert.equal((await mark({ 0: 4 })).status, 200);
  const results = (await mentor('GET', `/quiz/results/${user.id}`)).body;
  assert.equal(results.attempts[0].score, 4);
  assert.equal(results.attempts[0].toMark, 0);
});

test('Dhara Quiz: an attempt left past its time is submitted automatically', async () => {
  const mentor = await quizMentor();
  const { applicant, user } = await applicantWith('slow@dhara.test');
  await mentor('POST', `/quiz/send/${user.id}`);
  const started = await applicant('POST', '/quiz/mine/start');
  assert.equal(started.status, 201, JSON.stringify(started.body));
  const attempt = started.body.current.id;
  await QuizAttempt.updateOne({ _id: attempt }, { deadline: new Date(Date.now() - 60000) });
  assert.equal((await applicant('PUT', '/quiz/mine/answers', { attempt, answers: { 0: [1] } })).status, 409);
  const state = (await applicant('GET', '/quiz/mine')).body;
  assert.equal(state.history[0].endedBy, 'time');

  // Rejecting an applicant also deletes their attempts.
  await mentor('POST', `/interns/requests/${user.id}/reject`);
  assert.equal(await QuizAttempt.countDocuments({ user: user._id }), 0);
});

test('Dhara Quiz: violations reported late are counted once each', async () => {
  const mentor = await quizMentor();
  const { applicant, user } = await applicantWith('offline@dhara.test');
  await mentor('POST', `/quiz/send/${user.id}`);
  const started = await applicant('POST', '/quiz/mine/start');
  assert.equal(started.status, 201, JSON.stringify(started.body));
  const attempt = started.body.current.id;
  // The test began 100 seconds ago.
  await QuizAttempt.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(attempt) },
    { $set: { createdAt: new Date(Date.now() - 100000) } },
  );
  const report = (key, ago) => applicant('POST', '/quiz/mine/violation', { attempt, type: 'left', key, ago });
  assert.equal((await report('a', 60000)).body.current.violations, 1);
  assert.equal((await report('a', 30000)).body.current.violations, 1, 'the same report sent again');
  // Two reports arriving together, but from different moments, both count.
  const state = (await report('b', 20000)).body;
  assert.equal(state.history[0].endedBy, 'violations');
});

test('intern logins and logouts are recorded for staff only', async () => {
  const mentor = await quizMentor();
  const email = 'activity@dhara.test';
  const password = 'activity-pass-123';
  const user = await User.create({ name: 'Activity Intern', email, role: 'intern', passwordHash: await hashPassword(password) });
  const records = async (who = mentor) => (await who('GET', `/activity?intern=${user.id}`)).body.records;
  assert.deepEqual(await records(), []);

  const phone = client();
  await phone('POST', '/auth/login', { email, password });
  assert.equal((await phone('GET', '/activity')).status, 403, 'interns cannot see it');
  let [first] = await records();
  assert.equal(first.state, 'away', 'logged in, app not open');
  assert.equal(first.logoutAt, null);
  await phone('POST', '/auth/logout');
  [first] = await records();
  assert.equal(first.state, 'logged_out');
  assert.equal(first.endedBy, 'logout');
  assert.ok(new Date(first.logoutAt) >= new Date(first.loginAt));

  // Changing the password keeps this login and ends the other device's.
  const laptop = client();
  await laptop('POST', '/auth/login', { email, password });
  await phone('POST', '/auth/login', { email, password });
  await phone('POST', '/auth/password', { currentPassword: password, newPassword: 'activity-pass-456' });
  const after = await records();
  assert.deepEqual(after.map((r) => r.endedBy), ['', 'password', 'logout']);
  await phone('POST', '/auth/logout');
  assert.equal((await records())[0].endedBy, 'logout', 'the same record is closed after a password change');

  await phone('POST', '/auth/login', { email, password: 'activity-pass-456' });
  await mentor('PATCH', `/interns/${user.id}/active`, { active: false });
  assert.equal((await records())[0].endedBy, 'deactivated');

  // Staff logins are not recorded.
  const staffIds = (await User.find({ role: { $ne: 'intern' } })).map((u) => u._id);
  assert.equal(await LoginRecord.countDocuments({ user: { $in: staffIds } }), 0);
});

test('online status: staff see who has the app on screen', async () => {
  const mentor = await quizMentor();
  const email = 'presence@dhara.test';
  const password = 'presence-pass-123';
  const user = await User.create({ name: 'Presence Intern', email, role: 'intern', passwordHash: await hashPassword(password) });
  const login = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await fetch(base + '/presence', { headers: { Cookie: cookie } })).status, 403, 'not for interns');

  const pause = () => new Promise((resolve) => setTimeout(resolve, 300));
  const now = async () => (await mentor('GET', '/presence')).body.people[user.id];
  const socket = new WebSocket(base.replace('http', 'ws') + '/live', {
    headers: { Origin: base.replace('/api', ''), Cookie: cookie },
  });
  await new Promise((resolve) => socket.once('open', resolve));
  await pause();
  assert.equal((await now()).online, true);
  socket.send('hidden'); // switched to another app
  await pause();
  assert.equal((await now()).online, false);
  assert.ok((await now()).lastSeenAt);
  socket.send('visible');
  await pause();
  assert.equal((await now()).online, true);
  const closed = new Promise((resolve) => socket.once('close', resolve));
  socket.close();
  await closed;
  await pause();
  assert.equal((await now()).online, false);
});

test('DHARA AI chat: errors reach the browser, the newest question is sent, limits hold', async () => {
  // A fresh intern, because earlier tests change the demo accounts.
  const account = { email: 'ai.chat@dhara.test', password: 'ai-chat-pass-123' };
  await User.create({ name: 'AI Intern', email: account.email, role: 'intern', passwordHash: await hashPassword(account.password) });
  const session = client();
  assert.equal((await session('POST', '/auth/login', account)).status, 200);
  const realFetch = globalThis.fetch;
  const before = { ...config.ai };
  let mode = 'ok';
  let sent;
  globalThis.fetch = async (url, options) => {
    if (!String(url).startsWith('https://api.cloudflare.com/')) return realFetch(url, options);
    sent = { url: String(url), body: JSON.parse(options.body) };
    if (mode === 'rejected') return new Response('{}', { status: 401 });
    if (!sent.body.stream) return Response.json({ success: true, result: { response: 'OK' } });
    return new Response('data: {"response":"fake answer"}\n\n', { status: 200 });
  };
  try {
    Object.assign(config.ai, { enabled: true });
    await session('PUT', '/ai/credentials/cloudflare', { secret: 'fake', accountId: 'fake-account' });
    await session('PUT', '/ai/preferences', { noticeVersion: 'ai-notice-v3', accepted: true });
    const testIt = () => session('POST', '/ai/credentials/cloudflare/test');
    assert.equal((await testIt()).status, 200);
    assert.ok(sent.url.endsWith('/ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast'), 'model name is written literally');

    const { conversation } = (await session('POST', '/ai/conversations', {})).body;
    // The reply stream, or the error message if the request was refused.
    const ask = async (message) => {
      const { body } = await session('POST', `/ai/conversations/${conversation.id}/messages`, { message });
      return typeof body === 'string' ? body : body.error;
    };
    for (let i = 1; i <= 25; i += 1) await ask(`question ${i}`);
    assert.equal(sent.body.messages.at(-1).content, 'question 25');

    mode = 'rejected';
    const failed = await ask('will fail');
    assert.match(failed, /event: error/);
    assert.match(failed, /invalid or revoked/);

    mode = 'ok';
    await testIt();

    assert.equal((await session('GET', '/ai/conversations/abc/messages')).status, 404);
  } finally {
    globalThis.fetch = realFetch;
    Object.assign(config.ai, before);
    await session('DELETE', '/ai/credentials/cloudflare');
  }
});

// Fresh people with their own logins, so these tests do not depend on earlier ones.
async function person(role, name, email, extra = {}) {
  const password = 'fresh-pass-12345';
  const user = await User.create({ name, email, role, passwordHash: await hashPassword(password), ...extra });
  const session = client();
  assert.equal((await session('POST', '/auth/login', { email, password })).status, 200);
  return { user, session };
}

// Stands in for OpenAI, Google and Groq, and remembers what was sent to them.
async function withFakeAI(answer, run) {
  const realFetch = globalThis.fetch;
  const before = { ...config.ai };
  const sent = [];
  globalThis.fetch = async (url, options) => {
    const address = String(url);
    if (!/api\.openai\.com|googleapis\.com|api\.groq\.com/.test(address)) return realFetch(url, options);
    if (options.headers.Authorization === 'Bearer wrong-key') {
      if (!address.includes('googleapis.com')) return new Response('{}', { status: 401 });
      return Response.json({ error: { message: 'Please pass a valid API key' } }, { status: 400 });
    }
    if (address.endsWith('/models')) {
      return Response.json({ data: [{ id: 'models/gemini-demo' }, { id: 'gpt-demo' }, { id: 'whisper-demo' }] });
    }
    const body = JSON.parse(options.body);
    sent.push({ address, body });
    const content = answer(body);
    if (!body.stream) return Response.json({ choices: [{ message: { content } }] });
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\ndata: [DONE]\n\n');
  };
  try {
    Object.assign(config.ai, { enabled: true });
    await run(sent);
  } finally {
    globalThis.fetch = realFetch;
    Object.assign(config.ai, before);
  }
}

async function connect(session, provider) {
  await session('PUT', '/ai/credentials/' + provider, { secret: 'fake-key' });
  const tested = await session('POST', '/ai/credentials/' + provider + '/test');
  assert.equal(tested.status, 200, provider);
  const chosen = await session('PUT', '/ai/preferences', {
    provider,
    model: tested.body.models[0],
    noticeVersion: 'ai-notice-v3',
    accepted: true,
  });
  assert.equal(chosen.status, 200, provider);
  return tested.body.models;
}

const chat = async (session, message) => {
  const { conversation } = (await session('POST', '/ai/conversations', {})).body;
  return session('POST', '/ai/conversations/' + conversation.id + '/messages', { message });
};

test('AI keys: each provider lists its own models; a wrong key does not log anyone out', async () => {
  const { session } = await person('intern', 'Keya Probe', 'keya.probe@dhara.test');
  await withFakeAI(() => 'ok', async (sent) => {
    assert.deepEqual(await connect(session, 'gemini'), ['gemini-demo']);
    assert.deepEqual(await connect(session, 'openai'), ['gpt-demo']);
    await chat(session, 'hello');
    assert.ok(sent.at(-1).address.startsWith('https://api.openai.com/v1/chat/completions'));
    assert.ok(sent.at(-1).body.max_completion_tokens);
    await session('PUT', '/ai/credentials/groq', { secret: 'wrong-key' });
    const bad = await session('POST', '/ai/credentials/groq/test');
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /invalid or revoked/);
    await session('PUT', '/ai/credentials/gemini', { secret: 'wrong-key' });
    assert.match((await session('POST', '/ai/credentials/gemini/test')).body.error, /invalid or revoked/);
    assert.equal((await session('PUT', '/ai/credentials/nobody', { secret: 'x' })).status, 404);
    const madeUp = { provider: 'openai', model: 'made-up', noticeVersion: 'ai-notice-v3', accepted: true };
    assert.equal((await session('PUT', '/ai/preferences', madeUp)).status, 400);
  });
});

test('AI privacy: no names, emails or phone numbers leave; each role gets its own records', async () => {
  const one = await person('intern', 'Zubin Private', 'zubin.private@dhara.test');
  const two = await person('intern', 'Ophelia Hidden', 'ophelia.hidden@dhara.test');
  const boss = await person('admin', 'Quentin Boss', 'quentin.boss@dhara.test');
  await withFakeAI(() => 'Noted', async (sent) => {
    await connect(one.session, 'groq');
    const reply = await chat(one.session, 'I am Zubin, mail zubin.private@dhara.test, call 98765 43210. Due 2026-12-05. Ask Ophelia Hidden.');
    assert.match(reply.body, /message.completed/);
    const toAI = JSON.stringify(sent.at(-1).body);
    for (const secret of ['Zubin', 'Private', 'Ophelia', 'Hidden', 'zubin.private', '98765 43210']) {
      assert.ok(!toAI.includes(secret), secret);
    }
    assert.ok(toAI.includes('2026-12-05'), 'dates are kept');
    assert.match(sent.at(-1).body.messages[0].content, /study coach/);
    assert.ok(!reply.body.includes('Ophelia Hidden'), 'an intern is not told who a code belongs to');
    assert.ok(reply.body.includes('Zubin Private'));

    await connect(boss.session, 'gemini');
    assert.equal((await boss.session('POST', '/ai/analysis')).status, 200);
    const records = sent.at(-1).body.messages[0].content;
    assert.match(records, /points=/);
    assert.ok(!records.includes('Zubin') && !records.includes('Quentin'));
    assert.equal((await one.session('POST', '/ai/analysis')).status, 403);
  });
});

test('AI pauses during a quiz', async () => {
  const learner = await person('intern', 'Yusuf Taker', 'yusuf.taker@dhara.test');
  const good = { category: 'Technical', type: 'single', prompt: 'Which pin is ground?', options: ['GND', '3V3'], correct: [0], marks: 1 };
  await withFakeAI(() => 'ok', async () => {
    await connect(learner.session, 'openai');
    await QuizAttempt.create({ user: learner.user._id, number: 1, questions: [good], deadline: new Date(Date.now() + 60000) });
    const paused = await chat(learner.session, 'what is the answer?');
    assert.equal(paused.status, 403);
    assert.match(paused.body.error, /quiz/);
  });
});

test('the Cloudflare security check guards sign-up and log-in when it is switched on', async () => {
  const realFetch = globalThis.fetch;
  const before = { ...config.turnstile };
  const asked = [];
  let verdict = { success: true };
  globalThis.fetch = async (url, options) => {
    if (!String(url).includes('challenges.cloudflare.com')) return realFetch(url, options);
    asked.push(String(options.body));
    if (verdict === 'down') throw new Error('offline');
    return Response.json(verdict);
  };
  try {
    // Off by default: nothing is asked of anybody.
    assert.equal((await client()('GET', '/human-check')).body.siteKey, '');
    Object.assign(config.turnstile, { siteKey: 'public-site-key', secretKey: 'private-secret' });
    assert.equal((await client()('GET', '/human-check')).body.siteKey, 'public-site-key');
    assert.ok(!JSON.stringify((await client()('GET', '/human-check')).body).includes('private-secret'));

    const login = { email: 'new.mentor@dhara.test', password: DEMO.admin.password };
    const missing = await client()('POST', '/auth/login', login);
    assert.equal(missing.status, 400);
    assert.equal(asked.length, 0, 'no token, so Cloudflare is not even asked');
    assert.equal((await client()('POST', '/auth/signup', { email: 'x@dhara.test' })).status, 400);

    verdict = { success: false };
    assert.equal((await client()('POST', '/auth/login', { ...login, humanToken: 'bad' })).status, 400);
    verdict = 'down';
    assert.equal((await client()('POST', '/auth/login', { ...login, humanToken: 'any' })).status, 503);

    verdict = { success: true };
    const ok = await client()('POST', '/auth/login', { ...login, humanToken: 'good' });
    assert.equal(ok.status, 200);
    assert.match(asked.at(-1), /secret=private-secret/);
    assert.match(asked.at(-1), /response=good/);
  } finally {
    globalThis.fetch = realFetch;
    Object.assign(config.turnstile, before);
  }
});

test('credit points: everyone sees their own, only the Cohort Admin sees all', async () => {
  const learner = await person('intern', 'Nila Scorer', 'nila.scorer@dhara.test');
  const guide = await person('mentor', 'Omar Guide', 'omar.guide@dhara.test');
  const boss = await person('admin', 'Rhea Lead', 'rhea.lead@dhara.test');
  const mine = (await learner.session('GET', '/insights/me')).body.me;
  assert.equal(mine.name, 'Nila Scorer');
  assert.equal(mine.points.total, Math.max(0, mine.points.parts.reduce((sum, p) => sum + p.points, 0)));
  assert.equal((await learner.session('GET', '/insights')).status, 403);
  assert.equal((await guide.session('GET', '/insights')).status, 403);
  assert.equal((await guide.session('GET', '/insights/me')).body.me.role, 'mentor');
  const all = (await boss.session('GET', '/insights')).body.people;
  assert.ok(all.some((p) => p.role === 'mentor') && all.some((p) => p.role === 'intern'));
});

test('AI switches to the next model, then the next company, when one fails', async () => {
  const { session } = await person('admin', 'Farah Switch', 'farah.switch@dhara.test');
  const realFetch = globalThis.fetch;
  const before = { ...config.ai };
  const broken = new Map(); // model -> status it answers with
  const asked = [];
  const good = JSON.stringify({ questions: [{ category: 'Technical', type: 'text', prompt: 'Why ground a circuit?', marks: 2 }] });
  globalThis.fetch = async (url, options) => {
    const address = String(url);
    if (!/googleapis\.com|api\.groq\.com|openrouter\.ai/.test(address)) return realFetch(url, options);
    if (address.endsWith('/key')) return Response.json({ data: {} });
    if (address.endsWith('/models')) {
      const ids = address.includes('googleapis')
        ? ['models/gemini-3.0-flash', 'models/gemini-3.0-pro', 'models/gemini-3.0-flash-lite']
        : address.includes('openrouter') ? ['paid/model-400b', 'free/model-8b:free', 'free/model-70b:free'] : ['small-8b', 'big-120b'];
      return Response.json({ data: ids.map((id) => ({ id })) });
    }
    const { model, stream } = JSON.parse(options.body);
    asked.push(model);
    if (broken.get(model) === 'rubbish') return Response.json({ choices: [{ message: { content: 'no quiz here' } }] });
    if (broken.has(model)) return new Response('{}', { status: broken.get(model) });
    if (!stream) return Response.json({ choices: [{ message: { content: good } }] });
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: 'from ' + model } }] }) + '\n\n');
  };
  try {
    Object.assign(config.ai, { enabled: true });
    for (const id of ['groq', 'gemini', 'openrouter']) {
      await session('PUT', '/ai/credentials/' + id, { secret: 'fake-key' });
      assert.equal((await session('POST', '/ai/credentials/' + id + '/test')).status, 200, id);
    }
    await session('PUT', '/ai/preferences', { noticeVersion: 'ai-notice-v3', accepted: true });
    const order = (await session('GET', '/ai/config')).body.chain.map((c) => c.model);
    assert.deepEqual(order, [
      'gemini-3.0-pro', 'gemini-3.0-flash', 'gemini-3.0-flash-lite',
      'free/model-70b:free', 'free/model-8b:free', 'big-120b', 'small-8b',
    ]);

    broken.set('gemini-3.0-pro', 429);
    const first = await chat(session, 'hello');
    assert.match(first.body, /from gemini-3\.0-flash/);
    assert.match(first.body, /"skipped":1/);
    asked.length = 0;
    await chat(session, 'again');
    assert.deepEqual(asked, ['gemini-3.0-flash'], 'the exhausted model is not asked again straight away');

    // A rejected key skips that whole company; a useless answer moves on too.
    broken.set('gemini-3.0-flash', 401);
    broken.set('free/model-70b:free', 503);
    asked.length = 0;
    const draft = await session('POST', '/ai/analysis');
    assert.equal(draft.status, 200);
    assert.equal(draft.body.answeredBy.model, 'free/model-8b:free');
    assert.deepEqual(asked, ['gemini-3.0-flash', 'free/model-70b:free', 'free/model-8b:free']);
    const now = (await session('GET', '/ai/config')).body;
    assert.equal(now.providers.find((p) => p.id === 'gemini').credential.status, 'invalid');

    for (const model of order) broken.set(model, 503);
    const none = await chat(session, 'anyone?');
    assert.match(none.body, /None of your 4 models could answer/);

    // A pinned model is tried first.
    broken.clear();
    await session('PUT', '/ai/preferences', { provider: 'groq', model: 'small-8b', noticeVersion: 'ai-notice-v3', accepted: true });
    assert.equal((await session('GET', '/ai/config')).body.chain.length, 4);
  } finally {
    globalThis.fetch = realFetch;
    Object.assign(config.ai, before);
  }
});

test('the question pool is complete and every question is well formed', () => {
  for (const [category, need] of countsPerCategory()) {
    assert.ok(POOL[category].length >= need * 2, `${category} has enough for two different attempts`);
  }
  const ids = new Set();
  for (const list of Object.values(POOL)) {
    for (const q of list) {
      assert.ok(!ids.has(q.id), 'ids are unique');
      ids.add(q.id);
      assert.ok(q.prompt.trim());
      assert.equal(q.options.length, 4);
      assert.equal(new Set(q.options.map((o) => o.trim())).size, 4, `distinct options: ${q.prompt}`);
    }
  }
});

test('a generated attempt has 25 questions in the 40/40/20 mix, and the second never repeats the first', () => {
  const first = makeQuestions();
  assert.equal(first.length, 25);
  const count = (list, category) => list.filter((q) => q.category === category).length;
  assert.deepEqual(countsPerCategory().map(([c]) => count(first, c)), [10, 10, 5]);
  const second = makeQuestions(new Set(first.map((q) => q.pool)));
  const used = new Set(first.map((q) => q.pool));
  assert.ok(second.every((q) => !used.has(q.pool)));
  for (const q of first) {
    const original = Object.values(POOL).flat().find((o) => o.id === q.pool);
    assert.equal(q.options[q.correct[0]], original.options[0], 'the right answer follows its option');
  }
});

test('interns are told how many days are left before a due date', () => {
  assert.equal(daysUntil(today()), 0);
  assert.equal(daysUntil(''), null);
  assert.equal(daysUntil('2000-01-02') - daysUntil('2000-01-01'), 1);
});

test('nobody can edit another person\'s personal details, whatever their rank', async () => {
  const boss = client();
  await boss('POST', '/auth/login', { email: 'new.mentor@dhara.test', password: DEMO.admin.password });
  const mentor = await quizMentor();
  const intern = await User.create({
    name: 'Own Details', email: 'own@dhara.test', role: 'intern', passwordHash: await hashPassword(DEMO.internPassword),
  });
  const guide = await User.findOne({ email: 'quiz.mentor@dhara.test' });
  const changes = [{ name: 'Renamed' }, { email: 'taken.over@dhara.test' }, { college: 'Elsewhere' }, { batch: 'B', name: 'Renamed' }];
  for (const change of changes) {
    assert.equal((await boss('PATCH', `/interns/${intern.id}`, change)).status, 403);
    assert.equal((await mentor('PATCH', `/interns/${intern.id}`, change)).status, 403);
    assert.equal((await boss('PATCH', `/mentors/${guide.id}`, change)).status, 403);
  }
  const kept = await User.findById(intern.id);
  assert.deepEqual([kept.name, kept.email, kept.batch], ['Own Details', 'own@dhara.test', '']);
  assert.equal((await User.findById(guide.id)).name, 'Quiz Mentor');
  // Passwords too: there is no way to reset another person's.
  assert.equal((await boss('POST', `/interns/${intern.id}/reset-password`)).status, 404);
  assert.equal((await boss('POST', `/mentors/${guide.id}/reset-password`)).status, 404);
  // The batch is not a personal detail.
  assert.equal((await boss('PATCH', `/interns/${intern.id}`, { batch: 'Practice Batch' })).status, 200);
});

test('mentors can permanently delete an intern, only after both confirmations', async () => {
  const mentor = await quizMentor();
  const email = 'forever@dhara.test';
  const target = await User.create({
    name: 'Forever Gone', email, role: 'intern', passwordHash: await hashPassword(DEMO.internPassword),
  });
  const other = await User.create({
    name: 'Stays Here', email: 'stays@dhara.test', role: 'intern', passwordHash: await hashPassword(DEMO.internPassword),
  });
  const assignment = await Assignment.create({
    title: 'Practice', topic: 'IoT Fundamentals', description: 'Made up.', assignedTo: [target._id, other._id],
  });
  await Submission.create({ assignment: assignment._id, intern: target._id, answer: 'x', submittedAt: new Date() });
  const session = await Session.create({
    title: 'Practice', date: today(),
    records: [{ intern: target._id, status: 'present' }, { intern: other._id, status: 'late' }],
  });
  const conversation = await AIConversation.create({ owner: target._id, title: 'Practice' });
  await AIMessage.create({ conversation: conversation._id, sequence: 1, role: 'user', content: 'Hello' });
  const theirs = client();
  await theirs('POST', '/auth/login', { email, password: DEMO.internPassword });

  const good = { confirmEmail: ' Forever@dhara.test ', password: 'quiz-mentor-pass' };
  const remove = (who, body) => who('DELETE', `/interns/${target.id}`, body);
  assert.equal((await remove(theirs, good)).status, 403, 'interns cannot delete');
  assert.equal((await remove(client(), good)).status, 401);
  assert.equal((await remove(mentor, undefined)).status, 400);
  assert.equal((await remove(mentor, { ...good, confirmEmail: other.email })).status, 400);
  assert.equal((await remove(mentor, { confirmEmail: email })).status, 400);
  assert.equal((await remove(mentor, { ...good, password: 'wrong-password-1' })).status, 403);
  assert.ok(await User.exists({ _id: target._id }), 'nothing is removed without both confirmations');
  assert.equal((await mentor('GET', '/auth/me')).status, 200, 'a wrong password does not log the mentor out');

  assert.equal((await remove(mentor, good)).status, 200);
  assert.equal(await User.exists({ _id: target._id }), null);
  assert.equal(await Submission.countDocuments({ intern: target._id }), 0);
  assert.equal(await LoginRecord.countDocuments({ user: target._id }), 0);
  assert.equal(await AIConversation.countDocuments({ owner: target._id }), 0);
  assert.equal(await AIMessage.countDocuments({ conversation: conversation._id }), 0);
  assert.deepEqual((await Assignment.findById(assignment._id)).assignedTo.map(String), [other.id]);
  assert.deepEqual((await Session.findById(session._id)).records.map((r) => String(r.intern)), [other.id]);
  assert.equal((await theirs('GET', '/auth/me')).status, 401);
  assert.equal((await remove(mentor, good)).status, 404);

  // The Cohort Admin can see who did it; mentors cannot.
  assert.equal((await mentor('GET', '/interns/deletions')).status, 403);
  const boss = client();
  await boss('POST', '/auth/login', { email: 'new.mentor@dhara.test', password: DEMO.admin.password });
  const { deletions } = (await boss('GET', '/interns/deletions')).body;
  const entry = deletions.filter((d) => d.intern === target.id);
  assert.equal(entry.length, 1);
  assert.deepEqual(
    [entry[0].internName, entry[0].byName, entry[0].byRole],
    ['Forever Gone', 'Quiz Mentor', 'mentor'],
  );
  assert.ok(!JSON.stringify(entry).includes(email), 'the history keeps no contact details');
});

test('AI replies get real names back, even with odd dashes and short lists', async () => {
  const { restoreNames } = await import('../src/ai/pseudonym.js');
  const names = { 'Intern-5C09': 'Asha', 'Intern-1907': 'Ravi', 'Intern-7834': 'Meera', 'Mentor-8D53': 'Guide' };
  assert.equal(restoreNames('Intern‑5C09 did well', names), 'Asha did well');
  assert.equal(restoreNames('Intern-5C09, 1907 and 7834', names), 'Asha, Ravi and Meera');
  assert.equal(restoreNames('mentor–8d53', names), 'Guide');
  assert.equal(restoreNames('Intern-FFFF stays', names), 'Intern-FFFF stays');
});

test('agenda: private events, deadlines and checks', async () => {
  const tomorrow = new Date(Date.parse(today()) + 86_400_000).toISOString().slice(0, 10);
  const range = `from=${today()}&to=${tomorrow}`;
  assert.equal((await client()('GET', `/agenda?${range}`)).status, 401);

  const a = client();
  const b = admin; // a different person: the Cohort Admin, already logged in above
  await a('POST', '/auth/login', { email: DEMO.interns[0].email, password: DEMO.internPassword });

  const created = await a('POST', '/agenda', { title: 'Soldering lab', kind: 'meeting', date: tomorrow, time: '14:30' });
  assert.equal(created.status, 201);
  const id = created.body.event.id;

  // Bad input is refused.
  assert.equal((await a('POST', '/agenda', { title: '', date: tomorrow })).status, 400);
  assert.equal((await a('POST', '/agenda', { title: 'x', date: 'not-a-date' })).status, 400);
  assert.equal((await a('POST', '/agenda', { title: 'x', date: tomorrow, time: '25:99' })).status, 400);
  assert.equal((await a('POST', '/agenda', { title: 'x', date: tomorrow, kind: 'party' })).status, 400);
  assert.equal((await a('GET', `/agenda?from=2020-01-01&to=2024-01-01`)).status, 400);

  // Only the owner sees or changes it.
  const mine = await a('GET', `/agenda?${range}`);
  assert.equal(mine.status, 200, JSON.stringify(mine.body));
  assert.ok(mine.body.events.some((e) => e.id === id));
  assert.ok(!(await b('GET', `/agenda?${range}`)).body.events.some((e) => e.id === id));
  assert.equal((await b('PATCH', `/agenda/${id}`, { done: true })).status, 404);
  assert.equal((await b('DELETE', `/agenda/${id}`)).status, 404);

  // Tick it off, edit it, then remove it.
  assert.equal((await a('PATCH', `/agenda/${id}`, { done: true })).body.event.done, true);
  const edited = await a('PATCH', `/agenda/${id}`, { title: 'Soldering lab 2', date: tomorrow, kind: 'event' });
  assert.equal(edited.body.event.title, 'Soldering lab 2');
  assert.equal((await a('GET', '/agenda/upcoming')).status, 200);
  assert.equal((await a('DELETE', `/agenda/${id}`)).status, 200);
  assert.ok(!(await a('GET', `/agenda?${range}`)).body.events.some((e) => e.id === id));

  // An assignment due in range shows up as a deadline for the assigned intern only.
  const internRecord = await User.findOne({ email: DEMO.interns[0].email });
  const made = await Assignment.create({
    title: 'Agenda test task',
    topic: (await Assignment.findOne()).topic,
    description: 'x',
    dueDate: tomorrow,
    assignedTo: [internRecord._id],
    createdBy: internRecord._id,
  });
  const seen = (await a('GET', `/agenda?${range}`)).body.deadlines.find((d) => d.id === String(made._id));
  assert.ok(seen && seen.status === 'pending');
  assert.ok((await b('GET', `/agenda?${range}`)).body.deadlines.some((d) => d.id === String(made._id)));
  await made.deleteOne();
});

test('meetings: schedule, 5-minute check-in link, feedback and automatic absences', async () => {
  const a = client();
  await a('POST', '/auth/login', { email: DEMO.interns[0].email, password: DEMO.internPassword });

  // Scheduling is for staff, and the link must be a real web address.
  assert.equal((await a('POST', '/attendance', { title: 'x', date: today() })).status, 403);
  assert.equal((await admin('POST', '/attendance', { title: 'Bad', date: today(), link: 'javascript:alert(1)' })).status, 400);
  assert.equal((await admin('POST', '/attendance', { title: 'Bad', date: today(), time: '99:99' })).status, 400);
  const made = await admin('POST', '/attendance', { title: 'Weekly sync', date: today(), time: '16:00', link: 'https://meet.example.com/abc' });
  assert.equal(made.status, 201);
  const id = made.body.session._id;

  // The meeting shows on everyone's agenda; interns cannot make links.
  const agenda = await a('GET', `/agenda?from=${today()}&to=${today()}`);
  assert.ok(agenda.body.meetings.some((m) => m.id === id && m.link === 'https://meet.example.com/abc'));
  assert.equal((await a('POST', `/attendance/${id}/checkin-link`)).status, 403);

  // Nothing opens before staff make a link.
  assert.equal((await client()('GET', '/checkin/not-a-real-token')).status, 404);
  const link = await admin('POST', `/attendance/${id}/checkin-link`);
  assert.equal(link.status, 201);
  const token = link.body.path.split('/').pop();
  const visitor = client();
  assert.equal((await visitor('GET', `/checkin/${token}`)).body.title, 'Weekly sync');

  // Checking in needs real credentials and a rating.
  const good = { email: DEMO.interns[0].email, password: DEMO.internPassword, rating: 4, feedback: 'Clear and useful' };
  assert.equal((await visitor('POST', `/checkin/${token}`, { ...good, password: 'wrong-password-1' })).status, 401);
  assert.equal((await visitor('POST', `/checkin/${token}`, { ...good, rating: 0 })).status, 400);
  assert.equal((await visitor('POST', `/checkin/${token}`, { ...good, rating: 6 })).status, 400);
  assert.equal((await visitor('POST', `/checkin/${token}`, { ...good, email: DEMO.admin.email })).status, 401, 'staff are not interns');
  assert.equal((await visitor('POST', `/checkin/${token}`, good)).status, 201);
  assert.equal((await visitor('POST', `/checkin/${token}`, good)).status, 409, 'only once');
  assert.equal((await visitor('GET', '/auth/me')).status, 401, 'checking in does not log anyone in');

  // Attendance updated by itself; staff see the rating and the words.
  const mine = await a('GET', '/attendance');
  assert.equal(mine.body.sessions.find((s) => s._id === id).status, 'present');
  const feedback = await admin('GET', `/attendance/${id}/feedback`);
  assert.deepEqual(feedback.body.feedback.map((f) => [f.rating, f.feedback]), [[4, 'Clear and useful']]);
  assert.equal((await a('GET', `/attendance/${id}/feedback`)).status, 403);

  // When the link runs out, nobody can use it and everyone else becomes absent.
  await Session.updateOne({ _id: id }, { $set: { 'checkIn.expiresAt': new Date(Date.now() - 1000) } });
  assert.equal((await visitor('GET', `/checkin/${token}`)).status, 410);
  const list = await admin('GET', '/attendance');
  const session = list.body.sessions.find((s) => s._id === id);
  assert.equal(session.averageRating, 4);
  const others = await User.find({ role: 'intern', pending: { $ne: true }, active: { $ne: false }, email: { $ne: DEMO.interns[0].email } }).select('_id').lean();
  for (const o of others) {
    assert.equal(session.records.find((r) => String(r.intern) === String(o._id))?.status, 'absent');
  }
  await Session.deleteOne({ _id: id });
});

test('AI keys pasted with quotes, a Bearer prefix or spaces are cleaned, and refusals say why', async () => {
  const sha = (text) => createHash('sha256').update(text).digest('hex').slice(-8);
  const saved = await admin('PUT', '/ai/credentials/groq', { secret: '  "Bearer gsk_abc 123\n456"  ' });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.credential.fingerprint, `...${sha('gsk_abc123456')}`);
  await admin('DELETE', '/ai/credentials/groq');

  const before = { ...config.ai };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (!String(url).startsWith('https://api.cloudflare.com/')) return realFetch(url, options);
    return new Response(JSON.stringify({ errors: [{ message: 'Authentication error' }] }), { status: 403 });
  };
  try {
    Object.assign(config.ai, { enabled: true });
    await admin('PUT', '/ai/credentials/cloudflare', { secret: 'fake', accountId: 'fake-account' });
    const refused = await admin('POST', '/ai/credentials/cloudflare/test');
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /invalid or revoked/);
    assert.match(refused.body.error, /Authentication error/);
    assert.match(refused.body.error, /Workers AI permission/);
    assert.doesNotMatch(refused.body.error, /fake/);
  } finally {
    globalThis.fetch = realFetch;
    Object.assign(config.ai, before);
    await admin('DELETE', '/ai/credentials/cloudflare');
  }
});

// A person made directly in the database, with a raw (fetch-style) login.
async function rawPerson(role, name, email, extra = {}) {
  const password = 'fresh-pass-12345';
  const user = await User.create({ name, email, role, passwordHash: await hashPassword(password), ...extra });
  return { user, id: user.id, raw: await rawSession(email, password) };
}

// Sends a certificate the way the web page does: the bytes are the body, the details a header.
const uploadCertificate = (raw, details, bytes) =>
  raw('/certificates/file', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Resource': encodeURIComponent(JSON.stringify(details)),
    },
    body: bytes,
  });

test('certificates: staff upload them, interns see only their own file', async () => {
  assert.equal((await fetch(`${base}/certificates`)).status, 401);
  const boss = await rawPerson('mentor', 'Cert Mentor', 'cert-mentor@dhara.test');
  const mine = await rawPerson('intern', 'Cert Intern', 'cert-intern@dhara.test');
  const other = await rawPerson('intern', 'Other Intern', 'cert-other@dhara.test');
  const pdf = Buffer.from('%PDF-1.4\nthe real certificate\n%%EOF');
  const details = { intern: mine.id, title: 'Completion certificate', note: 'Soil-moisture node', filename: 'asha.pdf' };

  // Interns cannot upload. Odd types, fake files and unknown interns are refused.
  assert.equal((await uploadCertificate(mine.raw, details, pdf)).status, 403);
  assert.equal((await uploadCertificate(boss.raw, { ...details, intern: 'nope' }, pdf)).status, 404);
  assert.equal((await uploadCertificate(boss.raw, { ...details, filename: 'x.html' }, Buffer.from('<script>1</script>'))).status, 400);
  assert.equal((await uploadCertificate(boss.raw, { ...details, filename: 'x.zip' }, Buffer.from([0x50, 0x4b, 3, 4]))).status, 400);
  assert.equal((await uploadCertificate(boss.raw, { ...details, filename: 'fake.pdf' }, Buffer.from('not a pdf'))).status, 400);
  assert.equal((await uploadCertificate(boss.raw, { ...details, issuedOn: '2026-13-40' }, pdf)).status, 400);
  assert.equal((await uploadCertificate(boss.raw, { ...details, title: '' }, pdf)).status, 400);

  const issued = await uploadCertificate(boss.raw, details, pdf);
  assert.equal(issued.status, 201);
  const cert = (await issued.json()).certificate;
  assert.equal(cert.file.name, 'asha.pdf');
  assert.equal(cert.file.inline, true);

  // The intern sees it (and was told) and gets exactly the bytes that were uploaded.
  const listed = (await (await mine.raw('/certificates')).json()).certificates;
  assert.ok(listed.some((c) => c.id === cert.id));
  assert.ok((await (await mine.raw('/notifications')).json()).items.some((n) => n.link === '/certificates'));
  const saved = await mine.raw(`/certificates/${cert.id}/file?download=1`);
  assert.equal(saved.status, 200);
  assert.equal(saved.headers.get('x-content-type-options'), 'nosniff');
  assert.match(saved.headers.get('content-disposition'), /^attachment/);
  assert.deepEqual(Buffer.from(await saved.arrayBuffer()), pdf);
  assert.match((await mine.raw(`/certificates/${cert.id}/file`)).headers.get('content-disposition'), /^inline/);

  // Another intern sees nothing of it, not even the file.
  assert.equal(((await (await other.raw('/certificates')).json()).certificates).length, 0);
  assert.equal((await other.raw(`/certificates/${cert.id}/file`)).status, 404);
  assert.equal((await fetch(`${base}/certificates/${cert.id}/file`)).status, 401);
  // Staff see everything.
  assert.ok(((await (await boss.raw('/certificates')).json()).certificates).some((c) => c.id === cert.id));

  // The old generated certificates and public "verify" page are gone; only staff can withdraw one.
  assert.equal((await fetch(`${base}/certificates/verify/${cert.code}`)).status, 401);
  assert.equal((await mine.raw(`/certificates/${cert.id}`, { method: 'DELETE' })).status, 403);
  assert.equal((await boss.raw(`/certificates/${cert.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await mine.raw(`/certificates/${cert.id}/file`)).status, 404);
  assert.equal(await CertificateFile.countDocuments({ certificate: cert.id }), 0);
});

test('interns: the most recently approved come first', async () => {
  const first = await rawPerson('intern', 'Sort First', 'sort-first@dhara.test', { pending: true });
  const second = await rawPerson('intern', 'Sort Second', 'sort-second@dhara.test', { pending: true });
  assert.equal((await admin('POST', `/interns/requests/${first.id}/approve`)).status, 200);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal((await admin('POST', `/interns/requests/${second.id}/approve`)).status, 200);
  const names = (await admin('GET', '/interns')).body.interns.map((i) => i.name);
  assert.ok(names.indexOf('Sort Second') < names.indexOf('Sort First'), 'newest approval first');
  assert.equal(names[0], 'Sort Second', 'and ahead of everyone approved before');
  const added = await admin('POST', '/interns', { name: 'Sort Added', email: 'sort-added@dhara.test' });
  assert.equal(added.status, 201);
  assert.equal((await admin('GET', '/interns')).body.interns[0].name, 'Sort Added', 'an intern added by hand counts as just approved');
});

test('security: accounts that are not approved cannot see meetings or certificates', async () => {
  const day = today();
  const range = `from=${day}&to=${day}`;
  // A meeting with a join link exists.
  const made = await admin('POST', '/attendance', { title: 'Private sync', date: day, link: 'https://meet.example.com/secret-room' });
  assert.equal(made.status, 201);

  const waiting = await person('intern', 'Waiting Person', 'sec-waiting@dhara.test', { pending: true });
  const rejected = await person('intern', 'Rejected Person', 'sec-rejected@dhara.test', { pending: true, rejected: true });
  const gone = await person('mentor', 'Former Mentor', 'sec-former@dhara.test', { active: false });
  for (const who of [waiting, rejected, gone]) {
    const name = who.user.name;
    assert.equal((await who.session('GET', `/agenda?${range}`)).status, 403, `${name} must not read the agenda`);
    assert.equal((await who.session('GET', '/agenda/upcoming')).status, 403, `${name} must not read upcoming`);
    assert.equal((await who.session('POST', '/agenda', { title: 'x', date: day })).status, 403, `${name} must not write`);
    assert.equal((await who.session('GET', '/certificates')).status, 403, `${name} must not list certificates`);
  }
  // An approved intern still can.
  const ok = await loginAs({ email: DEMO.interns[0].email, password: DEMO.internPassword });
  assert.equal((await ok('GET', `/agenda?${range}`)).status, 200);
  await admin('DELETE', `/attendance/${made.body.session?._id ?? made.body._id}`);
});

test('security: only real push-service addresses are accepted for notifications', async () => {
  const { isPushEndpoint } = await import('../src/utils/pushHosts.js');
  for (const good of [
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
    'https://web.push.apple.com/abc',
  ]) {
    assert.equal(isPushEndpoint(good), true, good);
  }
  for (const bad of [
    'http://fcm.googleapis.com/x', // not https
    'https://127.0.0.1/x',
    'https://localhost/x',
    'https://169.254.169.254/latest/meta-data',
    'https://internal.example.com/hook',
    'https://fcm.googleapis.com.evil.example/x', // look-alike
    'https://evilfcm.googleapis.com@evil.example/x', // credentials trick
    'https://fcm.googleapis.com:8443/x', // odd port
    'not a url',
  ]) {
    assert.equal(isPushEndpoint(bad), false, bad);
  }
});

test('security: easy-to-guess passwords are refused', async () => {
  const { password } = await import('../src/utils/http.js');
  for (const weak of ['password123', '1234567890', 'aaaaaaaaaaaa', 'qwertyuiop', 'Password1234']) {
    assert.throws(() => password(weak), /too easy to guess|at least 10/, weak);
  }
  assert.equal(password('Rain-Falls-On-Hills-7'), 'Rain-Falls-On-Hills-7');
});

test('security: answers are never cached and risky browser features are switched off', async () => {
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(res.headers.get('permissions-policy'), /camera=\(\)/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('access-control-allow-origin'), null, 'no other website may read the API');
});

// Posts JSON the way the web page does, with a raw (fetch-style) session.
const sendJson = (raw, method, url, body) =>
  raw(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const sayInChat = (raw, text) => sendJson(raw, 'POST', '/chat/messages', { text });

test('group chat: everyone talks, upper members keep control', async () => {
  assert.equal((await fetch(`${base}/chat`)).status, 401);
  const boss = await rawPerson('mentor', 'Chat Mentor', 'chat-mentor@dhara.test');
  const asha = await rawPerson('intern', 'Chat Asha', 'chat-asha@dhara.test');
  const ravi = await rawPerson('intern', 'Chat Ravi', 'chat-ravi@dhara.test');
  const waiting = await rawPerson('intern', 'Chat Waiting', 'chat-waiting@dhara.test', { pending: true });
  assert.equal((await waiting.raw('/chat')).status, 403, 'applicants are not members yet');

  // Everyone can write; empty and over-long messages are refused.
  const hello = (await (await sayInChat(asha.raw, 'Hello team <b>hi</b>')).json()).message;
  assert.equal(hello.text, 'Hello team <b>hi</b>', 'text is kept as typed (the page shows it as plain text)');
  assert.equal(hello.mine, true);
  assert.equal((await sayInChat(asha.raw, '   ')).status, 400);
  assert.equal((await sayInChat(asha.raw, 'x'.repeat(2001))).status, 400);
  const seen = await (await ravi.raw('/chat')).json();
  assert.ok(seen.messages.some((m) => m.id === hello.id && m.mine === false && m.authorName === 'Chat Asha'));
  assert.equal(seen.canModerate, false);
  assert.equal((await (await boss.raw('/chat')).json()).canModerate, true);

  // The upper members can lock the chat; interns cannot touch the lock.
  assert.equal((await sendJson(asha.raw, 'PUT', '/chat/lock', { locked: true })).status, 403);
  assert.equal((await sendJson(boss.raw, 'PUT', '/chat/lock', { locked: true })).status, 200);
  assert.equal((await sayInChat(asha.raw, 'still here?')).status, 403);
  assert.equal((await sayInChat(boss.raw, 'Quiet please')).status, 201, 'mentors can still post');
  assert.equal((await (await ravi.raw('/chat')).json()).locked, true);
  assert.equal((await sendJson(boss.raw, 'PUT', '/chat/lock', { locked: false })).status, 200);
  assert.equal((await sayInChat(asha.raw, 'back again')).status, 201);

  // Polls: only the upper members start them.
  const ask = { question: 'Which day for the demo?', options: ['Monday', 'Tuesday', 'Friday'] };
  assert.equal((await sendJson(asha.raw, 'POST', '/chat/polls', ask)).status, 403);
  assert.equal((await sendJson(boss.raw, 'POST', '/chat/polls', { ...ask, options: ['Only one'] })).status, 400);
  assert.equal((await sendJson(boss.raw, 'POST', '/chat/polls', { ...ask, options: ['Same', 'Same'] })).status, 400, 'duplicate answers collapse into one');
  const poll = (await (await sendJson(boss.raw, 'POST', '/chat/polls', ask)).json()).message;
  assert.equal(poll.poll.options.length, 3);
  assert.ok((await (await ravi.raw('/notifications')).json()).items.some((n) => n.link === '/chat'), 'members hear about a new poll');

  // Voting: one answer at a time, changeable, counted, and nobody sees who voted for what.
  const vote = (who, options) => sendJson(who.raw, 'POST', `/chat/polls/${poll.id}/vote`, { options });
  assert.equal((await vote(asha, [0])).status, 200);
  assert.equal((await vote(ravi, [0])).status, 200);
  assert.equal((await vote(asha, [0, 1])).status, 400, 'a single-choice poll takes one answer');
  assert.equal((await vote(asha, [9])).status, 400);
  assert.equal((await vote(asha, ['0'])).status, 400);
  const changed = (await (await vote(asha, [2])).json()).message.poll;
  assert.deepEqual(changed.options.map((o) => o.count), [1, 0, 1]);
  assert.equal(changed.total, 2);
  assert.deepEqual(changed.options.map((o) => o.mine), [false, false, true]);
  assert.ok(!JSON.stringify(changed).includes(asha.id), 'votes are anonymous to everyone');
  assert.deepEqual((await (await vote(asha, [])).json()).message.poll.options.map((o) => o.count), [1, 0, 0]);

  // Only the upper members close a poll, and then nobody can vote.
  assert.equal((await sendJson(asha.raw, 'POST', `/chat/polls/${poll.id}/close`, {})).status, 403);
  assert.equal((await sendJson(boss.raw, 'POST', `/chat/polls/${poll.id}/close`, {})).status, 200);
  assert.equal((await vote(ravi, [1])).status, 409);
  const multi = (await (await sendJson(boss.raw, 'POST', '/chat/polls', { ...ask, multiple: true })).json()).message;
  assert.equal((await sendJson(ravi.raw, 'POST', `/chat/polls/${multi.id}/vote`, { options: [0, 2] })).status, 200);

  // Files: any member may attach one; unsafe and zip files are refused; every member can open it.
  const pdf = Buffer.from('%PDF-1.4 chat file');
  const attach = (who, filename, bytes, extra = {}) =>
    who.raw('/chat/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Resource': encodeURIComponent(JSON.stringify({ filename, ...extra })) },
      body: bytes,
    });
  const sent = await attach(asha, 'notes.pdf', pdf, { text: 'My notes' });
  assert.equal(sent.status, 201);
  const filePost = (await sent.json()).message;
  assert.equal(filePost.file.name, 'notes.pdf');
  assert.equal(filePost.text, 'My notes');
  assert.equal((await attach(asha, 'page.html', Buffer.from('<script>1</script>'))).status, 400);
  assert.equal((await attach(asha, 'a.zip', Buffer.from([0x50, 0x4b, 3, 4]))).status, 400);
  assert.equal((await attach(asha, 'fake.pdf', Buffer.from('nope'))).status, 400);
  const opened = await ravi.raw(`/chat/files/${filePost.id}?download=1`);
  assert.equal(opened.status, 200);
  assert.equal(opened.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await opened.arrayBuffer()), pdf);
  assert.equal((await fetch(`${base}/chat/files/${filePost.id}`)).status, 401);
  assert.equal((await waiting.raw(`/chat/files/${filePost.id}`)).status, 403);

  // Pinning belongs to the upper members.
  assert.equal((await sendJson(asha.raw, 'PATCH', `/chat/messages/${hello.id}/pin`, { pinned: true })).status, 403);
  assert.equal((await sendJson(boss.raw, 'PATCH', `/chat/messages/${hello.id}/pin`, { pinned: true })).status, 200);
  assert.ok((await (await ravi.raw('/chat')).json()).pinned.some((m) => m.id === hello.id));

  // Deleting: your own, or anything if you are staff. A deleted file's bytes go too.
  assert.equal((await ravi.raw(`/chat/messages/${hello.id}`, { method: 'DELETE' })).status, 403);
  assert.equal((await asha.raw(`/chat/messages/${filePost.id}`, { method: 'DELETE' })).status, 200);
  assert.equal(await ChatFile.countDocuments({ message: filePost.id }), 0);
  assert.equal((await boss.raw(`/chat/messages/${hello.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await boss.raw(`/chat/messages/${hello.id}`, { method: 'DELETE' })).status, 404);

  // Older messages load in pages.
  const page = await (await ravi.raw('/chat')).json();
  const oldest = page.messages[0].id;
  const earlier = await (await ravi.raw(`/chat?before=${oldest}`)).json();
  assert.ok(earlier.messages.every((m) => m.id < oldest));
});
