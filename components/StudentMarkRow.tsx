'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { PaperMark, ProgressPaper } from '@/lib/types';
import { apiRequest } from '@/lib/api-client';
import { formatMark, percentage } from '@/lib/progress';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function StudentMarkRow({
  mark,
  paper,
}: {
  mark: PaperMark;
  paper: ProgressPaper & { delivery_mode?: 'online' | 'physical' };
}) {
  const firstInput = useRef<HTMLInputElement>(null),
    secondInput = useRef<HTMLInputElement>(null);
  const [part1, setPart1] = useState(mark.part1_score === null ? '' : String(mark.part1_score));
  const [part2, setPart2] = useState(mark.part2_score === null ? '' : String(mark.part2_score));
  const [savedValues, setSavedValues] = useState([part1, part2]);
  const [saving, setSaving] = useState(false),
    [saved, setSaved] = useState(false),
    [error, setError] = useState('');
  const changed1 = part1 !== savedValues[0],
    changed2 = part2 !== savedValues[1];
  const dirty = changed1 || changed2;
  const combined =
    (paper.part1_max === 0 || part1.trim() !== '') && (paper.part2_max === 0 || part2.trim() !== '')
      ? (paper.part1_max === 0 ? 0 : Number(part1)) + (paper.part2_max === 0 ? 0 : Number(part2))
      : null;

  async function save() {
    if (saving || !dirty) return;
    if (
      (paper.part1_max > 0 && !firstInput.current?.reportValidity()) ||
      (paper.part2_max > 0 && !secondInput.current?.reportValidity())
    )
      return;
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const body = {
        student_id: mark.student_id,
        ...(changed1 ? { part1_score: part1.trim() === '' ? null : Number(part1) } : {}),
        ...(changed2 ? { part2_score: part2.trim() === '' ? null : Number(part2) } : {}),
      };
      const result = await apiRequest<{ part1_score: number | null; part2_score: number | null }>(
        `/api/papers/${paper.id}/marks`,
        { method: 'PUT', body: JSON.stringify(body) }
      );
      const next1 = result.part1_score === null ? '' : String(result.part1_score);
      const next2 = result.part2_score === null ? '' : String(result.part2_score);
      setPart1(next1);
      setPart2(next2);
      setSavedValues([next1, next2]);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save marks.');
    } finally {
      setSaving(false);
    }
  }

  function change(part: 1 | 2, value: string) {
    if (part === 1) setPart1(value);
    else setPart2(value);
    setSaved(false);
    setError('');
  }

  return (
    <tr>
      <td className="min-w-[180px] px-4 py-4">
        <Link
          className="font-medium text-primary hover:underline"
          href={`/teacher/students/${mark.student_id}`}
        >
          {mark.full_name}
        </Link>
        <p className="mt-1 text-xs text-muted-foreground">{mark.school || 'School not added'}</p>
        {mark.email && <p className="mt-1 break-all text-xs text-muted-foreground">{mark.email}</p>}
      </td>
      <td className="min-w-[150px] px-4 py-4">
        {paper.part1_max > 0 ? (
          <>
            <Input
              ref={firstInput}
              type="number"
              inputMode="decimal"
              min={0}
              max={paper.part1_max}
              step="any"
              placeholder="Pending"
              aria-label={`Part I mark for ${mark.full_name}`}
              value={part1}
              disabled={saving}
              onChange={(event) => change(1, event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void save();
                }
              }}
            />
            {mark.automatic_part1_score !== null && mark.automatic_part1_score !== undefined && (
              <p className="mt-2 text-xs text-muted-foreground">
                Automatic score: {formatMark(mark.automatic_part1_score)}
              </p>
            )}
          </>
        ) : (
          <span className="text-xs text-muted-foreground">Not included</span>
        )}
      </td>
      <td className="min-w-[150px] px-4 py-4">
        {paper.part2_max > 0 ? (
          <Input
            ref={secondInput}
            type="number"
            inputMode="decimal"
            min={0}
            max={paper.part2_max}
            step="any"
            placeholder="Pending"
            aria-label={`Part II mark for ${mark.full_name}`}
            value={part2}
            disabled={saving}
            onChange={(event) => change(2, event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void save();
              }
            }}
          />
        ) : (
          <span className="text-xs text-muted-foreground">Not included</span>
        )}
      </td>
      <td className="whitespace-nowrap px-4 py-4">
        <p className="font-medium">
          {formatMark(combined)}
          {combined !== null && ` / ${paper.part1_max + paper.part2_max}`}
        </p>
        {combined !== null && (
          <p className="mt-1 text-xs text-muted-foreground">
            {formatMark(percentage(combined, paper.part1_max + paper.part2_max))}%
          </p>
        )}
      </td>
      <td className="min-w-[130px] px-4 py-4">
        <Button
          size="sm"
          variant={dirty ? 'default' : 'outline'}
          disabled={saving || !dirty}
          onClick={save}
          aria-label={`Save marks for ${mark.full_name}`}
        >
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {saving ? 'Saving...' : 'Save marks'}
        </Button>
        {saved && !dirty && (
          <p role="status" className="mt-2 flex items-center gap-1 text-xs text-emerald-700">
            <Check className="h-3 w-3" />
            Saved
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 max-w-xs text-xs text-destructive">
            {error}
          </p>
        )}
      </td>
    </tr>
  );
}
