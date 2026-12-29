'use client';

import { ChangeEvent } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import type { PaperQuestion } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const letters = ['a', 'b', 'c', 'd', 'e'] as const;
interface Props {
  paperId: string;
  questions: PaperQuestion[];
  busy: boolean;
  onChange: (questions: PaperQuestion[]) => void;
  onBusy: (busy: boolean) => void;
  onError: (message: string) => void;
}

export default function PaperQuestionEditor({
  paperId,
  questions,
  busy,
  onChange,
  onBusy,
  onError,
}: Props) {
  function renumber(items: PaperQuestion[]) {
    return items.map((question, index) => ({
      ...question,
      order_index: index,
      question_text: /^Question \d+$/.test(question.question_text)
        ? `Question ${index + 1}`
        : question.question_text,
    }));
  }
  function insert(index: number) {
    if (questions.length >= 200) return;
    const question: PaperQuestion = {
      id: crypto.randomUUID(),
      exam_id: paperId,
      question_text: `Question ${index + 1}`,
      image_url: null,
      option_a: '(1)',
      option_b: '(2)',
      option_c: '(3)',
      option_d: '(4)',
      option_e: '(5)',
      correct_option: null,
      order_index: index,
      points: 1,
      created_at: new Date().toISOString(),
    };
    onChange(renumber([...questions.slice(0, index), question, ...questions.slice(index)]));
  }
  function move(index: number, change: number) {
    const next = [...questions];
    [next[index], next[index + change]] = [next[index + change], next[index]];
    onChange(renumber(next));
  }
  function edit(id: string, patch: Partial<PaperQuestion>) {
    onChange(
      questions.map((question) => (question.id === id ? { ...question, ...patch } : question))
    );
  }
  async function upload(id: string, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    onBusy(true);
    onError('');
    try {
      const body = new FormData();
      body.append('file', file);
      const result = await apiRequest<{ image_url: string }>(
        `/api/papers/${paperId}/question-images`,
        { method: 'POST', body }
      );
      edit(id, { image_url: result.image_url });
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Unable to upload the question image.');
    } finally {
      onBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm text-muted-foreground">
          {questions.length} {questions.length === 1 ? 'question' : 'questions'} / 200
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={busy || questions.length >= 200}
          onClick={() => insert(questions.length)}
        >
          <Plus className="mr-2 h-4 w-4" />
          Add question
        </Button>
      </div>
      {!questions.length && (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          Add your first question or import images from a ZIP.
        </p>
      )}
      {questions.map((question, index) => (
        <article
          key={question.id}
          aria-label={`Edit question ${index + 1}`}
          className="space-y-5 rounded-xl border bg-card p-4 sm:p-5"
        >
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold">Question {index + 1}</h3>
              <p
                className={`mt-1 text-xs ${question.correct_option ? 'text-emerald-700' : 'text-amber-700'}`}
              >
                {question.correct_option
                  ? `Answer: (${letters.indexOf(question.correct_option) + 1})`
                  : 'Choose the correct answer'}{' '}
                · {question.points} {question.points === 1 ? 'mark' : 'marks'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy || questions.length >= 200}
                onClick={() => insert(index)}
                aria-label={`Insert before question ${index + 1}`}
              >
                <Plus className="mr-1 h-3.5 w-3.5" />
                Insert before
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                disabled={busy || index === 0}
                onClick={() => move(index, -1)}
                aria-label={`Move question ${index + 1} up`}
              >
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                disabled={busy || index === questions.length - 1}
                onClick={() => move(index, 1)}
                aria-label={`Move question ${index + 1} down`}
              >
                <ArrowDown className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="text-destructive"
                disabled={busy}
                onClick={() => onChange(renumber(questions.filter((q) => q.id !== question.id)))}
                aria-label={`Remove question ${index + 1}`}
              >
                <Trash2 className="mr-1 h-3.5 w-3.5" />
                Remove
              </Button>
            </div>
          </header>
          <div className="space-y-2">
            <Label htmlFor={`question-${question.id}`}>Question text</Label>
            <Textarea
              id={`question-${question.id}`}
              value={question.question_text}
              onChange={(event) => edit(question.id, { question_text: event.target.value })}
              maxLength={10000}
              disabled={busy}
            />
          </div>
          <div className="space-y-3 rounded-lg border bg-muted/10 p-3">
            {question.image_url ? (
              <img
                loading="lazy"
                src={question.image_url}
                alt={`Question ${index + 1}`}
                className="max-h-[70vh] max-w-full rounded-lg border bg-white object-contain"
              />
            ) : (
              <p className="text-sm text-muted-foreground">No question image added.</p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <label
                className={`inline-flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm font-medium ${busy ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
              >
                <ImagePlus className="h-4 w-4" />
                {question.image_url ? 'Change image' : 'Upload image'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="sr-only"
                  aria-label={`Question ${index + 1} image`}
                  disabled={busy}
                  onChange={(event) => void upload(question.id, event)}
                />
              </label>
              {question.image_url && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => edit(question.id, { image_url: null })}
                >
                  Remove image
                </Button>
              )}
              <span className="text-xs text-muted-foreground">
                PNG, JPEG, WebP, or GIF, up to 5 MB.
              </span>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {letters.map((letter, option) => (
              <div key={letter} className="space-y-2">
                <Label htmlFor={`question-${question.id}-${letter}`}>Option ({option + 1})</Label>
                <Input
                  id={`question-${question.id}-${letter}`}
                  value={question[`option_${letter}`]}
                  onChange={(event) =>
                    edit(question.id, { [`option_${letter}`]: event.target.value })
                  }
                  maxLength={2000}
                  disabled={busy}
                />
                {question[`option_${letter}_image_url`] && (
                  <img
                    loading="lazy"
                    src={question[`option_${letter}_image_url`] || ''}
                    alt={`Option ${option + 1}`}
                    className="max-h-40 rounded object-contain"
                  />
                )}
              </div>
            ))}
          </div>
          <div className="max-w-xs space-y-2">
            <Label htmlFor={`key-${question.id}`}>Correct answer</Label>
            <select
              id={`key-${question.id}`}
              value={question.correct_option || ''}
              onChange={(event) =>
                edit(question.id, {
                  correct_option: (event.target.value || null) as PaperQuestion['correct_option'],
                })
              }
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              disabled={busy}
            >
              <option value="">Not set</option>
              {letters.map((letter, option) => (
                <option key={letter} value={letter}>
                  ({option + 1})
                </option>
              ))}
            </select>
          </div>
        </article>
      ))}
    </div>
  );
}
