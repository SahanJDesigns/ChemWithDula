'use client';

import { FormEvent, useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { Paper } from '@/lib/types';
import { apiRequest } from '@/lib/api-client';
import GroupPicker from '@/components/GroupPicker';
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
import { Textarea } from '@/components/ui/textarea';

function localTime(value: string | null | undefined) {
  if (!value) return '';
  const date = new Date(value),
    pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export function paperPayload(paper: Paper) {
  return { ...paper, group_ids: paper.groups.map((group) => group.id) };
}

export default function PaperSetup({
  paper,
  onClose,
  onSaved,
  initialGroup,
}: {
  paper?: Paper;
  onClose: () => void;
  onSaved: (paper: Paper) => void;
  initialGroup?: string;
}) {
  const [title, setTitle] = useState(paper?.title || ''),
    [description, setDescription] = useState(paper?.description || '');
  const [date, setDate] = useState(
    paper?.paper_date.slice(0, 10) || new Date().toISOString().slice(0, 10)
  );
  const [groups, setGroups] = useState<string[]>(
    paper?.groups.map((group) => group.id) || (initialGroup ? [initialGroup] : [])
  );
  const [mode, setMode] = useState<'physical' | 'online'>(paper?.delivery_mode || 'physical');
  const [mode2, setMode2] = useState<'physical' | 'online'>(
    paper?.part2_delivery_mode || 'physical'
  );
  const part1 = paper?.part1_max && paper.part1_max > 0 ? paper.part1_max : 50;
  const part2 = paper?.part2_max && paper.part2_max > 0 ? paper.part2_max : 100;
  const [included1, setIncluded1] = useState((paper?.part1_max ?? 50) > 0);
  const [included2, setIncluded2] = useState((paper?.part2_max ?? 100) > 0);
  const [count, setCount] = useState(
    String(paper?.question_count || Math.min(200, Math.max(1, Math.round(paper?.part1_max || 50))))
  );
  const [duration, setDuration] = useState(String(paper?.duration_minutes || 120));
  const [start, setStart] = useState(localTime(paper?.start_time)),
    [end, setEnd] = useState(localTime(paper?.end_time));
  const [start2, setStart2] = useState(localTime(paper?.part2_start_time)),
    [end2, setEnd2] = useState(localTime(paper?.part2_end_time));
  const [published, setPublished] = useState(paper?.is_published ?? true),
    [saving, setSaving] = useState(false),
    [error, setError] = useState('');
  const hasQuestions = !!paper?.question_count;
  const onlineMaximum = hasQuestions
    ? (paper?.question_maximum ?? paper?.part1_max ?? Number(count))
    : Number(count);
  const maximum = !included1 ? 0 : mode === 'online' ? onlineMaximum : Number(part1);
  const selectClass =
    'h-10 w-full min-w-0 rounded-md border bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50';

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!included1 && !included2) {
      setError('Include at least one paper part.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const body = {
        title,
        description,
        paper_date: date,
        group_ids: groups,
        delivery_mode: mode,
        part1_max: maximum,
        duration_minutes: Number(duration),
        question_count: Number(count),
        start_time: included1 && start ? new Date(start).toISOString() : null,
        end_time: included1 && end ? new Date(end).toISOString() : null,
        part2_max: included2 ? part2 : 0,
        part2_delivery_mode: included2 ? mode2 : 'physical',
        part2_start_time: included2 && start2 ? new Date(start2).toISOString() : null,
        part2_end_time: included2 && end2 ? new Date(end2).toISOString() : null,
        is_published: published,
      };
      const result = await apiRequest<{ paper: Paper }>(
        paper ? `/api/papers/${paper.id}` : '/api/papers',
        { method: paper ? 'PATCH' : 'POST', body: JSON.stringify(body) }
      );
      onSaved(result.paper);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save paper.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent className="flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-4xl flex-col gap-0 overflow-hidden rounded-2xl p-0">
        <DialogHeader className="shrink-0 border-b px-5 py-5 pr-12 sm:px-6">
          <DialogTitle>{paper ? 'Edit paper' : 'Create a paper'}</DialogTitle>
          <DialogDescription>
            Include either part or both, then choose each part&apos;s delivery and availability.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 space-y-6 overflow-y-auto p-5 sm:p-6">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_190px]">
              <div className="space-y-2">
                <Label htmlFor="new-paper-title">Paper title</Label>
                <Input
                  id="new-paper-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={200}
                  required
                  disabled={saving}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="new-paper-date">Paper date</Label>
                <Input
                  id="new-paper-date"
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                  required
                  disabled={saving}
                  className="min-w-0"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-paper-description">Instructions / description</Label>
              <Textarea
                id="new-paper-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={10000}
                disabled={saving}
                rows={2}
              />
            </div>

            <div
              className="grid items-stretch gap-4 md:grid-cols-2"
              aria-label="Paper part settings"
            >
              <section
                aria-labelledby="part1-settings-title"
                className="flex min-w-0 flex-col rounded-xl border bg-card"
              >
                <div className="flex items-center gap-3 border-b bg-muted/30 px-4 py-4">
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-sm font-semibold text-primary"
                  >
                    01
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 id="part1-settings-title" className="font-semibold">
                      Part I
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Delivery, marks, and availability
                    </p>
                  </div>
                  <label className="flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      aria-label="Include Part I"
                      checked={included1}
                      onChange={(event) => setIncluded1(event.target.checked)}
                      disabled={saving}
                      className="h-4 w-4 accent-primary"
                    />
                    Include
                  </label>
                </div>
                <div className="flex flex-1 flex-col gap-4 p-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="new-paper-part1-mode">Delivery</Label>
                      <select
                        id="new-paper-part1-mode"
                        aria-label="Part I delivery"
                        value={mode}
                        onChange={(event) => setMode(event.target.value as typeof mode)}
                        disabled={saving || !included1}
                        className={selectClass}
                      >
                        <option value="physical">Physical</option>
                        <option value="online">Online</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="new-paper-p1">Maximum marks</Label>
                      <Input
                        id="new-paper-p1"
                        type="text"
                        value={maximum}
                        readOnly
                        aria-describedby="paper-marks-help"
                        className="bg-muted/40 text-muted-foreground"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="new-paper-start">Available from</Label>
                    <Input
                      id="new-paper-start"
                      aria-label="Part I available from"
                      type="datetime-local"
                      value={start}
                      onChange={(event) => setStart(event.target.value)}
                      disabled={saving || !included1}
                      className="min-w-0"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="new-paper-end">Available until</Label>
                    <Input
                      id="new-paper-end"
                      aria-label="Part I available until"
                      type="datetime-local"
                      value={end}
                      min={start || undefined}
                      onChange={(event) => setEnd(event.target.value)}
                      disabled={saving || !included1}
                      className="min-w-0"
                    />
                  </div>
                  <div className="mt-auto border-t pt-4">
                    {!included1 ? (
                      <p className="text-xs leading-5 text-muted-foreground">
                        Part I is not included. Select Include to enable it.
                      </p>
                    ) : mode === 'online' ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-2">
                            <Label htmlFor="new-paper-count">Questions</Label>
                            <Input
                              id="new-paper-count"
                              type="number"
                              min="1"
                              max="200"
                              value={count}
                              onChange={(event) => setCount(event.target.value)}
                              readOnly={hasQuestions}
                              disabled={saving}
                              required
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="new-paper-duration">Duration (min)</Label>
                            <Input
                              id="new-paper-duration"
                              type="number"
                              min="1"
                              max="1440"
                              value={duration}
                              onChange={(event) => setDuration(event.target.value)}
                              disabled={saving}
                              required
                            />
                          </div>
                        </div>
                        <p className="text-xs leading-5 text-muted-foreground">
                          Import the Part I question images from a ZIP in Manage paper. Maximum
                          marks follow the question totals.
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs leading-5 text-muted-foreground">
                        Students take this part in class. Import its MCQ images from a ZIP and enter
                        student marks in Manage paper.
                      </p>
                    )}
                  </div>
                </div>
              </section>

              <section
                aria-labelledby="part2-settings-title"
                className="flex min-w-0 flex-col rounded-xl border bg-card"
              >
                <div className="flex items-center gap-3 border-b bg-muted/30 px-4 py-4">
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-sm font-semibold text-primary"
                  >
                    02
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 id="part2-settings-title" className="font-semibold">
                      Part II
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Delivery, marks, and availability
                    </p>
                  </div>
                  <label className="flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      aria-label="Include Part II"
                      checked={included2}
                      onChange={(event) => setIncluded2(event.target.checked)}
                      disabled={saving}
                      className="h-4 w-4 accent-primary"
                    />
                    Include
                  </label>
                </div>
                <div className="flex flex-1 flex-col gap-4 p-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="new-paper-part2-mode">Delivery</Label>
                      <select
                        id="new-paper-part2-mode"
                        aria-label="Part II delivery"
                        value={mode2}
                        onChange={(event) => setMode2(event.target.value as typeof mode2)}
                        disabled={saving || !included2}
                        className={selectClass}
                      >
                        <option value="physical">Physical</option>
                        <option value="online">Online</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="new-paper-p2">Maximum marks</Label>
                      <Input
                        id="new-paper-p2"
                        type="text"
                        value={included2 ? part2 : 0}
                        readOnly
                        aria-describedby="paper-marks-help"
                        className="bg-muted/40 text-muted-foreground"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="new-paper-part2-start">Available from</Label>
                    <Input
                      id="new-paper-part2-start"
                      aria-label="Part II available from"
                      type="datetime-local"
                      value={start2}
                      onChange={(event) => setStart2(event.target.value)}
                      disabled={saving || !included2}
                      className="min-w-0"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="new-paper-part2-end">Available until</Label>
                    <Input
                      id="new-paper-part2-end"
                      aria-label="Part II available until"
                      type="datetime-local"
                      value={end2}
                      min={start2 || undefined}
                      onChange={(event) => setEnd2(event.target.value)}
                      disabled={saving || !included2}
                      className="min-w-0"
                    />
                  </div>
                  <div className="mt-auto border-t pt-4">
                    {!included2 ? (
                      <p className="text-xs leading-5 text-muted-foreground">
                        Part II is not included. Select Include to enable it.
                      </p>
                    ) : mode2 === 'online' ? (
                      <div className="rounded-lg bg-primary/5 p-3">
                        <p className="flex items-center gap-2 text-sm font-medium">
                          <FileText aria-hidden="true" className="h-4 w-4 text-primary" />
                          Answer PDF upload
                        </p>
                        <p className="mt-2 text-xs leading-5 text-muted-foreground">
                          Students upload their answer PDF during this time range. Enter their Part
                          II marks in Student marks.
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs leading-5 text-muted-foreground">
                        Students take this part in class. Enter their Part II marks in Student
                        marks.
                      </p>
                    )}
                  </div>
                </div>
              </section>
            </div>
            <p id="paper-marks-help" className="text-xs leading-5 text-muted-foreground">
              Maximum marks are read-only here. Enter each student&apos;s Part I and Part II scores
              in Manage paper &gt; Student marks. Each part uses its own time range.
            </p>
            <GroupPicker value={groups} onChange={setGroups} disabled={saving} />
            <label className="flex items-center gap-2 text-sm">
              <input
                id="new-paper-published"
                type="checkbox"
                checked={published}
                onChange={(event) => setPublished(event.target.checked)}
                disabled={saving}
                className="h-4 w-4 accent-primary"
              />
              Published to assigned groups
            </label>
            {included1 &&
              mode === 'online' &&
              (!paper || paper.delivery_mode !== mode || paper.part1_max === 0) && (
                <p className="text-xs leading-5 text-muted-foreground">
                  Online Part I is saved as a draft if its answer key is not complete.
                </p>
              )}
          </div>
          <div className="shrink-0 space-y-3 border-t bg-background px-5 py-4 sm:px-6">
            {error && (
              <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                {error}
              </p>
            )}
            {!included1 && !included2 && (
              <p role="alert" className="text-sm text-destructive">
                Include at least one paper part.
              </p>
            )}
            <div className="flex justify-end gap-3">
              <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving || !groups.length || (!included1 && !included2)}
              >
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {paper ? 'Save changes' : 'Create paper'}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
