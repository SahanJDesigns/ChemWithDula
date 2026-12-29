'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { PaperMark, ProgressPaper } from '@/lib/types';
import { apiRequest } from '@/lib/api-client';
import { formatMark, percentage } from '@/lib/progress';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function StudentMarkRow({ mark, paper }: { mark: PaperMark; paper: ProgressPaper & {delivery_mode?:'online'|'physical'} }) {
  const [part1, setPart1] = useState(mark.part1_score === null ? '' : String(mark.part1_score));
  const [part2, setPart2] = useState(mark.part2_score === null ? '' : String(mark.part2_score));
  const [savedValues, setSavedValues] = useState([part1, part2]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const dirty = part1 !== savedValues[0] || part2 !== savedValues[1];
  const combined = part1.trim() !== '' && (paper.part2_max===0 || part2.trim() !== '') ? Number(part1) + (paper.part2_max===0?0:Number(part2)) : null;

  async function save() {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      await apiRequest(`/api/papers/${paper.id}/marks`, { method: 'PUT', body: JSON.stringify({
        student_id: mark.student_id, part1_score: part1.trim() === '' ? null : Number(part1), part2_score: part2.trim() === '' ? null : Number(part2),
      }) });
      setSavedValues([part1, part2]);
      setSaved(true);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save marks.'); }
    finally { setSaving(false); }
  }

  return <tr>
    <td className="min-w-[180px] px-4 py-4"><Link className="font-medium text-primary hover:underline" href={`/teacher/students/${mark.student_id}`}>{mark.full_name}</Link><p className="mt-1 text-xs text-muted-foreground">{mark.school || 'School not added'}</p>{mark.email&&<p className="mt-1 break-all text-xs text-muted-foreground">{mark.email}</p>}</td>
    <td className="min-w-[130px] px-4 py-4">{paper.delivery_mode==='online'?<div><span className="font-medium">{formatMark(mark.part1_score)}</span><p className="mt-1 text-xs text-muted-foreground">Automatically graded</p></div>:<Input type="number" inputMode="decimal" min={0} max={paper.part1_max} step="any" placeholder="Pending" aria-label={`Part I mark for ${mark.full_name}`} value={part1} disabled={saving} onChange={event => { setPart1(event.target.value); setSaved(false); setError(''); }} />}</td>
    <td className="min-w-[130px] px-4 py-4">{paper.part2_max===0?<span className="text-xs text-muted-foreground">Not included</span>:<Input type="number" inputMode="decimal" min={0} max={paper.part2_max} step="any" placeholder="Pending" aria-label={`Part II mark for ${mark.full_name}`} value={part2} disabled={saving} onChange={event => { setPart2(event.target.value); setSaved(false); setError(''); }} />}</td>
    <td className="whitespace-nowrap px-4 py-4"><p className="font-medium">{formatMark(combined)}{combined !== null && ` / ${paper.part1_max + paper.part2_max}`}</p>{combined !== null && <p className="mt-1 text-xs text-muted-foreground">{formatMark(percentage(combined, paper.part1_max + paper.part2_max))}%</p>}</td>
    <td className="min-w-[160px] px-4 py-4"><Button size="sm" variant={dirty ? 'default' : 'outline'} disabled={saving || !dirty} onClick={save} aria-label={`Save marks for ${mark.full_name}`}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{saving ? 'Saving...' : 'Save marks'}</Button>{saved && !dirty && <p role="status" className="mt-2 flex items-center gap-1 text-xs text-emerald-700"><Check className="h-3 w-3" />Saved</p>}{error && <p role="alert" className="mt-2 max-w-xs text-xs text-destructive">{error}</p>}</td>
  </tr>;
}
