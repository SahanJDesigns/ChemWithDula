'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { FileArchive, Loader2, Upload } from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import { isEmptyQuestionSlot, MCQ_ZIP_LIMIT, McqAnswer, readMcqZip } from '@/lib/mcq-zip';
import type { Paper, PaperQuestion } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface Preview {
  number: number;
  filename: string;
  answer: McqAnswer;
  url: string;
}
const letters = ['a', 'b', 'c', 'd', 'e'] as const;

export default function PaperZipImport({
  paper,
  questions,
  onClose,
  onImported,
}: {
  paper: Paper;
  questions: PaperQuestion[];
  onClose: () => void;
  onImported: (count: number) => void;
}) {
  const canReplace = questions.every(isEmptyQuestionSlot);
  const [mode, setMode] = useState(canReplace ? 'replace_empty' : 'append');
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState<Preview[]>([]),
    [ignored, setIgnored] = useState<string[]>([]);
  const [parsing, setParsing] = useState(false),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState('');
  const urls = useRef<string[]>([]),
    generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
      urls.current.forEach((url) => URL.revokeObjectURL(url));
    },
    []
  );
  const total = (mode === 'append' ? questions.length : 0) + preview.length;

  async function choose(value: File | undefined) {
    const current = ++generation.current;
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current = [];
    setFile(null);
    setPreview([]);
    setIgnored([]);
    setError('');
    setParsing(false);
    if (!value) return;
    if (!value.name.toLowerCase().endsWith('.zip') || value.size > MCQ_ZIP_LIMIT) {
      setError('Choose a ZIP file up to 25 MB.');
      return;
    }
    setParsing(true);
    try {
      const parsed = await readMcqZip(await value.arrayBuffer());
      if (generation.current !== current) return;
      const items = parsed.questions.map((question) => ({
        number: question.number,
        filename: question.filename,
        answer: question.answer,
        url: URL.createObjectURL(new Blob([question.data], { type: question.mimeType })),
      }));
      urls.current = items.map((item) => item.url);
      setFile(value);
      setPreview(items);
      setIgnored(parsed.ignoredFiles);
    } catch (err) {
      if (generation.current === current)
        setError(err instanceof Error ? err.message : 'Unable to read this ZIP.');
    } finally {
      if (generation.current === current) setParsing(false);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file || !preview.length || parsing || uploading) return;
    setUploading(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', file);
      body.append('mode', mode);
      body.append('expected_revision', String(paper.questions_revision));
      body.append(
        'custom_answers',
        JSON.stringify(
          Object.fromEntries(preview.map((question) => [question.number, question.answer]))
        )
      );
      const result = await apiRequest<{ imported: number }>(
        `/api/papers/${paper.id}/questions/import`,
        { method: 'POST', body }
      );
      onImported(result.imported);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to import MCQs.');
    } finally {
      setUploading(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !uploading) onClose();
      }}
    >
      <DialogContent className="flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-4xl flex-col gap-0 overflow-hidden rounded-2xl p-0">
        <DialogHeader className="shrink-0 border-b p-5 pr-12 sm:p-6">
          <DialogTitle className="flex items-center gap-2">
            <FileArchive className="h-5 w-5 text-primary" />
            Import MCQ ZIP
          </DialogTitle>
          <DialogDescription>
            Upload question images and check the detected answers before importing into{' '}
            {paper.title} / Part I.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 space-y-5 overflow-y-auto p-5 sm:p-6">
            <div className="rounded-xl border bg-muted/30 p-4 text-sm leading-6">
              <p>
                Name each image with its question number and answer: <code>1-3.png</code> means
                question 1, answer 3; <code>Q2_b.jpg</code> means question 2, answer 2.
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                PNG, JPEG, WebP, or GIF. Folders are supported. Up to 200 questions, 5 MB per image,
                and 25 MB total after extraction. Each question is worth 1 mark.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="mcq-zip-file">Question ZIP file</Label>
                <Input
                  id="mcq-zip-file"
                  type="file"
                  accept=".zip,application/zip,application/x-zip-compressed"
                  disabled={parsing || uploading}
                  onChange={(event) => void choose(event.target.files?.[0])}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="mcq-zip-mode">Import method</Label>
                <select
                  id="mcq-zip-mode"
                  value={mode}
                  onChange={(event) => setMode(event.target.value)}
                  disabled={uploading}
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                >
                  <option value="replace_empty" disabled={!canReplace}>
                    Use ZIP as the empty answer sheet
                  </option>
                  <option value="append">Append after existing questions</option>
                </select>
              </div>
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
              {mode === 'replace_empty'
                ? 'The ZIP defines the question count and fills your empty answer sheet.'
                : `${questions.length} existing questions will be kept. New questions are added at the end.`}{' '}
              Online Part I maximum marks follow the question total. Physical maximum marks stay the
              same.
            </p>
            {parsing && (
              <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Reading ZIP and detecting answers...
              </p>
            )}
            {!!preview.length && (
              <section aria-label="MCQ ZIP preview" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">{preview.length} questions detected</h2>
                  <span className="text-xs text-muted-foreground">
                    {total} questions after import
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {preview.map((question) => (
                    <article
                      key={question.number}
                      className="min-w-0 space-y-3 rounded-xl border bg-card p-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-sm font-semibold">Question {question.number}</h3>
                        <span
                          className="truncate text-xs text-muted-foreground"
                          title={question.filename}
                        >
                          {question.filename}
                        </span>
                      </div>
                      <img
                        src={question.url}
                        alt={`Preview of question ${question.number}`}
                        className="h-40 w-full rounded border bg-white object-contain"
                      />
                      <div className="flex items-center justify-between gap-3">
                        <Label htmlFor={`zip-answer-${question.number}`}>Correct answer</Label>
                        <select
                          id={`zip-answer-${question.number}`}
                          value={question.answer}
                          onChange={(event) =>
                            setPreview((items) =>
                              items.map((item) =>
                                item.number === question.number
                                  ? { ...item, answer: event.target.value as McqAnswer }
                                  : item
                              )
                            )
                          }
                          disabled={uploading}
                          className="h-9 w-24 rounded-md border bg-background px-3 text-sm"
                        >
                          {letters.map((letter, index) => (
                            <option key={letter} value={letter}>
                              {index + 1}
                            </option>
                          ))}
                        </select>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}
            {!!ignored.length && (
              <details className="rounded-lg border p-3 text-xs text-muted-foreground">
                <summary className="cursor-pointer">{ignored.length} files ignored</summary>
                <ul className="mt-2 list-inside list-disc space-y-1">
                  {ignored.slice(0, 10).map((name, index) => (
                    <li key={index} className="break-all">
                      {name}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
          <div className="shrink-0 space-y-3 border-t bg-background p-5 sm:px-6 sm:py-4">
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            {total > 200 && (
              <p role="alert" className="text-sm text-destructive">
                A paper can contain at most 200 questions. Choose a smaller ZIP.
              </p>
            )}
            <div className="flex justify-end gap-3">
              <Button type="button" variant="outline" disabled={uploading} onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!file || !preview.length || parsing || uploading || total > 200}
              >
                {uploading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="mr-2 h-4 w-4" />
                )}
                {uploading ? 'Importing...' : `Import ${preview.length || ''} questions`}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
