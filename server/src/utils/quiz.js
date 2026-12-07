// Rules of the Dhara Quiz: how a quiz is made from the question pool, how answers are
// kept, and how attempts are marked.
import { randomInt } from 'node:crypto';
import { QuizAttempt } from '../models/QuizAttempt.js';
import { User } from '../models/User.js';
import { APTITUDE, ENVIRONMENT, POOL, TECHNICAL } from '../quizPool/index.js';
import { notify, staffIds } from './notify.js';

// The same quiz rules for everybody. Change them here.
export const QUIZ = {
  title: 'Dhara Quiz',
  questions: 25,
  minutes: 45,
  passPercent: 40,
  // Share of the questions from each part of the pool (adds up to 1).
  mix: [
    [TECHNICAL, 0.4],
    [ENVIRONMENT, 0.4],
    [APTITUDE, 0.2],
  ],
  instructions:
    'Every question has four answers and exactly one is right. Each right answer is worth 1 mark and a wrong or empty answer is worth 0, so it is fine to guess. You need 40% to pass.',
};
export const CATEGORIES = QUIZ.mix.map(([category]) => category);
export const MAX_ATTEMPTS = 2;
export const MAX_VIOLATIONS = 2; // the second one ends the test
export const VIOLATIONS = ['left', 'copy', 'cut', 'paste'];
// After a test, the applicant sees which answers were right. The second attempt never
// repeats a question from the first, so seeing them does not help.
export const SHOW_ANSWERS = true;
// Answers that are already on their way when the time runs out are still accepted.
const GRACE_MS = 15000;

// How many questions come from each part, adding up to exactly QUIZ.questions.
export function countsPerCategory() {
  const counts = QUIZ.mix.map(([category, share]) => [category, Math.floor(QUIZ.questions * share)]);
  let missing = QUIZ.questions - counts.reduce((sum, [, n]) => sum + n, 0);
  for (let i = 0; missing > 0; i = (i + 1) % counts.length, missing -= 1) counts[i][1] += 1;
  return counts;
}

export function mixed(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// A brand new quiz: random questions from each part, in a random order within the part,
// with the answers mixed up too. Questions in "avoid" (used in an earlier attempt) are
// left out as long as the pool has enough others.
export function makeQuestions(avoid = new Set()) {
  return countsPerCategory().flatMap(([category, count]) => {
    const all = POOL[category];
    const fresh = all.filter((q) => !avoid.has(q.id));
    const chosen = mixed(fresh).slice(0, count);
    if (chosen.length < count) {
      chosen.push(...mixed(all.filter((q) => avoid.has(q.id))).slice(0, count - chosen.length));
    }
    return chosen.map((q) => {
      const order = mixed(q.options.map((_, i) => i));
      return {
        pool: q.id,
        category,
        type: 'single',
        prompt: q.prompt,
        options: order.map((i) => q.options[i]),
        correct: [order.indexOf(0)], // the right answer was written first
        marks: 1,
      };
    });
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

// Choice questions are marked automatically (all or nothing). Written answers (only in
// attempts made before the quiz became automatic) wait for a staff member.
export function grade(attempt) {
  let score = 0;
  let total = 0;
  let toMark = 0;
  const parts = {};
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
    const part = (parts[question.category] ??= { score: 0, total: 0 });
    part.total += question.marks;
    if (points === null) toMark += 1;
    else {
      score += points;
      part.score += points;
    }
    return points;
  });
  const percent = total ? Math.round((score / total) * 1000) / 10 : 0;
  // Nobody passes while some answers are still waiting for marks.
  const passed = toMark === 0 && total > 0 && (score / total) * 100 >= QUIZ.passPercent;
  return {
    score, total, toMark, earned, percent, passed,
    byCategory: Object.entries(parts).map(([category, part]) => ({ category, ...part })),
  };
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

// Tells the staff that someone has finished, with the result.
async function announce(attempt) {
  try {
    const [person, done] = await Promise.all([User.findById(attempt.user).select('name'), QuizAttempt.findById(attempt._id)]);
    if (!person || !done) return;
    const result = grade(done);
    notify(await staffIds(), {
      title: `${person.name} finished the quiz`,
      message: `Attempt ${done.number}: ${result.score}/${result.total} (${result.percent}%), ${result.passed ? 'passed' : 'not passed'}`,
      link: `/quiz/results/${person.id}`,
    });
  } catch (error) {
    console.error('Could not announce a quiz result:', error.message);
  }
}

export async function finish(attempt, endedBy, at = new Date()) {
  // Nothing happens if it was already submitted.
  const { modifiedCount } = await QuizAttempt.updateOne({ _id: attempt._id, submittedAt: null }, { submittedAt: at, endedBy });
  if (modifiedCount) announce(attempt);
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
  const best = results.reduce((top, r) => (!top || r.score / r.total > top.score / top.total ? r : top), null);
  return {
    attempts: attempts.length,
    completed: done.length,
    inProgress: attempts.length > done.length,
    best: best && { score: best.score, total: best.total, percent: best.percent },
    passed: results.some((r) => r.passed),
    toMark: results.reduce((sum, r) => sum + r.toMark, 0),
    violations: attempts.reduce((sum, a) => sum + a.violations.length, 0),
  };
}
