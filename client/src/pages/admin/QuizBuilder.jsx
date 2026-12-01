// Cohort Admin and mentors design the Dhara Quiz here.
import { useState } from 'react';
import { api, useApi } from '../../api.js';
import { ErrorText, Loading, useAction, PageHead } from '../../components/ui.jsx';
import '../quiz/quiz.css';

const TYPE_LABELS = { single: 'One right answer', multiple: 'Several right answers', text: 'Written answer' };

// A number that stays the same while questions are moved around.
let nextKey = 0;
const withKey = (question) => ({ ...question, key: ++nextKey });
const blank = (category) =>
  withKey({ category, type: 'single', prompt: '', marks: 1, options: ['', ''], correct: [] });

function QuestionEditor({ question, number, total, categories, onChange, onMove, onRemove }) {
  const { type, options, correct } = question;
  const set = (changes) => onChange({ ...question, ...changes });
  const setType = (next) =>
    set({
      type: next,
      options: next === 'text' ? [] : options.length ? options : ['', ''],
      correct: next === 'text' ? [] : next === 'single' ? correct.slice(0, 1) : correct,
    });
  const toggle = (i) =>
    set({
      correct: type === 'single' ? [i] : correct.includes(i) ? correct.filter((c) => c !== i) : [...correct, i],
    });
  const removeOption = (i) =>
    set({
      options: options.filter((_, x) => x !== i),
      correct: correct.filter((c) => c !== i).map((c) => (c > i ? c - 1 : c)),
    });

  return (
    <fieldset className="card form question-editor">
      <legend className="visually-hidden">Question {number}</legend>
      <div className="question-head">
        <h2>Question {number}</h2>
        <div className="actions">
          <button type="button" className="ghost" onClick={() => onMove(-1)} disabled={number === 1}>
            ↑ Up
          </button>
          <button type="button" className="ghost" onClick={() => onMove(1)} disabled={number === total}>
            ↓ Down
          </button>
          <button type="button" className="danger" onClick={onRemove}>
            Remove
          </button>
        </div>
      </div>
      <div className="row">
        <label>
          Category
          <select value={question.category} onChange={(e) => set({ category: e.target.value })}>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Answer type
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {Object.entries(TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Marks
          <input type="number" min={1} max={20} value={question.marks} onChange={(e) => set({ marks: e.target.value })} required />
        </label>
      </div>
      <label>
        Question
        <textarea rows={2} value={question.prompt} onChange={(e) => set({ prompt: e.target.value })} maxLength={600} required />
      </label>
      {type === 'text' ? (
        <p className="muted small">The applicant writes an answer. You give the marks when you read the results.</p>
      ) : (
        <div className="option-list">
          <p className="muted small">Tick the right {type === 'single' ? 'answer' : 'answers'}.</p>
          {options.map((option, i) => (
            <div className="option-edit" key={i}>
              <input
                type={type === 'single' ? 'radio' : 'checkbox'}
                name={`right-${question.key}`}
                checked={correct.includes(i)}
                onChange={() => toggle(i)}
                aria-label={`Option ${i + 1} is right`}
              />
              <input
                value={option}
                onChange={(e) => set({ options: options.map((o, x) => (x === i ? e.target.value : o)) })}
                placeholder={`Option ${i + 1}`}
                aria-label={`Option ${i + 1}`}
                maxLength={200}
                required
              />
              <button type="button" className="ghost" onClick={() => removeOption(i)} disabled={options.length <= 2} aria-label={`Remove option ${i + 1}`}>
                ✕
              </button>
            </div>
          ))}
          {options.length < 6 && (
            <button type="button" className="ghost" onClick={() => set({ options: [...options, ''] })}>
              + Add option
            </button>
          )}
        </div>
      )}
    </fieldset>
  );
}

function Editor({ quiz, categories }) {
  const [title, setTitle] = useState(quiz?.title ?? 'Dhara Quiz');
  const [instructions, setInstructions] = useState(quiz?.instructions ?? '');
  const [minutes, setMinutes] = useState(quiz?.minutes ?? 30);
  const [questions, setQuestions] = useState(() => quiz?.questions.map(withKey) ?? [blank(categories[0])]);
  // The saved version we started from, so we never overwrite a newer one.
  const [version, setVersion] = useState(quiz?.updatedAt ?? null);
  const [saved, setSaved] = useState(false);
  const action = useAction();

  const total = questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);

  function move(i, step) {
    setSaved(false);
    setQuestions((list) => {
      const next = [...list];
      [next[i], next[i + step]] = [next[i + step], next[i]];
      return next;
    });
  }

  function save(event) {
    event.preventDefault();
    setSaved(false);
    action.run(async () => {
      const data = await api('/quiz', {
        method: 'PUT',
        body: {
          title,
          instructions,
          minutes: Number(minutes),
          version,
          questions: questions.map((q) => ({ ...q, marks: Number(q.marks) })),
        },
      });
      setVersion(data.quiz.updatedAt);
      setSaved(true);
    });
  }

  return (
    <form className="quiz-builder" onSubmit={save} onChange={() => setSaved(false)}>
      <section className="card form">
        <div className="row">
          <label>
            Quiz title
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} required />
          </label>
          <label>
            Time limit (minutes)
            <input type="number" min={1} max={180} value={minutes} onChange={(e) => setMinutes(e.target.value)} required />
          </label>
        </div>
        <label>
          Instructions shown before the test
          <textarea rows={5} value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={4000} />
        </label>
        <p className="muted small">
          The monitoring rules (two attempts, no copy or paste, no leaving the test) are added automatically.
        </p>
      </section>

      {questions.map((question, i) => (
        <QuestionEditor
          key={question.key}
          question={question}
          number={i + 1}
          total={questions.length}
          categories={categories}
          onChange={(next) => setQuestions((list) => list.map((q) => (q.key === next.key ? next : q)))}
          onMove={(step) => move(i, step)}
          onRemove={() => {
            if (!window.confirm(`Remove question ${i + 1}?`)) return;
            setSaved(false);
            setQuestions((list) => list.filter((q) => q.key !== question.key));
          }}
        />
      ))}

      <h2 className="group-title">Add a question</h2>
      <div className="actions">
        {categories.map((category) => (
          <button
            type="button"
            className="ghost"
            key={category}
            onClick={() => {
              setSaved(false);
              setQuestions((list) => [...list, blank(category)]);
            }}
            disabled={questions.length >= 60}
          >
            + {category} question
          </button>
        ))}
      </div>

      <div className="card save-bar">
        <span>
          {questions.length} {questions.length === 1 ? 'question' : 'questions'} · {total} marks
        </span>
        <button disabled={action.busy || questions.length === 0}>{action.busy ? 'Saving…' : 'Save quiz'}</button>
        <ErrorText>{action.error}</ErrorText>
        {saved && (
          <p className="success" role="status">
            Saved. Send it from the join requests on the Interns page.
          </p>
        )}
      </div>
    </form>
  );
}

export default function QuizBuilder() {
  // Not refreshed live: that would disturb someone who is typing.
  const { data, error } = useApi('/quiz', { live: false });
  if (!data) return <Loading error={error} />;

  return (
    <>
      <PageHead
        title="Dhara Quiz"
        text="Changes apply to tests started after you save. A test already started keeps its own copy of the questions."
      />
      <Editor quiz={data.quiz} categories={data.categories} />
    </>
  );
}
