'use client';

import { useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Loader2, RefreshCw, TrendingUp } from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import { StudentProgress as ProgressData } from '@/lib/types';
import { formatMark, getReleasedResults, percentage } from '@/lib/progress';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import StudentAvatar from '@/components/StudentAvatar';
import TopPerformers from '@/components/TopPerformers';

type ProgressTab = 'overall' | 'part1' | 'part2' | 'top-performers';

export default function StudentProgress({ studentId }: { studentId?: string }) {
  const [data, setData] = useState<ProgressData | null>(null);
  const [tab, setTab] = useState<ProgressTab>('overall');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setData(null);
    apiRequest<ProgressData>(`/api/progress${studentId ? `?student_id=${encodeURIComponent(studentId)}` : ''}`, { signal: controller.signal })
      .then(setData)
      .catch(err => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to load progress.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [studentId, revision]);

  const results = useMemo(() => getReleasedResults(data?.points || []), [data]);
  const visible = useMemo(() => results.filter(result => tab === 'overall' || result.part === tab), [results, tab]);
  const chartData = useMemo(() => visible.map(result => ({
    ...result,
    student: percentage(result.score, result.maximum),
    highest: percentage(result.highest, result.maximum),
    average: percentage(result.average, result.maximum),
  })), [visible]);
  const completed = chartData.filter(point => point.student !== null);
  const mean = completed.length ? completed.reduce((sum, point) => sum + point.student!, 0) / completed.length : null;
  const latestResult = chartData[chartData.length - 1];
  const latest = latestResult?.student ?? null;
  const best = completed.length ? Math.max(...completed.map(point => point.student!)) : null;

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading progress" /></div>;
  if (error) return <div className="rounded-xl border bg-card p-6"><p role="alert" className="mb-4 text-sm text-destructive">{error}</p><Button variant="outline" onClick={() => setRevision(value => value + 1)}>Try again</Button></div>;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <StudentAvatar name={data.student.full_name} url={data.student.avatar_url} className="h-12 w-12" />
        <div className="min-w-0 flex-1"><h1 className="text-2xl font-bold tracking-tight">{studentId ? data.student.full_name : 'Your progress'}</h1><p className="mt-1 text-sm text-muted-foreground">{data.student.school || data.student.full_name}</p></div>
        <Button variant="outline" size="icon" aria-label="Refresh progress" onClick={() => setRevision(value => value + 1)}><RefreshCw className="h-4 w-4" /></Button>
      </div>
      {studentId && !data.student.is_student && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">The is_student label is off. Stored marks are retained; this student cannot access the Progress tab.</p>}
      <Tabs value={tab} onValueChange={value => setTab(value as ProgressTab)}>
        <TabsList className="grid h-auto w-full max-w-xl grid-cols-2 sm:grid-cols-4">
          <TabsTrigger value="overall">Overall</TabsTrigger><TabsTrigger value="part1">Part I</TabsTrigger><TabsTrigger value="part2">Part II</TabsTrigger><TabsTrigger value="top-performers">Top Performers</TabsTrigger>
        </TabsList>
        <TabsContent value="top-performers" className="mt-6"><TopPerformers results={results} studentId={data.student.id} /></TabsContent>
        {(['overall', 'part1', 'part2'] as const).map(view => (
          <TabsContent key={view} value={view} className="mt-6 space-y-6">
            {visible.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-card p-12 text-center">
                <TrendingUp className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
                <h2 className="font-semibold">No released marks yet</h2>
                <p className="mt-2 text-sm text-muted-foreground">Progress appears when marks are added for {view === 'part1' ? 'Part I' : view === 'part2' ? 'Part II' : 'a paper part'}. Unmarked parts are not released.</p>
              </div>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">Each paper part is a separate result. The latest result uses the newest created paper with marks for a released part.</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {([['Latest mark', latest], ['Average mark', mean], ['Best mark', best]] as const).map(([label, value]) => (
                    <div key={label} className="rounded-xl border bg-card p-5">
                      <p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-bold">{value === null ? 'Pending' : `${formatMark(value)}%`}</p>
                      {label === 'Latest mark' && <p className="mt-2 text-xs text-muted-foreground">{latestResult?.label}{latest === null && ' · Your mark has not been added yet.'}</p>}
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border bg-card p-4 sm:p-6">
                  <h2 className="font-semibold">Marks over time</h2>
                  <div className="h-80 w-full" role="img" aria-label="Line chart comparing each released paper part with the class maximum and average. Exact marks are listed in the table below.">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData} margin={{ top: 8, right: 12, left: -15, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="id" tickFormatter={id => { const point = chartData.find(point => point.id === id); return point ? `${point.paper_date} ${point.part === 'part1' ? 'I' : 'II'}` : ''; }} tick={{ fontSize: 11 }} minTickGap={24} />
                        <YAxis domain={[0, 100]} tickFormatter={value => `${value}%`} tick={{ fontSize: 11 }} />
                        <Tooltip contentStyle={{ borderRadius: 12, backgroundColor: '#fff', color: '#0f172a' }}
                          labelFormatter={id => { const point = chartData.find(point => point.id === id); return point ? `${point.label} · ${point.paper_date} · ${point.teacher_name}` : id; }}
                          formatter={(value: number, name: string) => [`${formatMark(value)}%`, name]} />
                        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 16 }} />
                        <Line type="linear" dataKey="highest" name="Class maximum" stroke="#059669" strokeWidth={2} strokeOpacity={1} opacity={1} dot={{ r: 3 }} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />
                        <Line type="linear" dataKey="average" name="Class average" stroke="#d97706" strokeWidth={2} strokeOpacity={1} opacity={1} dot={{ r: 3 }} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />
                        <Line type="linear" dataKey="student" name={studentId ? 'Student mark' : 'Your mark'} stroke="#2563eb" strokeWidth={3} strokeOpacity={1} dot={{ r: 4 }} activeDot={{ r: 6 }} connectNulls={false} isAnimationActive={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="overflow-x-auto rounded-xl border bg-card">
                  <table className="w-full text-sm">
                    <caption className="sr-only">Individual released paper parts and class comparisons.</caption>
                    <thead className="border-b bg-muted/50 text-left text-xs uppercase text-muted-foreground"><tr>{['Paper / Part', studentId ? 'Student mark' : 'Your mark', 'Class maximum', 'Class average'].map(label => <th key={label} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">{label}</th>)}</tr></thead>
                    <tbody className="divide-y">{visible.map(result => (
                      <tr key={result.id}>
                        <td className="min-w-[180px] px-4 py-4"><p className="font-medium">{result.label}</p><p className="mt-1 text-xs text-muted-foreground">{result.paper_date} · {result.teacher_name}</p></td>
                        <td className="whitespace-nowrap px-4 py-4 font-medium">{formatMark(result.score)}{result.score !== null && ` / ${result.maximum} (${formatMark(percentage(result.score, result.maximum))}%)`}</td>
                        <td className="whitespace-nowrap px-4 py-4">{formatMark(result.highest)}{result.highest !== null && ` / ${result.maximum}`}</td>
                        <td className="whitespace-nowrap px-4 py-4">{formatMark(result.average)}{result.average !== null && ` / ${result.maximum}`}<p className="mt-1 text-xs text-muted-foreground">{result.count} marked</p></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
