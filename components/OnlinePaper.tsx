'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Loader2, Send } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';
import { apiRequest } from '@/lib/api-client';
import { OnlinePaperSession } from '@/lib/types';
import { Button } from '@/components/ui/button';

const letters = ['a', 'b', 'c', 'd', 'e'] as const;
type Letter = (typeof letters)[number];
export default function OnlinePaper({ groupId, paperId }: { groupId: string; paperId: string }) {
  const { ready } = useDashboardAccess('student');
  const base = `/api/workspaces/${groupId}/papers/${paperId}`;
  const [session, setSession] = useState<OnlinePaperSession | null>(null),
    [answers, setAnswers] = useState<Record<string, Letter | null>>({}),
    [current, setCurrent] = useState(0);
  const [loading, setLoading] = useState(true),
    [working, setWorking] = useState(false),
    [saving, setSaving] = useState(0),
    [error, setError] = useState(''),
    [now, setNow] = useState(Date.now()),
    [revision, setRevision] = useState(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve()),
    answerRef = useRef<Record<string, Letter | null>>({}),
    submitting = useRef(false),
    autoSubmitted = useRef(false);
  const apply = useCallback((data: OnlinePaperSession) => {
    setSession(data);
    const mapped = Object.fromEntries(
      data.answers.map((answer) => [answer.question_id, answer.selected_option])
    );
    setAnswers(mapped);
    answerRef.current = mapped;
    setNow(Date.now());
  }, []);
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    apiRequest<OnlinePaperSession>(`${base}/attempt`, { signal: controller.signal })
      .then(apply)
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [ready, base, apply, revision]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const review = !!session?.attempt?.submitted_at;
  const remaining = session?.deadline
    ? Math.max(0, Math.ceil((Date.parse(session.deadline) - now) / 1000))
    : 0;
  const question = session?.questions[current];
  async function start() {
    setWorking(true);
    setError('');
    try {
      apply(await apiRequest<OnlinePaperSession>(`${base}/attempt`, { method: 'POST' }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start exam.');
    } finally {
      setWorking(false);
    }
  }
  async function choose(value: Letter | null) {
    if (!question || review || submitting.current) return;
    const questionId = question.id;
    answerRef.current = { ...answerRef.current, [questionId]: value };
    setAnswers(answerRef.current);
    setSaving((count) => count + 1);
    setError('');
    queue.current = queue.current
      .catch(() => {})
      .then(async () => {
        try {
          await apiRequest(`${base}/attempt`, {
            method: 'PUT',
            body: JSON.stringify({
              answers: [{ question_id: questionId, selected_option: value }],
            }),
          });
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : 'An answer was not saved. Submit again to retry all answers.'
          );
          throw err;
        } finally {
          setSaving((count) => count - 1);
        }
      });
    await queue.current.catch(() => {});
  }
  const submit = useCallback(
    async (automatic = false) => {
      if (submitting.current || !session?.attempt || session.attempt.submitted_at) return;
      if (!automatic && !window.confirm('Submit this exam? You cannot change answers afterwards.'))
        return;
      submitting.current = true;
      setWorking(true);
      setError('');
      try {
        await queue.current.catch(() => {});
        const pending = Object.entries(answerRef.current).map(([question_id, selected_option]) => ({
          question_id,
          selected_option,
        }));
        if (!automatic && pending.length)
          await apiRequest(`${base}/attempt`, {
            method: 'PUT',
            body: JSON.stringify({ answers: pending }),
          });
        apply(await apiRequest<OnlinePaperSession>(`${base}/submit`, { method: 'POST' }));
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to submit. Your previously saved answers are retained.'
        );
        autoSubmitted.current = false;
      } finally {
        submitting.current = false;
        setWorking(false);
      }
    },
    [session?.attempt, base, apply]
  );
  useEffect(() => {
    if (session?.attempt && !review && remaining === 0 && !autoSubmitted.current) {
      autoSubmitted.current = true;
      void submit(true);
    }
  }, [session?.attempt, review, remaining, submit]);
  useEffect(() => {
    if (!session?.attempt || review) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [session?.attempt, review]);
  return (
    <DashboardLayout role="student">
      <div className="mx-auto w-full max-w-7xl space-y-5 p-4 sm:p-6 lg:p-8">
        <Link
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"
          href={`/student/groups/${groupId}?view=exams`}
        >
          <ArrowLeft className="h-4 w-4" />
          Back to class exams
        </Link>
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-card p-4 text-sm text-destructive"
          >
            {error}
            <Button size="sm" variant="outline" onClick={() => setRevision((value) => value + 1)}>
              Reload saved state
            </Button>
          </div>
        )}
        {!ready || loading ? (
          <Loader2 className="mx-auto my-20 h-6 w-6 animate-spin" aria-label="Loading exam" />
        ) : (
          session && (
            <>
              <header className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                    {review ? 'Submitted result' : 'Online exam'}
                  </p>
                  <h1 className="mt-2 text-2xl font-bold tracking-tight">{session.paper.title}</h1>
                </div>
                {session.attempt && !review && (
                  <div
                    role="timer"
                    aria-label="Time remaining"
                    className={`flex items-center gap-2 rounded-xl border px-4 py-3 font-mono text-xl font-semibold ${remaining < 300 ? 'border-red-200 bg-red-50 text-red-800' : 'bg-card'}`}
                  >
                    <Clock className="h-5 w-5" />
                    {String(Math.floor(remaining / 60)).padStart(2, '0')}:
                    {String(remaining % 60).padStart(2, '0')}
                  </div>
                )}
              </header>
              {!session.attempt ? (
                <div className="max-w-2xl space-y-6 rounded-2xl border bg-card p-6 sm:p-8">
                  <div className="grid grid-cols-2 gap-5">
                    <div>
                      <p className="text-sm text-muted-foreground">Duration</p>
                      <p className="mt-1 text-xl font-semibold">
                        {session.paper.duration_minutes} minutes
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Part I maximum</p>
                      <p className="mt-1 text-xl font-semibold">{session.paper.part1_max} marks</p>
                    </div>
                  </div>
                  <p className="text-sm leading-6 text-muted-foreground">
                    Your timer starts when you begin. Answers save as you work. Submit before the
                    timer ends; saved answers are submitted automatically when time runs out. Your
                    answer key is shown after submission.
                  </p>
                  {session.paper.end_time && (
                    <p className="text-sm text-muted-foreground">
                      Closes: {new Date(session.paper.end_time).toLocaleString()}
                    </p>
                  )}
                  <Button onClick={start} disabled={working}>
                    {working ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Begin exam
                  </Button>
                </div>
              ) : (
                <>
                  {review && (
                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5">
                      <div className="flex items-center gap-3">
                        <CheckCircle2 className="h-7 w-7 text-emerald-700" />
                        <div>
                          <h2 className="font-semibold text-emerald-950">Your exam is submitted</h2>
                          <p className="mt-1 text-sm text-emerald-800">
                            Review your answers below. This result is included in your class
                            progress.
                          </p>
                        </div>
                      </div>
                      <strong className="text-2xl text-emerald-950">
                        {session.attempt.score ?? 0} /{' '}
                        {session.attempt.total_points ?? session.paper.part1_max}
                      </strong>
                    </div>
                  )}
                  <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_260px]">
                    <div className="space-y-5">
                      {question && (
                        <article className="space-y-5 rounded-xl border bg-card p-5 sm:p-6">
                          <div className="flex justify-between gap-3">
                            <h2 className="font-semibold">
                              Question {current + 1} of {session.questions.length}
                            </h2>
                            <span className="text-sm text-muted-foreground">
                              {question.points} {question.points === 1 ? 'mark' : 'marks'}
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap text-sm leading-7">
                            {question.question_text}
                          </p>
                          {question.image_url && (
                            <img
                              loading="lazy"
                              src={question.image_url}
                              alt={`Question ${current + 1}`}
                              className="max-h-[70vh] max-w-full rounded-lg border object-contain"
                            />
                          )}
                          <fieldset
                            disabled={working || review || remaining === 0}
                            className="space-y-3"
                          >
                            <legend className="sr-only">
                              Choose an answer for question {current + 1}
                            </legend>
                            {letters.slice(0, session.paper.option_count).map((letter, index) => {
                              const chosen = answers[question.id] === letter,
                                correct = review && question.correct_option === letter;
                              return (
                                <label
                                  key={letter}
                                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${correct ? 'border-emerald-400 bg-emerald-50' : review && chosen ? 'border-red-300 bg-red-50' : chosen ? 'border-primary bg-primary/5' : 'hover:bg-muted/30'}`}
                                >
                                  <input
                                    type="radio"
                                    name={question.id}
                                    checked={chosen}
                                    onChange={() => choose(letter)}
                                    className="mt-1 h-4 w-4 accent-primary"
                                  />
                                  <span className="flex-1 text-sm leading-6">
                                    <span className="mr-2 font-semibold">({index + 1})</span>
                                    {question.image_url &&
                                    question[`option_${letter}`] === `(${index + 1})`
                                      ? null
                                      : question[`option_${letter}`]}
                                    {question[`option_${letter}_image_url`] && (
                                      <img
                                        loading="lazy"
                                        src={question[`option_${letter}_image_url`] || ''}
                                        alt={`Option ${index + 1}`}
                                        className="mt-2 max-h-64 max-w-full rounded object-contain"
                                      />
                                    )}
                                    {correct && (
                                      <span className="ml-2 font-semibold text-emerald-800">
                                        Correct answer
                                      </span>
                                    )}
                                  </span>
                                </label>
                              );
                            })}
                          </fieldset>
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            {!review ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={working || !answers[question.id]}
                                onClick={() => choose(null)}
                              >
                                Clear answer
                              </Button>
                            ) : (
                              <span />
                            )}
                            <div className="flex gap-2">
                              <Button
                                variant="outline"
                                onClick={() => setCurrent((v) => v - 1)}
                                disabled={current === 0}
                              >
                                Previous
                              </Button>
                              <Button
                                variant="outline"
                                onClick={() => setCurrent((v) => v + 1)}
                                disabled={current >= session.questions.length - 1}
                              >
                                Next
                              </Button>
                            </div>
                          </div>
                        </article>
                      )}
                    </div>
                    <aside className="space-y-5 rounded-xl border bg-card p-5 xl:sticky xl:top-4">
                      <h2 className="text-sm font-semibold">Question navigator</h2>
                      <div className="grid grid-cols-5 gap-2">
                        {session.questions.map((q, index) => (
                          <button
                            key={q.id}
                            onClick={() => setCurrent(index)}
                            aria-label={`Question ${index + 1}${answers[q.id] ? ', answered' : ', unanswered'}`}
                            aria-current={index === current ? 'step' : undefined}
                            className={`h-9 rounded-lg border text-sm font-medium ${index === current ? 'border-primary ring-2 ring-primary/20' : ''} ${answers[q.id] ? 'bg-primary/10 text-primary' : 'bg-background text-muted-foreground'}`}
                          >
                            {index + 1}
                          </button>
                        ))}
                      </div>
                      <div className="border-t pt-4 text-sm text-muted-foreground">
                        <p>
                          {Object.values(answers).filter(Boolean).length} of{' '}
                          {session.questions.length} answered
                        </p>
                        {!review && (
                          <p role="status" className="mt-2">
                            {saving
                              ? `Saving ${saving} answer${saving === 1 ? '' : 's'}…`
                              : 'Answers saved as you work'}
                          </p>
                        )}
                      </div>
                      {!review && (
                        <Button className="w-full" disabled={working} onClick={() => submit()}>
                          {working ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          ) : (
                            <Send className="mr-2 h-4 w-4" />
                          )}
                          {working ? 'Submitting…' : 'Submit exam'}
                        </Button>
                      )}
                    </aside>
                  </div>
                </>
              )}
            </>
          )
        )}
      </div>
    </DashboardLayout>
  );
}
