// The Dhara Quiz.
// A new quiz is made automatically from the question pool for each applicant who is
// waiting for approval (see utils/quiz.js). Staff only send it and read the results.
// Applicants take it at most twice, and see their score after each attempt.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { QuizAttempt } from '../models/QuizAttempt.js';
import { User } from '../models/User.js';
import { POOL } from '../quizPool/index.js';
import * as check from '../utils/http.js';
import {
  MAX_ATTEMPTS,
  MAX_VIOLATIONS,
  QUIZ,
  SHOW_ANSWERS,
  VIOLATIONS,
  attemptsOf,
  countsPerCategory,
  finish,
  grade,
  makeQuestions,
  saveAnswers,
  attemptsOfAll,
  summaryOf,
} from '../utils/quiz.js';

export const quizRoutes = Router();
quizRoutes.use(requireLogin);

/* ---------- The applicant ---------- */

function applicant(req, res, next) {
  if (req.user.role !== 'intern' || req.user.status() !== 'pending') {
    throw new check.HttpError(403, 'The quiz is only for applicants who are waiting for approval.');
  }
  next();
}

// The result of one finished attempt, as the applicant may see it.
function resultFor(attempt) {
  const result = grade(attempt);
  return {
    number: attempt.number,
    submittedAt: attempt.submittedAt,
    endedBy: attempt.endedBy,
    violations: attempt.violations.length,
    score: result.score,
    total: result.total,
    percent: result.percent,
    passed: result.passed,
    byCategory: result.byCategory,
    // Which answers were right, so people can learn from them.
    ...(SHOW_ANSWERS && {
      review: attempt.questions.map((q, i) => ({
        category: q.category,
        prompt: q.prompt,
        options: q.options,
        correct: q.correct,
        chosen: attempt.answers?.[i] ?? [],
        right: result.earned[i] === q.marks,
      })),
    }),
  };
}

// Everything the applicant's screen needs. Right answers are never included while a
// test is running.
async function stateFor(user) {
  const attempts = await attemptsOf(user._id);
  const running = attempts.find((a) => !a.submittedAt);
  const sent = Boolean(user.quizSentAt);
  const history = attempts.filter((a) => a.submittedAt).map(resultFor);
  const best = history.reduce((top, r) => (!top || r.percent > top.percent ? r : top), null);
  return {
    sent,
    maxAttempts: MAX_ATTEMPTS,
    maxViolations: MAX_VIOLATIONS,
    attemptsUsed: attempts.length,
    ...(sent && {
      title: QUIZ.title,
      instructions: QUIZ.instructions,
      minutes: QUIZ.minutes,
      questionCount: QUIZ.questions,
      totalMarks: QUIZ.questions,
      passPercent: QUIZ.passPercent,
      passMarks: Math.ceil((QUIZ.questions * QUIZ.passPercent) / 100),
      parts: countsPerCategory().map(([category, count]) => ({ category, count })),
    }),
    current: running
      ? {
          id: running.id,
          number: running.number,
          title: running.title,
          secondsLeft: Math.max(0, Math.round((running.deadline - Date.now()) / 1000)),
          questions: running.questions.map(({ category, type, prompt, options, marks }) => ({
            category, type, prompt, options, marks,
          })),
          answers: running.answers,
          violations: running.violations.length,
        }
      : null,
    history,
    best: best && { score: best.score, total: best.total, percent: best.percent, passed: best.passed },
    passed: history.some((r) => r.passed),
  };
}

// The attempt the browser is talking about, if it is still running.
async function running(req) {
  const attempts = await attemptsOf(req.user._id);
  return attempts.find((a) => !a.submittedAt && a.id === req.body?.attempt);
}

const ended = () => new check.HttpError(409, 'This attempt has already ended.');

quizRoutes.get('/mine', applicant, async (req, res) => {
  res.json(await stateFor(req.user));
});

