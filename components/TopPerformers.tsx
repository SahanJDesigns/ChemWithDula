'use client';

import { useEffect, useId, useState } from 'react';
import { Loader2, Trophy } from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import { formatMark, percentage, ReleasedResult } from '@/lib/progress';
import { TopPerformer } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import StudentAvatar from '@/components/StudentAvatar';

export default function TopPerformers({ results, studentId }: { results: ReleasedResult[]; studentId: string }) {
  const selectId = useId();
  const [selection, setSelection] = useState('');
  const selected = results.find(result => result.id === selection) || results[results.length - 1];
  const [performers, setPerformers] = useState<TopPerformer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const paperId = selected?.paper_id;
  const part = selected?.part;

  useEffect(() => {
    if (!paperId || !part) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setPerformers([]);
    apiRequest<{ performers: TopPerformer[] }>(`/api/progress/top-performers?paper_id=${paperId}&part=${part}`, { signal: controller.signal })
      .then(data => setPerformers(data.performers))
      .catch(err => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to load top performers.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [paperId, part, revision]);

  if (!selected) return <p className="rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">Top performers will appear when marks are added for a paper part.</p>;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-amber-100 p-3 text-amber-700"><Trophy className="h-6 w-6" /></div>
        <div><h2 className="text-lg font-semibold">Top performers</h2><p className="mt-1 text-sm text-muted-foreground">Top 10 positions for each released paper part, including tied marks.</p></div>
      </div>
      <div className="max-w-xl space-y-2">
        <Label htmlFor={selectId}>Paper and part</Label>
        <Select value={selected.id} onValueChange={setSelection}>
          <SelectTrigger id={selectId}><SelectValue /></SelectTrigger>
          <SelectContent>{[...results].reverse().map(result => <SelectItem key={result.id} value={result.id}>{result.label}</SelectItem>)}</SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Latest released part is selected by default. Parts without marks are excluded.</p>
      </div>
      {loading ? <Loader2 className="mx-auto my-16 h-6 w-6 animate-spin" aria-label="Loading top performers" /> : error ? (
        <div role="alert" className="rounded-xl border bg-card p-5"><p className="mb-3 text-sm text-destructive">{error}</p><Button variant="outline" onClick={() => setRevision(value => value + 1)}>Try again</Button></div>
      ) : performers.length === 0 ? <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">No marks are currently available for this part.</p> : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <caption className="sr-only">Top performers for {selected.label}</caption>
            <thead className="border-b bg-muted/50 text-left text-xs uppercase text-muted-foreground"><tr>{['Rank', 'Student', 'School', 'Marks'].map(label => <th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead>
            <tbody className="divide-y">{performers.map(performer => (
              <tr key={performer.student_id} className={performer.student_id === studentId ? 'bg-primary/5' : undefined}>
                <td className="w-20 px-4 py-4"><span className={`inline-flex h-9 w-9 items-center justify-center rounded-full font-bold ${performer.rank <= 3 ? 'bg-amber-100 text-amber-800' : 'bg-muted text-muted-foreground'}`}>{performer.rank}</span></td>
                <td className="min-w-[200px] px-4 py-4"><div className="flex items-center gap-3"><StudentAvatar name={performer.full_name} url={performer.avatar_url} /><span className="font-medium">{performer.full_name}</span></div></td>
                <td className="min-w-[150px] px-4 py-4 text-muted-foreground">{performer.school || 'School not added'}</td>
                <td className="whitespace-nowrap px-4 py-4"><p className="font-semibold">{formatMark(performer.score)} / {selected.maximum}</p><p className="mt-1 text-xs text-muted-foreground">{formatMark(percentage(performer.score, selected.maximum))}%</p></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
