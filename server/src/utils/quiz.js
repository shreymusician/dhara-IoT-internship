// Rules of the Dhara Quiz: checking what staff and applicants send, and marking.
import { randomInt } from 'node:crypto';
import { QuizAttempt } from '../models/QuizAttempt.js';
import * as check from './http.js';

export const CATEGORIES = ['Aptitude', 'Technical', 'DHARA & Environment'];
export const TYPES = ['single', 'multiple', 'text'];
export const MAX_ATTEMPTS = 2;
export const MAX_VIOLATIONS = 2; // the second one ends the test
export const VIOLATIONS = ['left', 'copy', 'cut', 'paste'];
// Answers that are already on their way when the time runs out are still accepted.
const GRACE_MS = 15000;
const MAX_QUESTIONS = 60;

const fail = (message) => {
  throw new check.HttpError(400, message);
};

function wholeNumber(value, label, min, max) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    fail(`${label} must be a whole number from ${min} to ${max}.`);
  }
  return number;
}

function readQuestion(raw, position) {
  const label = `Question ${position + 1}`;
  const category = CATEGORIES.includes(raw?.category) ? raw.category : fail(`${label}: choose a category.`);
  const type = TYPES.includes(raw.type) ? raw.type : fail(`${label}: choose an answer type.`);
  const prompt = check.text(raw.prompt, label, { max: 600 });
  const marks = wholeNumber(raw.marks, `${label}: marks`, 1, 20);
  if (type === 'text') return { category, type, prompt, marks, options: [], correct: [] };

  if (!Array.isArray(raw.options) || raw.options.length < 2 || raw.options.length > 6) {
    fail(`${label}: give 2 to 6 options.`);
  }
  const options = raw.options.map((option) => check.text(option, `${label}: each option`, { max: 200 }));
  if (new Set(options).size !== options.length) fail(`${label}: two options are the same.`);
  const correct = [...new Set(Array.isArray(raw.correct) ? raw.correct : [])];
  if (correct.some((i) => !Number.isInteger(i) || i < 0 || i >= options.length)) {
    fail(`${label}: mark the right answer again.`);
  }
  if (correct.length === 0) fail(`${label}: mark the right answer.`);
  if (type === 'single' && correct.length > 1) fail(`${label}: only one right answer is allowed.`);
  return { category, type, prompt, marks, options, correct };
}

export function readQuiz(body) {
  const title = check.text(body?.title, 'Quiz title', { max: 150 });
  const instructions = check.text(body.instructions, 'Instructions', { required: false, max: 4000 });
  const minutes = wholeNumber(body.minutes, 'Time limit in minutes', 1, 180);
  if (!Array.isArray(body.questions) || body.questions.length === 0) fail('Add at least one question.');
  if (body.questions.length > MAX_QUESTIONS) fail(`A quiz can have at most ${MAX_QUESTIONS} questions.`);
  const shuffle = body.shuffle !== false;
  return { title, instructions, minutes, shuffle, questions: body.questions.map(readQuestion) };
}

function mixed(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// A new order for one attempt: questions move only within their category, and the
// options of each question move too, with the right answers following them.
export function shuffleQuestions(questions) {
  const categories = [...new Set(questions.map((q) => q.category))];
  return categories
    .flatMap((category) => mixed(questions.filter((q) => q.category === category)))
    .map(({ category, type, prompt, options = [], correct = [], marks }) => {
      const order = mixed(options.map((_, i) => i));
      return {
        category,
        type,
        prompt,
        marks,
        options: order.map((i) => options[i]),
        correct: correct.map((i) => order.indexOf(i)).sort((a, b) => a - b),
      };
    });
}

// Keeps only sensible answers to questions that exist.
export function readAnswers(raw, questions) {
  const answers = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return answers;
  questions.forEach((question, i) => {
    const value = raw[i];
    if (question.type === 'text') {
      if (typeof value === 'string' && value.trim()) answers[i] = value.slice(0, 1000);
      return;
    }
    if (!Array.isArray(value)) return;
    const picked = [...new Set(value)].filter((o) => Number.isInteger(o) && o >= 0 && o < question.options.length);
    if (picked.length) answers[i] = question.type === 'single' ? picked.slice(0, 1) : picked.sort((a, b) => a - b);
  });
  return answers;
}

// Choice questions are marked automatically (all or nothing). Written answers wait
// for a staff member.
export function grade(attempt) {
  let score = 0;
  let total = 0;
  let toMark = 0;
  const earned = attempt.questions.map((question, i) => {
    total += question.marks;
    const answer = attempt.answers?.[i];
    let points = 0;
    if (question.type === 'text') {
      points = attempt.marks?.[i] ?? (answer ? null : 0);
    } else {
      const right = [...question.correct].sort((a, b) => a - b).join();
      if (answer && answer.join() === right) points = question.marks;
    }
    if (points === null) toMark += 1;
    else score += points;
    return points;
  });
  return { score, total, toMark, earned };
}

// Saves answers only while the attempt is still running.
export async function saveAnswers(attempt, raw) {
  if (raw === undefined) return attempt;
  const saved = await QuizAttempt.findOneAndUpdate(
    { _id: attempt._id, submittedAt: null, deadline: { $gt: new Date(Date.now() - GRACE_MS) } },
    { $set: { answers: readAnswers(raw, attempt.questions) } },
    { returnDocument: 'after' },
  );
  return saved ?? attempt;
}

export async function finish(attempt, endedBy, at = new Date()) {
  // Nothing happens if it was already submitted.
  await QuizAttempt.updateOne({ _id: attempt._id, submittedAt: null }, { submittedAt: at, endedBy });
}

// Attempts in order. Any whose time has run out is submitted first.
async function current(filter) {
  const find = () => QuizAttempt.find(filter).sort({ number: 1 });
  const attempts = await find();
  const expired = attempts.filter((a) => !a.submittedAt && Date.now() > a.deadline.getTime() + GRACE_MS);
  if (expired.length === 0) return attempts;
  await Promise.all(expired.map((a) => finish(a, 'time', a.deadline)));
  return find();
}

export const attemptsOf = (userId) => current({ user: userId });

// The same for several people at once: a Map from user id to their attempts.
export async function attemptsOfAll(userIds) {
  const byUser = new Map();
  for (const attempt of await current({ user: { $in: userIds } })) {
    const id = String(attempt.user);
    byUser.set(id, [...(byUser.get(id) ?? []), attempt]);
  }
  return byUser;
}

// The short version shown beside a join request.
export function summaryOf(attempts) {
  const done = attempts.filter((a) => a.submittedAt);
  const results = done.map(grade);
  const best = results.reduce((top, r) => (!top || r.score > top.score ? r : top), null);
  return {
    attempts: attempts.length,
    completed: done.length,
    inProgress: attempts.length > done.length,
    best: best && { score: best.score, total: best.total },
    toMark: results.reduce((sum, r) => sum + r.toMark, 0),
    violations: attempts.reduce((sum, a) => sum + a.violations.length, 0),
  };
}
