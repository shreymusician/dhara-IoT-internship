// Automatic checks of the main flows. Run with: npm test
// Uses a throw-away database, so your real and practice data are not touched.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { startLocalMongo } from '../src/db.js';
import { Submission } from '../src/models/Submission.js';
import { User } from '../src/models/User.js';
import { DEMO, seedDemoData } from '../src/seed.js';

let mongo;
let server;
let base;

// A tiny "browser" that remembers its login cookie.
function client() {
  let cookie = '';
  return async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, body: await res.json() };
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
  await Promise.all([User.init(), Submission.init()]);
  await seedDemoData();
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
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
  assert.equal((await admin('PATCH', `/interns/${internId}`, { active: false })).status, 200);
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
  phone: '+91 00000 00000',
  gender: 'Female',
  dateOfBirth: '2005-06-15',
  pincode: '110001',
  city: 'Sample City',
  state: 'Sample State',
  education: { status: 'College', institution: 'Sample College A', branch: 'ECE', semester: '5' },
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
    { education: { status: 'College', institution: 'X', branch: 'ECE' } },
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
    // Answers that do not belong to "College" are thrown away.
    education: { status: 'College', institution: 'Sample College A', branch: 'ECE', semester: '5', role: 'x' },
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

test('attendance is recorded, edited and private', async () => {
  const { session, id } = await demoIntern();
  const other = await User.findOne({ email: DEMO.interns[2].email });
  const day = { title: 'Session one', date: '2030-01-01', records: { [id]: 'present', [other.id]: 'absent' } };
  assert.equal((await session('POST', '/attendance', day)).status, 403);
  assert.equal((await admin('POST', '/attendance', { ...day, records: {} })).status, 400);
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

  const { session } = await demoIntern();
  assert.equal((await session('PATCH', '/auth/profile', moved)).status, 403);
});

// Logs in and returns a client for that person.
async function loginAs({ email, password }) {
  const session = client();
  const res = await session('POST', '/auth/login', { email, password });
  assert.equal(res.status, 200, email);
  return session;
}