quizRoutes.post('/mine/start', applicant, async (req, res) => {
  if (!req.user.quizSentAt) throw new check.HttpError(409, 'The quiz has not been sent to you yet.');
  const attempts = await attemptsOf(req.user._id);
  // Pressing "Start" again while a test is running simply returns to it.
  if (!attempts.some((a) => !a.submittedAt)) {
    if (attempts.length >= MAX_ATTEMPTS) throw new check.HttpError(409, 'You have used both attempts.');
    // A new quiz for this person, without the questions they have already seen.
    const seen = new Set(attempts.flatMap((a) => a.questions.map((q) => q.pool).filter(Boolean)));
    try {
      await QuizAttempt.create({
        user: req.user._id,
        number: attempts.length + 1,
        title: QUIZ.title,
        questions: makeQuestions(seen),
        deadline: new Date(Date.now() + QUIZ.minutes * 60000),
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
  res.status(201).json(await stateFor(req.user));
});

quizRoutes.put('/mine/answers', applicant, async (req, res) => {
  const attempt = await running(req);
  if (!attempt) throw ended();
  await saveAnswers(attempt, req.body.answers);
  res.json({ ok: true });
});

// A report may arrive late, for example when the applicant was offline. "ago" says
// how many milliseconds ago it happened.
quizRoutes.post('/mine/violation', applicant, async (req, res) => {
  const type = VIOLATIONS.includes(req.body?.type) ? req.body.type : 'left';
  const key = typeof req.body?.key === 'string' ? req.body.key.slice(0, 40) : '';
  const attempts = await attemptsOf(req.user._id);
  const attempt = attempts.find((a) => a.id === req.body?.attempt);
  if (attempt) {
    if (!attempt.submittedAt) await saveAnswers(attempt, req.body.answers);
    const ago = Math.max(0, Number(req.body.ago) || 0);
    const at = Math.max(attempt.createdAt.getTime(), Date.now() - ago);
    // It only counts if it happened while the test was running.
    if (!attempt.submittedAt || at <= attempt.submittedAt.getTime()) {
      const recorded = await QuizAttempt.findOneAndUpdate(
        {
          _id: attempt._id,
          // Reports within a second and a half of each other are the same event.
          violations: { $not: { $elemMatch: { at: { $gt: new Date(at - 1500), $lt: new Date(at + 1500) } } } },
          ...(key && { 'violations.key': { $ne: key } }),
        },
        { $push: { violations: { type, at: new Date(at), key } } },
        { returnDocument: 'after' },
      );
      if (recorded && recorded.violations.length >= MAX_VIOLATIONS) await finish(recorded, 'violations');
    }
  }
  res.json(await stateFor(req.user));
});

quizRoutes.post('/mine/submit', applicant, async (req, res) => {
  const attempt = await running(req);
  if (attempt) {
    await saveAnswers(attempt, req.body.answers);
    // The browser's countdown can reach zero a moment before the server's.
    await finish(attempt, Date.now() >= attempt.deadline.getTime() - 2000 ? 'time' : 'applicant');
  }
  res.json(await stateFor(req.user));
});

/* ---------- Staff: send and read results ---------- */

const staff = requireRole('admin', 'mentor');

async function findApplicant(id, extra = {}) {
  const user = await User.findOne({ _id: check.objectId(id, 'Applicant'), role: 'intern', ...extra });
  if (!user) throw new check.HttpError(404, 'Applicant not found.');
  return user;
}

const waiting = { role: 'intern', pending: true, rejected: { $ne: true } };

// The rules everybody takes the quiz under, and where each waiting applicant stands.
quizRoutes.get('/overview', staff, async (req, res) => {
  const people = await User.find(waiting).sort({ createdAt: 1 });
  const attempts = await attemptsOfAll(people.map((u) => u._id));
  res.json({
    rules: {
      questions: QUIZ.questions,
      minutes: QUIZ.minutes,
      passPercent: QUIZ.passPercent,
      passMarks: Math.ceil((QUIZ.questions * QUIZ.passPercent) / 100),
      attempts: MAX_ATTEMPTS,
      parts: countsPerCategory().map(([category, count]) => ({ category, count, inPool: POOL[category].length })),
    },
    applicants: people.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      sentAt: u.quizSentAt ?? null,
      ...summaryOf(attempts.get(u.id) ?? []),
    })),
  });
});

// Sends the quiz to one applicant. A unique quiz is made when they press Start.
quizRoutes.post('/send/:id', staff, async (req, res) => {
  const user = await findApplicant(req.params.id, { pending: true, rejected: { $ne: true } });
  user.quizSentAt ??= new Date();
  await user.save();
  res.json({ ok: true });
});

// Sends it to everybody who is waiting and has not received it yet.
quizRoutes.post('/send-all', staff, async (req, res) => {
  const { modifiedCount } = await User.updateMany({ ...waiting, quizSentAt: null }, { quizSentAt: new Date() });
  res.json({ ok: true, sent: modifiedCount });
});

quizRoutes.get('/results/:id', staff, async (req, res) => {
  const user = await findApplicant(req.params.id);
  const attempts = await attemptsOf(user._id);
  res.json({
    person: user.toPublic(),
    sentAt: user.quizSentAt ?? null,
    passPercent: QUIZ.passPercent,
    attempts: attempts.map((a) => ({
      id: a.id,
      number: a.number,
      title: a.title,
      startedAt: a.createdAt,
      submittedAt: a.submittedAt,
      endedBy: a.endedBy,
      violations: a.violations,
      questions: a.questions,
      answers: a.answers,
      ...grade(a),
    })),
  });
});

// Marks for written answers: { marks: { "3": 4 } }
quizRoutes.patch('/attempts/:id/marks', staff, async (req, res) => {
  const attempt = await QuizAttempt.findById(check.objectId(req.params.id, 'Attempt'));
  if (!attempt) throw new check.HttpError(404, 'Attempt not found.');
  if (!attempt.submittedAt) throw new check.HttpError(409, 'This attempt is still running.');
  const given = Object.entries(req.body?.marks ?? {});
  const marks = { ...attempt.marks };
  for (const [position, value] of given) {
    const question = /^\d{1,2}$/.test(position) ? attempt.questions[position] : null;
    if (question?.type !== 'text') throw new check.HttpError(400, 'Marks can be given to written answers only.');
    if (!Number.isInteger(value) || value < 0 || value > question.marks) {
      throw new check.HttpError(400, `Give a whole number from 0 to ${question.marks}.`);
    }
    marks[position] = value;
  }
  attempt.marks = marks;
  attempt.markModified('marks');
  await attempt.save();
  res.json({ ok: true });
});
