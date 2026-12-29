'use client';
import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, FileText, Loader2, Upload } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';
import { apiRequest } from '@/lib/api-client';
import { partAvailability } from '@/lib/paper-parts';
import type { Paper, Part2Submission } from '@/lib/types';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Colombo',
  dateStyle: 'medium',
  timeStyle: 'short',
});
export default function Part2Upload({ groupId, paperId }: { groupId: string; paperId: string }) {
  const { ready } = useDashboardAccess('student');
  const [paper, setPaper] = useState<Paper | null>(null),
    [submissions, setSubmissions] = useState<Part2Submission[]>([]);
  const [loading, setLoading] = useState(true),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [file, setFile] = useState<File | null>(null),
    [revision, setRevision] = useState(0),
    [now, setNow] = useState(Date.now());
  const base = `/api/workspaces/${groupId}/papers/${paperId}/part2`;
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    apiRequest<{ paper: Paper; submissions: Part2Submission[] }>(base, {
      signal: controller.signal,
    })
      .then((result) => {
        setPaper(result.paper);
        setSubmissions(result.submissions);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [ready, base, revision]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const available = paper ? partAvailability(paper, 2, now) : 'scheduled';
  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!file || uploading) return;
    setUploading(true);
    setError('');
    setNotice('');
    try {
      if (file.type !== 'application/pdf' || file.size === 0 || file.size > 25 * 1024 * 1024)
        throw new Error('Choose a PDF file up to 25 MB.');
      const body = new FormData();
      body.append('file', file);
      body.append('question_pdf_url', paper?.part2_pdf_url || '');
      const result = await apiRequest<{ submission: Part2Submission }>(base, {
        method: 'POST',
        body,
      });
      setSubmissions((previous) => [result.submission, ...previous]);
      setFile(null);
      setNotice('Your Part II answer PDF has been submitted.');
      const input = document.getElementById('part2-answer-file') as HTMLInputElement | null;
      if (input) input.value = '';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload your PDF.');
    } finally {
      setUploading(false);
    }
  }
  return (
    <DashboardLayout role="student">
      <div className="mx-auto w-full max-w-4xl space-y-6 p-4 sm:p-6 lg:p-8">
        <Link
          href={`/student/groups/${groupId}?view=exams`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to class exams
        </Link>
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-destructive/30 bg-card p-4 text-sm text-destructive"
          >
            {error}
            <Button
              variant="outline"
              size="sm"
              className="ml-3"
              onClick={() => setRevision((v) => v + 1)}
            >
              Reload
            </Button>
          </div>
        )}
        {!ready || loading ? (
          <Loader2 className="mx-auto my-20 h-6 w-6 animate-spin" aria-label="Loading Part II" />
        ) : (
          paper && (
            <>
              <header>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                  Part II / Online PDF submission
                </span>
                <h1 className="mt-4 break-words text-2xl font-bold sm:text-3xl">{paper.title}</h1>
                {paper.description && (
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                    {paper.description}
                  </p>
                )}
              </header>
              <section className="rounded-xl border bg-card p-5">
                <h2 className="font-semibold">Part II availability</h2>
                <dl className="mt-3 grid gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted-foreground">Opens</dt>
                    <dd className="mt-1 font-medium">
                      {paper.part2_start_time
                        ? dateFormat.format(new Date(paper.part2_start_time))
                        : 'Available immediately'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Closes</dt>
                    <dd className="mt-1 font-medium">
                      {paper.part2_end_time
                        ? dateFormat.format(new Date(paper.part2_end_time))
                        : 'No closing time set'}
                    </dd>
                  </div>
                </dl>
                <p className="mt-3 text-xs text-muted-foreground">
                  Sri Lanka time. This schedule is independent of Part I.
                </p>
                {paper.part2_pdf_url && (available === 'open' || submissions.length > 0) && (
                  <Button asChild variant="outline" className="mt-4">
                    <a href={paper.part2_pdf_url} target="_blank" rel="noreferrer">
                      <FileText className="mr-2 h-4 w-4" />
                      View Part II question paper
                    </a>
                  </Button>
                )}
              </section>
              {notice && (
                <p
                  role="status"
                  className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
                >
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  {notice}
                </p>
              )}
              <section className="rounded-xl border bg-card p-5 sm:p-6">
                <h2 className="text-lg font-semibold">
                  {submissions.length ? 'Upload a new version' : 'Upload your answer PDF'}
                </h2>
                {available === 'open' ? (
                  <form onSubmit={upload} className="mt-4 space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="part2-answer-file">Part II answer PDF</Label>
                      <Input
                        id="part2-answer-file"
                        type="file"
                        accept="application/pdf,.pdf"
                        disabled={uploading}
                        onChange={(event) => setFile(event.target.files?.[0] || null)}
                        required
                      />
                      <p className="text-xs leading-5 text-muted-foreground">
                        PDF files up to 25 MB. You can upload a replacement before Part II closes;
                        previous versions remain saved.
                      </p>
                    </div>
                    {file && (
                      <p className="break-words text-sm">
                        {file.name} / {(file.size / 1024 / 1024).toFixed(2)} MB
                      </p>
                    )}
                    <Button type="submit" disabled={uploading || !file}>
                      {uploading ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="mr-2 h-4 w-4" />
                      )}
                      {uploading ? 'Uploading...' : 'Submit PDF'}
                    </Button>
                  </form>
                ) : (
                  <p className="mt-3 rounded-lg bg-muted p-4 text-sm">
                    {available === 'scheduled'
                      ? 'Part II is not open yet. Return during its allowed time range to upload your PDF.'
                      : 'Part II has closed. Your saved submissions remain available below.'}
                  </p>
                )}
              </section>
              <section className="space-y-4">
                <h2 className="text-lg font-semibold">Your submissions</h2>
                {submissions.length ? (
                  <div className="space-y-3">
                    {submissions.map((item, index) => (
                      <article
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4"
                      >
                        <div className="min-w-0">
                          <p className="break-words text-sm font-semibold">
                            {item.file_name}
                            {index === 0 && (
                              <span className="ml-2 rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-800">
                                Latest
                              </span>
                            )}
                          </p>
                          <p className="mt-2 text-xs text-muted-foreground">
                            {dateFormat.format(new Date(item.submitted_at))} /{' '}
                            {(item.file_size / 1024 / 1024).toFixed(2)} MB
                          </p>
                        </div>
                        <Button size="sm" variant="outline" asChild>
                          <a
                            href={`/api/files/${item.file_id}/${encodeURIComponent(item.file_name)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            View PDF
                          </a>
                        </Button>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                    No PDF submitted yet.
                  </div>
                )}
              </section>
            </>
          )
        )}
      </div>
    </DashboardLayout>
  );
}