test('hierarchy: the Cohort Admin manages mentors, mentors see only their own interns', async () => {
  const boss = await loginAs({ email: 'new.mentor@dhara.test', password: DEMO.admin.password });
  const idOf = async (email) => String((await User.findOne({ email }))._id);
  const [asha, ravi, meera] = await Promise.all(DEMO.interns.map((i) => idOf(i.email)));
  const guideId = await idOf(DEMO.mentor.email);

  // Add a second mentor; they start with a temporary password.
  const added = await boss('POST', '/mentors', { name: 'Second Mentor', email: 'second@dhara.test' });
  assert.equal(added.status, 201);
  const secondId = added.body.mentor.id;
  const second = await loginAs({ email: 'second@dhara.test', password: added.body.tempPassword });
  assert.equal((await second('GET', '/interns')).status, 403);
  await second('POST', '/auth/password', { currentPassword: added.body.tempPassword, newPassword });
  assert.equal((await second('GET', '/interns')).body.interns.length, 0);

  // Assign Meera to the second mentor.
  assert.equal((await boss('PATCH', `/interns/${meera}`, { mentorId: asha })).status, 400);
  assert.equal((await boss('PATCH', `/interns/${meera}`, { mentorId: secondId })).status, 200);
  const mine = (await second('GET', '/interns')).body.interns;
  assert.deepEqual(mine.map((i) => i.id), [meera]);

  const guide = await loginAs(DEMO.mentor);
  const guideSees = (await guide('GET', '/interns')).body.interns.map((i) => i.id).sort();
  assert.deepEqual(guideSees, [asha, ravi].sort());
  assert.equal((await guide('GET', `/interns/${meera}`)).status, 404);
  assert.equal((await guide('GET', `/photos/${meera}`)).status, 404);
  assert.equal((await guide('GET', '/dashboard')).body.internCount, 2);
  assert.equal((await guide('GET', '/dashboard')).body.requestCount, undefined);

  // Things only the Cohort Admin may do.
  const forbidden = [
    ['GET', '/mentors'],
    ['POST', '/mentors', { name: 'x', email: 'x@dhara.test' }],
    ['PATCH', `/mentors/${secondId}`, { active: false }],
    ['POST', `/mentors/${secondId}/reset-password`],
    ['POST', '/interns', { name: 'x', email: 'y@dhara.test' }],
    ['PATCH', `/interns/${asha}`, { mentorId: secondId }],
    ['POST', `/interns/${asha}/reset-password`],
    ['GET', '/interns/requests'],
    ['POST', `/interns/requests/${asha}/approve`],
  ];
  for (const [method, url, body] of forbidden) {
    assert.equal((await guide(method, url, body)).status, 403, `${method} ${url}`);
  }

  // Assignments: only for their own interns, and only their own are editable.
  const task = { title: 'Mentor task', topic: 'Dashboards', description: 'd', assignedTo: [asha] };
  assert.equal((await guide('POST', '/assignments', { ...task, assignedTo: [meera] })).status, 400);
  const made = await guide('POST', '/assignments', task);
  assert.equal(made.status, 201);
  const url = `/assignments/${made.body.assignment.id}`;
  assert.equal((await second('GET', url)).status, 404);
  assert.equal((await second('DELETE', url)).status, 404);
  assert.equal((await guide('PATCH', url, { ...task, assignedTo: [meera] })).status, 400);
  const shared = (await guide('GET', '/assignments')).body.assignments.find((a) => a.title.startsWith('Blink'));
  assert.equal(shared.counts.total, 2, 'counts only their interns');
  assert.equal((await guide('GET', `/assignments/${shared.id}`)).body.canEdit, false);
  assert.equal((await guide('DELETE', `/assignments/${shared.id}`)).status, 403);

  // Submissions: another mentor cannot read or review them.
  const asAsha = await loginAs({ email: DEMO.interns[0].email, password: DEMO.internPassword });
  const sent = await asAsha('PUT', `${url}/submission`, { answer: 'done' });
  const review = `/submissions/${sent.body.submission._id}`;
  assert.equal((await second('GET', review)).status, 404);
  const decision = { status: 'approved', submittedAt: sent.body.submission.submittedAt };
  assert.equal((await second('PATCH', `${review}/review`, decision)).status, 404);
  assert.equal((await guide('PATCH', `${review}/review`, decision)).status, 200);

  // Attendance
  const day = { title: 'Mixed', date: '2030-02-02', records: { [asha]: 'present', [meera]: 'present' } };
  assert.equal((await guide('POST', '/attendance', day)).status, 400);
  const mixed = await boss('POST', '/attendance', day);
  const seen = (await guide('GET', '/attendance')).body.sessions.find((s) => s.title === 'Mixed');
  assert.equal(seen.canEdit, false);
  assert.equal(seen.records.length, 1);
  assert.equal((await guide('DELETE', `/attendance/${mixed.body.session._id}`)).status, 403);

  // Announcements: a mentor's note reaches only their interns.
  const note = await second('POST', '/announcements', { title: 'For my group', message: 'm' });
  assert.equal(note.status, 201);
  const titles = async (who) => (await who('GET', '/announcements')).body.announcements.map((a) => a.title);
  assert.equal((await titles(asAsha)).includes('For my group'), false);
  assert.equal((await titles(boss)).includes('For my group'), true);
  assert.equal((await guide('DELETE', `/announcements/${note.body.announcement._id}`)).status, 403);

  // The intern knows who their mentor is.
  assert.equal((await asAsha('GET', '/dashboard')).body.mentor.name, DEMO.mentor.name);
  assert.equal((await asAsha('GET', '/mentors')).status, 403);

  // A deactivated mentor loses access at once and cannot be chosen.
  assert.equal((await boss('PATCH', `/mentors/${guideId}`, { active: false })).status, 200);
  assert.equal((await guide('GET', '/interns')).status, 401);
  assert.equal((await boss('PATCH', `/interns/${meera}`, { mentorId: guideId })).status, 400);
});

test('deleting an assignment removes its submissions', async () => {
  assert.equal((await admin('DELETE', `/assignments/${assignmentId}`)).status, 200);
  assert.equal(await Submission.countDocuments({ assignment: assignmentId }), 0);
});
