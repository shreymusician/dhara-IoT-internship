// The Dhara Quiz.
// Staff (Cohort Admin and mentors) design it, send it and read the results.
// Applicants who are waiting for approval take it, at most twice.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Quiz } from '../models/Quiz.js';
import { QuizAttempt } from '../models/QuizAttempt.js';
import { User } from '../models/User.js';
import * as check from '../utils/http.js';
import {
  CATEGORIES,
  MAX_ATTEMPTS,
  MAX_VIOLATIONS,
  VIOLATIONS,
  attemptsOf,
  finish,
  grade,
  readQuiz,
  saveAnswers,
  shuffleQuestions,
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

// Everything the applicant's screen needs. Right answers and scores are never included.
async function stateFor(user) {
  const [attempts, quiz] = await Promise.all([
    attemptsOf(user._id),
    user.quizSentAt ? Quiz.findOne({ key: 'main' }) : null,
  ]);
  const running = attempts.find((a) => !a.submittedAt);
  return {
    sent: Boolean(quiz),
    maxAttempts: MAX_ATTEMPTS,
    maxViolations: MAX_VIOLATIONS,
    attemptsUsed: attempts.length,
    ...(quiz && {
      title: quiz.title,
      instructions: quiz.instructions,
      minutes: quiz.minutes,
      questionCount: quiz.questions.length,
      totalMarks: quiz.questions.reduce((sum, q) => sum + q.marks, 0),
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
    history: attempts
      .filter((a) => a.submittedAt)
      .map((a) => ({ number: a.number, submittedAt: a.submittedAt, endedBy: a.endedBy })),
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
  const quiz = req.user.quizSentAt ? await Quiz.findOne({ key: 'main' }) : null;
  if (!quiz) throw new check.HttpError(409, 'The quiz has not been sent to you yet.');
  const attempts = await attemptsOf(req.user._id);
  // Pressing "Start" again while a test is running simply returns to it.
  if (!attempts.some((a) => !a.submittedAt)) {
    if (attempts.length >= MAX_ATTEMPTS) throw new check.HttpError(409, 'You have used both attempts.');
    try {
      await QuizAttempt.create({
        user: req.user._id,
        number: attempts.length + 1,
        title: quiz.title,
        // The attempt keeps this copy, so marking follows the same order.
        questions: quiz.shuffle ? shuffleQuestions(quiz.toObject().questions) : quiz.questions,
        deadline: new Date(Date.now() + quiz.minutes * 60000),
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

/* ---------- Staff: design, send, results ---------- */

const staff = requireRole('admin', 'mentor');

const forStaff = (quiz) =>
  quiz && {
    title: quiz.title,
    instructions: quiz.instructions,
    minutes: quiz.minutes,
    shuffle: quiz.shuffle,
    questions: quiz.questions,
    updatedAt: quiz.updatedAt,
  };

quizRoutes.get('/', staff, async (req, res) => {
  res.json({ quiz: forStaff(await Quiz.findOne({ key: 'main' })), categories: CATEGORIES });
});

quizRoutes.put('/', staff, async (req, res) => {
  const details = readQuiz(req.body);
  const existing = await Quiz.findOne({ key: 'main' });
  // "version" is the saved time the editor started from, so nobody overwrites
  // another person's changes without knowing.
  if ((existing?.updatedAt.toISOString() ?? null) !== (req.body.version ?? null)) {
    throw new check.HttpError(409, 'Someone else saved the quiz while you were editing. Reload the page and try again.');
  }
  const quiz = existing ?? new Quiz();
  quiz.set(details);
  await quiz.save();
  res.json({ quiz: forStaff(quiz) });
});

async function findApplicant(id, extra = {}) {
  const user = await User.findOne({ _id: check.objectId(id, 'Applicant'), role: 'intern', ...extra });
  if (!user) throw new check.HttpError(404, 'Applicant not found.');
  return user;
}

quizRoutes.post('/send/:id', staff, async (req, res) => {
  const user = await findApplicant(req.params.id, { pending: true, rejected: { $ne: true } });
  if (!(await Quiz.exists({ key: 'main' }))) {
    throw new check.HttpError(409, 'Design and save the Dhara Quiz first.');
  }
  user.quizSentAt ??= new Date();
  await user.save();
  res.json({ ok: true });
});

quizRoutes.get('/results/:id', staff, async (req, res) => {
  const user = await findApplicant(req.params.id);
  const attempts = await attemptsOf(user._id);
  res.json({
    person: user.toPublic(),
    sentAt: user.quizSentAt ?? null,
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
