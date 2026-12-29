'use client';
import { useEffect, useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import type { Part2Submission } from '@/lib/types';
import { Button } from '@/components/ui/button';

export default function Part2Submissions({ paperId }: { paperId: string }) {
  const [items, setItems] = useState<Part2Submission[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    apiRequest<{ submissions: Part2Submission[] }>(`/api/papers/${paperId}/submissions`, {
      signal: controller.signal,
    })
      .then((result) => setItems(result.submissions))
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [paperId, revision]);
  const students = new Map<string, Part2Submission[]>();
  for (const item of items)
    students.set(item.student_id, [...(students.get(item.student_id) || []), item]);
  const pdfLink = (item: Part2Submission) =>
    `/api/files/${item.file_id}/${encodeURIComponent(item.file_name)}`;
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Part II PDF submissions</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Review each student&apos;s latest answer PDF and any earlier versions. Enter Part I and
            Part II scores in the Student marks tab.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={loading}
          onClick={() => setRevision((v) => v + 1)}
        >
          Refresh
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {loading ? (
        <Loader2
          className="mx-auto my-12 h-6 w-6 animate-spin"
          aria-label="Loading Part II submissions"
        />
      ) : items.length ? (
        <>
          <p className="text-sm text-muted-foreground">
            {students.size} students / {items.length} saved uploads
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            {[...students.entries()].map(([id, versions]) => {
              const latest = versions[0];
              return (
                <article key={id} className="min-w-0 rounded-xl border bg-card p-5">
                  <h3 className="font-semibold">{latest.full_name}</h3>
                  <p className="mt-1 break-all text-xs text-muted-foreground">{latest.email}</p>
                  <div className="mt-4 rounded-lg bg-muted/40 p-3">
                    <p className="break-words text-sm font-medium">{latest.file_name}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(latest.submitted_at).toLocaleString()} /{' '}
                      {(latest.file_size / 1024 / 1024).toFixed(2)} MB
                    </p>
                    <Button asChild size="sm" className="mt-3">
                      <a href={pdfLink(latest)} target="_blank" rel="noreferrer">
                        <FileText className="mr-2 h-4 w-4" />
                        View latest PDF
                      </a>
                    </Button>
                  </div>
                  {versions.length > 1 && (
                    <details className="mt-4 text-sm">
                      <summary className="cursor-pointer font-medium">
                        Earlier versions ({versions.length - 1})
                      </summary>
                      <ul className="mt-3 space-y-2">
                        {versions.slice(1).map((item) => (
                          <li key={item.id}>
                            <a
                              href={pdfLink(item)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-primary underline underline-offset-4"
                            >
                              {item.file_name}
                            </a>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {new Date(item.submitted_at).toLocaleString()}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </article>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">Showing the latest 500 uploads.</p>
        </>
      ) : (
        <div className="rounded-xl border border-dashed bg-card p-10 text-center">
          <FileText className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <p className="font-medium">No Part II submissions yet</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Student answer PDFs will appear here after upload.
          </p>
        </div>
      )}
    </section>
  );
}
