'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import { formatMark, percentage, ReleasedResult } from '@/lib/progress';
import { TopPerformer } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import StudentAvatar from '@/components/StudentAvatar';

type PerformerPart = 'overall' | 'part1' | 'part2';

export default function TopPerformers({
  results,
  studentId,
  groupId,
}: {
  results: ReleasedResult[];
  studentId: string;
  groupId: string;
}) {
  const paperSelectId = useId();
  const partSelectId = useId();
  const papers = useMemo(
    () => Array.from(new Map(results.map((result) => [result.paper_id, result])).values()),
    [results]
  );
  const [selection, setSelection] = useState<{ paperId: string; part: PerformerPart } | null>(null);
  const latestReleased = results[results.length - 1];
  const paperId = selection?.paperId ?? latestReleased?.paper_id;
  const part = selection?.part ?? latestReleased?.part ?? 'overall';
  const selectedPaper =
    papers.find((paper) => paper.paper_id === paperId) || papers[papers.length - 1];
  const selectedPaperParts = selectedPaper
    ? results.filter((result) => result.paper_id === selectedPaper.paper_id)
    : [];
  const selectedMaximum =
    part === 'overall'
      ? (selectedPaper?.combined_maximum ?? 0)
      : (selectedPaperParts.find((result) => result.part === part)?.maximum ?? 0);
  const [performers, setPerformers] = useState<TopPerformer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const selectedPaperId = selectedPaper?.paper_id;

  useEffect(() => {
    if (!selectedPaperId) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setPerformers([]);
    apiRequest<{ performers: TopPerformer[] }>(
      `/api/workspaces/${groupId}/top-performers?paper_id=${selectedPaperId}&part=${part}`,
      { signal: controller.signal }
    )
      .then((data) => setPerformers(data.performers))
      .catch((err) => {
        if (!controller.signal.aborted)
          setError(err instanceof Error ? err.message : 'Unable to load top performers.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [selectedPaperId, part, groupId, revision]);

  if (!selectedPaper)
    return (
      <p className="rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">
        Top performers will appear when marks are added for a paper.
      </p>
    );

  return (
    <div className="space-y-5">
      <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={paperSelectId}>Paper</Label>
          <Select
            value={selectedPaper.paper_id}
            onValueChange={(value) => {
              const paperResults = results.filter((result) => result.paper_id === value);
              const latestPartForPaper = paperResults[paperResults.length - 1]?.part;
              setSelection({ paperId: value, part: latestPartForPaper ?? 'overall' });
            }}
          >
            <SelectTrigger id={paperSelectId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[...papers].reverse().map((paper) => (
                <SelectItem key={paper.paper_id} value={paper.paper_id}>
                  {paper.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor={partSelectId}>Part</Label>
          <Select
            value={part}
            onValueChange={(value) =>
              setSelection({ paperId: selectedPaper.paper_id, part: value as PerformerPart })
            }
          >
            <SelectTrigger id={partSelectId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="overall">Overall</SelectItem>
              <SelectItem
                value="part1"
                disabled={!selectedPaperParts.some((result) => result.part === 'part1')}
              >
                Part I
              </SelectItem>
              <SelectItem
                value="part2"
                disabled={!selectedPaperParts.some((result) => result.part === 'part2')}
              >
                Part II
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {loading ? (
        <Loader2
          className="mx-auto my-16 h-6 w-6 animate-spin"
          aria-label="Loading top performers"
        />
      ) : error ? (
        <div role="alert" className="rounded-xl border bg-card p-5">
          <p className="mb-3 text-sm text-destructive">{error}</p>
          <Button variant="outline" onClick={() => setRevision((value) => value + 1)}>
            Try again
          </Button>
        </div>
      ) : performers.length === 0 ? (
        <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
          No marks are currently available for this paper and part.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <caption className="sr-only">
              Top performers for {selectedPaper.title},{' '}
              {part === 'overall' ? 'Overall' : part === 'part1' ? 'Part I' : 'Part II'}
            </caption>
            <thead className="border-b bg-muted/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                {['Rank', 'Student', 'School', 'Marks'].map((label) => (
                  <th key={label} scope="col" className="px-4 py-3 font-semibold">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {performers.map((performer) => (
                <tr
                  key={performer.student_id}
                  className={performer.student_id === studentId ? 'bg-primary/5' : undefined}
                >
                  <td className="w-20 px-4 py-4">
                    <span
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-full font-bold ${performer.rank <= 3 ? 'bg-amber-100 text-amber-800' : 'bg-muted text-muted-foreground'}`}
                    >
                      {performer.rank}
                    </span>
                  </td>
                  <td className="min-w-[200px] px-4 py-4">
                    <div className="flex items-center gap-3">
                      <StudentAvatar name={performer.full_name} url={performer.avatar_url} />
                      <span className="font-medium">{performer.full_name}</span>
                    </div>
                  </td>
                  <td className="min-w-[150px] px-4 py-4 text-muted-foreground">
                    {performer.school || 'School not added'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-4">
                    <p className="font-semibold">
                      {formatMark(performer.score)} / {selectedMaximum}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatMark(percentage(performer.score, selectedMaximum))}%
                    </p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
