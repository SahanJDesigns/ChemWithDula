'use client';
import Link from 'next/link';
import { ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  FileArchive,
  Loader2,
  Save,
  Upload,
} from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import { Paper, PaperQuestion } from '@/lib/types';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';
import PaperSetup, { paperPayload } from '@/components/PaperSetup';
import PaperMarksPanel from '@/components/PaperMarksPanel';
import Part2Submissions from '@/components/Part2Submissions';
import PaperZipImport from '@/components/PaperZipImport';
import PaperQuestionEditor from '@/components/PaperQuestionEditor';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { paperDeliveryLabel } from '@/lib/paper-parts';

const letters = ['a', 'b', 'c', 'd', 'e'] as const;
interface Attempt {
  id: string;
  full_name: string;
  school: string;
  score: number | null;
  total_points: number | null;
  submitted_at: string | null;
  started_at: string;
  is_graded: boolean;
}
interface Review {
  attempt: Attempt;
  answers: {
    question_id: string;
    order_index: number;
    selected_option: string | null;
    correct_option: string | null;
    is_correct: boolean | null;
    points: number;
  }[];
}
export default function TeacherPaperEditor({ paperId }: { paperId: string }) {
  const { ready } = useDashboardAccess('teacher');
  const [paper, setPaper] = useState<Paper | null>(null),
    [questions, setQuestions] = useState<PaperQuestion[]>([]),
    [attempts, setAttempts] = useState<Attempt[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  const [tab, setTab] = useState('marks'),
    [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(''),
    [dirty, setDirty] = useState(false),
    [review, setReview] = useState<Review | null>(null);
  const [zipImport, setZipImport] = useState(false);
  const savedQuestions = useRef<PaperQuestion[]>([]);
  const hasOnlinePart2 =
    paper !== null && paper.part2_max > 0 && paper.part2_delivery_mode === 'online';
  const hasOnlinePart1 = paper !== null && paper.part1_max > 0 && paper.delivery_mode === 'online';
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    apiRequest<{ paper: Paper; questions: PaperQuestion[]; attempts: Attempt[] }>(
      `/api/papers/${paperId}`,
      { signal: controller.signal }
    )
      .then((result) => {
        setPaper(result.paper);
        setQuestions(result.questions);
        savedQuestions.current = result.questions;
        setAttempts(result.attempts);
        setDirty(false);
        setTab((current) =>
          revision === 0 ||
          result.paper.part1_max === 0 ||
          (current === 'questions' && result.paper.delivery_mode !== 'online') ||
          ((current === 'part2' || current === 'submissions') &&
            (result.paper.part2_max === 0 || result.paper.part2_delivery_mode !== 'online'))
            ? 'marks'
            : current
        );
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [ready, paperId, revision]);
  async function saveQuestions() {
    setBusy(true);
    setError('');
    setSaved('');
    try {
      const result = await apiRequest<{ paper: Paper; questions: PaperQuestion[] }>(
        `/api/papers/${paperId}/questions`,
        {
          method: 'PUT',
          body: JSON.stringify({
            replace_all: true,
            expected_revision: paper?.questions_revision,
            questions: questions.map((q) => ({
              id: q.id,
              question_text: q.question_text,
              image_url: q.image_url,
              option_a_image_url: q.option_a_image_url,
              option_b_image_url: q.option_b_image_url,
              option_c_image_url: q.option_c_image_url,
              option_d_image_url: q.option_d_image_url,
              option_e_image_url: q.option_e_image_url,
              option_a: q.option_a,
              option_b: q.option_b,
              option_c: q.option_c,
              option_d: q.option_d,
              option_e: q.option_e,
              correct_option: q.correct_option ?? null,
            })),
          }),
        }
      );
      setPaper(result.paper);
      setQuestions(result.questions);
      savedQuestions.current = result.questions;
      setDirty(false);
      setSaved(
        'Questions saved. Answer-key changes recalculated affected attempts; earlier question content and order are retained.'
      );
      setRevision((v) => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save questions.');
    } finally {
      setBusy(false);
    }
  }
  async function toggle() {
    if (!paper) return;
    setBusy(true);
    setError('');
    try {
      const result = await apiRequest<{ paper: Paper }>(`/api/papers/${paper.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...paperPayload(paper), is_published: !paper.is_published }),
      });
      setPaper(result.paper);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish paper.');
    } finally {
      setBusy(false);
    }
  }
  async function uploadPart2(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', file);
      const result = await apiRequest<{ pdf_url: string }>(`/api/papers/${paperId}/file?part=2`, {
        method: 'POST',
        body,
      });
      setPaper((previous) =>
        previous ? { ...previous, part2_pdf_url: result.pdf_url } : previous
      );
      setSaved('Part II question paper uploaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload PDF.');
    } finally {
      setBusy(false);
    }
  }
  async function openReview(id: string) {
    setBusy(true);
    setError('');
    try {
      setReview(await apiRequest<Review>(`/api/papers/${paperId}/attempts/${id}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open attempt.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <Link
        href="/teacher/papers"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        All papers
      </Link>
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-card p-4 text-sm text-destructive"
        >
          {error}
          <Button
            className="ml-3"
            size="sm"
            variant="outline"
            onClick={() => setRevision((v) => v + 1)}
          >
            Reload
          </Button>
        </div>
      )}
      {saved && (
        <p role="status" className="flex items-center gap-2 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4" />
          {saved}
        </p>
      )}
      {!ready || loading ? (
        <Loader2 className="mx-auto my-20 h-6 w-6 animate-spin" aria-label="Loading paper" />
      ) : (
        paper && (
          <>
            <header className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-primary/10 px-3 py-1 font-semibold text-primary">
                    {paperDeliveryLabel(paper)}
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 ${paper.is_published ? 'bg-emerald-50 text-emerald-800' : 'bg-muted text-muted-foreground'}`}
                  >
                    {paper.is_published ? 'Published' : 'Draft'}
                  </span>
                </div>
                <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
                  {paper.title}
                </h1>
                <p className="mt-2 text-sm text-muted-foreground">
                  {paper.paper_date.slice(0, 10)} ·{' '}
                  {[
                    paper.part1_max > 0
                      ? `Part I: ${paper.delivery_mode} / ${paper.part1_max}`
                      : null,
                    paper.part2_max > 0
                      ? `Part II: ${paper.part2_delivery_mode || 'physical'} / ${paper.part2_max}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setEditing(true)} disabled={busy}>
                  Edit paper & groups
                </Button>
                <Button
                  variant={paper.is_published ? 'outline' : 'default'}
                  onClick={toggle}
                  disabled={busy || (!paper.is_published && dirty)}
                >
                  {paper.is_published ? (
                    <EyeOff className="mr-2 h-4 w-4" />
                  ) : (
                    <Eye className="mr-2 h-4 w-4" />
                  )}
                  {paper.is_published ? 'Unpublish' : 'Publish'}
                </Button>
              </div>
            </header>
            <div className="flex flex-wrap gap-2">
              {paper.groups.map((group) => (
                <Link
                  key={group.id}
                  href={`/teacher/students?group_id=${group.id}`}
                  className="rounded-md border bg-card px-3 py-1.5 text-xs text-muted-foreground hover:text-primary"
                >
                  {group.name}
                </Link>
              ))}
            </div>
            <nav
              className="flex flex-wrap gap-1 rounded-xl border bg-card p-1.5"
              aria-label="Manage paper"
            >
              {[
                ['marks', 'Student marks'],
                ...(hasOnlinePart1 ? [['questions', 'Part I']] : []),
                ...(hasOnlinePart2 ? [['part2', 'Part II']] : []),
                ...(hasOnlinePart1 || attempts.length > 0
                  ? [['attempts', `Part I Attempts (${attempts.length})`]]
                  : []),
                ...(paper.part2_max > 0 && paper.part2_delivery_mode === 'online'
                  ? [['submissions', 'Part II Attempts']]
                  : []),
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  aria-current={tab === key ? 'page' : undefined}
                  className={`rounded-lg px-4 py-2.5 text-sm font-medium ${tab === key ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'}`}
                >
                  {label}
                </button>
              ))}
            </nav>
            {tab === 'marks' && (
              <PaperMarksPanel key={(paper.updated_at as string) || paper.id} paper={paper} />
            )}
            {tab === 'submissions' &&
              paper.part2_max > 0 &&
              paper.part2_delivery_mode === 'online' && <Part2Submissions paperId={paper.id} />}
            {tab === 'part2' && hasOnlinePart2 && (
              <section className="space-y-5" aria-label="Part II question paper">
                <header className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold">Part II question paper</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Upload or replace the PDF students read before uploading their answers.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {paper.part2_pdf_url && (
                      <Button asChild variant="outline">
                        <a href={paper.part2_pdf_url} target="_blank" rel="noreferrer">
                          View current PDF
                        </a>
                      </Button>
                    )}
                    <label
                      className={`inline-flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm font-medium ${busy ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
                    >
                      <Upload className="h-4 w-4" />
                      {busy ? 'Uploading...' : paper.part2_pdf_url ? 'Replace PDF' : 'Upload PDF'}
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="sr-only"
                        aria-label="Part II question paper PDF"
                        disabled={busy}
                        onChange={uploadPart2}
                      />
                    </label>
                  </div>
                </header>
                {paper.part2_pdf_url ? (
                  <iframe
                    key={paper.part2_pdf_url}
                    src={paper.part2_pdf_url + '#toolbar=0'}
                    title="Part II question paper preview"
                    className="h-[65vh] w-full rounded-xl border bg-white"
                  />
                ) : (
                  <div className="rounded-xl border border-dashed bg-card p-12 text-center text-sm text-muted-foreground">
                    No question PDF uploaded yet. Choose Upload PDF to add it.
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  PDF files up to 25 MB. Existing student answer uploads are retained.
                </p>
              </section>
            )}
            {tab === 'questions' && hasOnlinePart1 && (
              <section className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">Part I questions & answer key</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Insert, remove, move, or replace questions. Earlier attempts keep their
                      original questions; answer-key corrections recalculate their marks.
                    </p>
                    {attempts.length > 0 &&
                      paper.question_maximum !== undefined &&
                      paper.question_maximum !== paper.part1_max && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          Attempt scores use their original question totals. Class results are
                          converted to this paper&apos;s {paper.part1_max}-mark scale.
                        </p>
                      )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      disabled={busy || dirty}
                      onClick={() => setZipImport(true)}
                    >
                      <FileArchive className="mr-2 h-4 w-4" />
                      Import MCQ ZIP
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy || !dirty}
                      onClick={() => {
                        setQuestions(savedQuestions.current);
                        setDirty(false);
                        setError('');
                      }}
                    >
                      Discard changes
                    </Button>
                    <Button disabled={busy || !dirty} onClick={saveQuestions}>
                      <Save className="mr-2 h-4 w-4" />
                      {busy ? 'Saving…' : 'Save questions'}
                    </Button>
                  </div>
                </div>
                <PaperQuestionEditor
                  paperId={paper.id}
                  questions={questions}
                  busy={busy}
                  onChange={(items) => {
                    setQuestions(items);
                    setDirty(true);
                    setSaved('');
                  }}
                  onBusy={setBusy}
                  onError={setError}
                />
              </section>
            )}
            {tab === 'attempts' && (
              <section className="space-y-4">
                <h2 className="text-lg font-semibold">Online attempts</h2>
                {attempts.length ? (
                  <div className="overflow-x-auto rounded-xl border bg-card">
                    <table className="w-full text-sm">
                      <thead className="border-b bg-muted/50 text-left text-xs uppercase text-muted-foreground">
                        <tr>
                          {['Student', 'Started', 'Status', 'Part I score', 'Review'].map(
                            (label) => (
                              <th key={label} className="px-4 py-3" scope="col">
                                {label}
                              </th>
                            )
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {attempts.map((attempt) => (
                          <tr key={attempt.id}>
                            <td className="px-4 py-4">
                              <p className="font-medium">{attempt.full_name}</p>
                              <p className="text-xs text-muted-foreground">{attempt.school}</p>
                            </td>
                            <td className="whitespace-nowrap px-4 py-4 text-muted-foreground">
                              {new Date(attempt.started_at).toLocaleString()}
                            </td>
                            <td className="px-4 py-4">
                              {attempt.submitted_at ? 'Submitted' : 'In progress'}
                            </td>
                            <td className="px-4 py-4">
                              {attempt.score === null
                                ? 'Pending'
                                : `${attempt.score} / ${attempt.total_points}`}
                            </td>
                            <td className="px-4 py-4">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => openReview(attempt.id)}
                              >
                                Review
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">
                    No online attempts yet.
                  </div>
                )}
              </section>
            )}
            {zipImport && hasOnlinePart1 && (
              <PaperZipImport
                paper={paper}
                questions={questions}
                onClose={() => setZipImport(false)}
                onImported={(count) => {
                  setZipImport(false);
                  setSaved(`Imported ${count} MCQ questions from ZIP.`);
                  setTab('questions');
                  setRevision((v) => v + 1);
                }}
              />
            )}
            {editing && (
              <PaperSetup
                paper={paper}
                onClose={() => setEditing(false)}
                onSaved={(updated) => {
                  setPaper(updated);
                  setEditing(false);
                  setSaved('Paper details and group access saved.');
                  setRevision((v) => v + 1);
                }}
              />
            )}
            {review && (
              <Dialog
                open
                onOpenChange={(open) => {
                  if (!open) setReview(null);
                }}
              >
                <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>
                      {review.attempt.full_name} · {paper.title}
                    </DialogTitle>
                  </DialogHeader>
                  <p className="text-sm text-muted-foreground">
                    {review.attempt.score === null
                      ? 'Not submitted'
                      : `${review.attempt.score} / ${review.attempt.total_points} marks`}
                  </p>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left">
                        {['Question', 'Selected', 'Correct', 'Marks'].map((label) => (
                          <th key={label} className="py-3">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {review.answers.map((answer) => (
                        <tr key={answer.question_id}>
                          <td className="py-3">{answer.order_index + 1}</td>
                          <td>
                            {answer.selected_option
                              ? letters.indexOf(
                                  answer.selected_option as (typeof letters)[number]
                                ) + 1
                              : '—'}
                          </td>
                          <td>
                            {answer.correct_option
                              ? letters.indexOf(answer.correct_option as (typeof letters)[number]) +
                                1
                              : '—'}
                          </td>
                          <td>
                            {answer.is_correct ? answer.points : 0} / {answer.points}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </DialogContent>
              </Dialog>
            )}
          </>
        )
      )}
    </div>
  );
}
