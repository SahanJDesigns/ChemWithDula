'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Loader2, TrendingUp } from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import { StudentProgress as ProgressData } from '@/lib/types';
import { formatMark, getProgressValues, getReleasedResults, percentage } from '@/lib/progress';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import TopPerformers from '@/components/TopPerformers';

type ProgressTab = 'overall' | 'part1' | 'part2' | 'top-performers';

export default function StudentProgress({
  studentId,
  groupId,
}: {
  studentId?: string;
  groupId?: string;
}) {
  const searchParams = useSearchParams();
  const [data, setData] = useState<ProgressData | null>(null);
  const [teacherTab, setTeacherTab] = useState<ProgressTab>('overall');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const requestedView = searchParams.get('view');
  const tab: ProgressTab = studentId
    ? teacherTab
    : requestedView === 'part1' || requestedView === 'part2' || requestedView === 'top-performers'
      ? requestedView
      : 'overall';

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setData(null);
    if (!groupId) {
      setError(studentId ? 'Choose a group to view progress.' : 'Choose a class to view progress.');
      setLoading(false);
      return () => controller.abort();
    }
    apiRequest<ProgressData>(
      `/api/workspaces/${groupId}/progress${studentId ? `?student_id=${encodeURIComponent(studentId)}` : ''}`,
      { signal: controller.signal }
    )
      .then(setData)
      .catch((err) => {
        if (!controller.signal.aborted)
          setError(err instanceof Error ? err.message : 'Unable to load progress.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [studentId, groupId, revision]);

  const results = useMemo(() => getReleasedResults(data?.points || []), [data]);
  const overallResults = useMemo(
    () =>
      [...(data?.points || [])]
        .sort(
          (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id)
        )
        .filter((point) => point.combined_count > 0)
        .map((point) => ({
          ...getProgressValues(point, 'combined'),
          id: point.id,
          paper_id: point.id,
          part: 'combined' as const,
          title: point.title,
          label: point.title,
          paper_date: point.paper_date.slice(0, 10),
          teacher_name: point.teacher_name,
        })),
    [data]
  );
  const visible = useMemo(
    () => (tab === 'overall' ? overallResults : results.filter((result) => result.part === tab)),
    [overallResults, results, tab]
  );
  const chartData = useMemo(
    () =>
      visible.map((result, index) => ({
        ...result,
        paper_number: tab === 'overall' ? index + 1 : undefined,
        student: percentage(result.score, result.maximum),
        highest: percentage(result.highest, result.maximum),
        average: percentage(result.average, result.maximum),
      })),
    [visible, tab]
  );
  if (loading)
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading progress" />
      </div>
    );
  if (error)
    return (
      <div className="rounded-xl border bg-card p-6">
        <p role="alert" className="mb-4 text-sm text-destructive">
          {error}
        </p>
        <Button variant="outline" onClick={() => setRevision((value) => value + 1)}>
          Try again
        </Button>
      </div>
    );
  if (!data) return null;

  return (
    <div className="space-y-6">
      {studentId && !data.student.has_groups && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          This student is not assigned to one of your groups. Stored marks are retained; assign a
          group to enable class progress.
        </p>
      )}
      <Tabs value={tab} onValueChange={(value) => setTeacherTab(value as ProgressTab)}>
        <TabsList
          className={
            studentId ? 'grid h-auto w-full max-w-xl grid-cols-2 sm:grid-cols-4' : 'hidden'
          }
        >
          <TabsTrigger value="overall">Overall</TabsTrigger>
          <TabsTrigger value="part1">Part I</TabsTrigger>
          <TabsTrigger value="part2">Part II</TabsTrigger>
          <TabsTrigger value="top-performers">Top Performers</TabsTrigger>
        </TabsList>
        <TabsContent value="top-performers" className="mt-6">
          <TopPerformers results={results} studentId={data.student.id} groupId={groupId || ''} />
        </TabsContent>
        {(['overall', 'part1', 'part2'] as const).map((view) => (
          <TabsContent key={view} value={view} className="mt-6 space-y-6">
            {visible.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-card p-12 text-center">
                <TrendingUp className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
                <h2 className="font-semibold">No released marks yet</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Progress appears when marks are added.
                </p>
              </div>
            ) : (
              <>
                <div className="rounded-xl border bg-card p-4 sm:p-6">
                  <h2 className="font-semibold">
                    {tab === 'overall' ? 'Total marks by paper' : 'Marks over time'}
                  </h2>
                  <div
                    className="h-80 w-full"
                    role="img"
                    aria-label={
                      tab === 'overall'
                        ? 'Line chart comparing each paper total with the class maximum and average. Exact marks are listed in the table below.'
                        : 'Line chart comparing each released paper part with the class maximum and average. Exact marks are listed in the table below.'
                    }
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={chartData}
                        margin={{ top: 8, right: 12, left: -15, bottom: 8 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="id"
                          tickFormatter={(id) => {
                            const point = chartData.find((point) => point.id === id);
                            return point
                              ? tab === 'overall'
                                ? `Paper ${point.paper_number}`
                                : `${point.paper_date} ${point.part === 'part1' ? 'I' : 'II'}`
                              : '';
                          }}
                          tick={{ fontSize: 11 }}
                          minTickGap={24}
                        />
                        <YAxis
                          domain={[0, 100]}
                          tickFormatter={(value) => `${value}%`}
                          tick={{ fontSize: 11 }}
                        />
                        <Tooltip
                          contentStyle={{
                            borderRadius: 12,
                            backgroundColor: '#fff',
                            color: '#0f172a',
                          }}
                          labelFormatter={(id) => {
                            const point = chartData.find((point) => point.id === id);
                            return point
                              ? tab === 'overall'
                                ? `Paper ${point.paper_number} · ${point.title}`
                                : `${point.label} · ${point.paper_date} · ${point.teacher_name}`
                              : id;
                          }}
                          formatter={(value: number, name: string) => [
                            `${formatMark(value)}%`,
                            name,
                          ]}
                        />
                        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 16 }} />
                        <Line
                          type="linear"
                          dataKey="highest"
                          name="Class maximum"
                          stroke="#059669"
                          strokeWidth={2}
                          strokeOpacity={1}
                          opacity={1}
                          dot={{ r: 3 }}
                          activeDot={{ r: 5 }}
                          connectNulls={false}
                          isAnimationActive={false}
                        />
                        <Line
                          type="linear"
                          dataKey="average"
                          name="Class average"
                          stroke="#d97706"
                          strokeWidth={2}
                          strokeOpacity={1}
                          opacity={1}
                          dot={{ r: 3 }}
                          activeDot={{ r: 5 }}
                          connectNulls={false}
                          isAnimationActive={false}
                        />
                        <Line
                          type="linear"
                          dataKey="student"
                          name={
                            tab === 'overall'
                              ? studentId
                                ? 'Student total'
                                : 'Your total'
                              : studentId
                                ? 'Student mark'
                                : 'Your mark'
                          }
                          stroke="#2563eb"
                          strokeWidth={3}
                          strokeOpacity={1}
                          dot={{ r: 4 }}
                          activeDot={{ r: 6 }}
                          connectNulls={false}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="space-y-3">
                  <h2 className="text-sm font-semibold">
                    {tab === 'overall' ? 'Paper totals' : 'Paper results'}
                  </h2>
                  <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card md:hidden">
                    {visible.map((result, index) => (
                      <article key={result.id} className="space-y-3 p-4">
                        <div>
                          <p className="text-sm font-medium leading-snug text-foreground">
                            {tab === 'overall'
                              ? `Paper ${index + 1} · ${result.title}`
                              : result.label}
                          </p>
                          {tab !== 'overall' && (
                            <p className="mt-1 text-xs text-muted-foreground">
                              {result.paper_date} · {result.teacher_name}
                            </p>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                          <div className="space-y-0.5">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                              {tab === 'overall'
                                ? 'Total mark'
                                : studentId
                                  ? 'Student mark'
                                  : 'Your mark'}
                            </p>
                            <p className="text-sm font-semibold text-foreground">
                              {formatMark(result.score)}
                              {result.score !== null &&
                                ` / ${result.maximum} (${formatMark(percentage(result.score, result.maximum))}%)`}
                            </p>
                          </div>
                          <div className="space-y-0.5">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                              Class maximum
                            </p>
                            <p className="text-sm text-foreground">
                              {formatMark(result.highest)}
                              {result.highest !== null && ` / ${result.maximum}`}
                            </p>
                          </div>
                          <div className="space-y-0.5">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                              Class average
                            </p>
                            <p className="text-sm text-foreground">
                              {formatMark(result.average)}
                              {result.average !== null && ` / ${result.maximum}`}
                            </p>
                            <p className="text-xs text-muted-foreground">{result.count} marked</p>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                  <div className="hidden overflow-hidden rounded-lg border border-border bg-card md:block">
                    <table className="w-full text-sm">
                      <caption className="sr-only">
                        Individual released paper parts and class comparisons.
                      </caption>
                      <thead>
                        <tr className="border-b border-border bg-muted/50">
                          <th
                            scope="col"
                            className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                          >
                            {tab === 'overall' ? 'Paper' : 'Paper / Part'}
                          </th>
                          <th
                            scope="col"
                            className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                          >
                            {tab === 'overall'
                              ? 'Total mark'
                              : studentId
                                ? 'Student mark'
                                : 'Your mark'}
                          </th>
                          <th
                            scope="col"
                            className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                          >
                            Class maximum
                          </th>
                          <th
                            scope="col"
                            className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                          >
                            Class average
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {visible.map((result, index) => (
                          <tr key={result.id} className="transition-colors hover:bg-muted/40">
                            <td className="px-4 py-3 text-sm font-medium text-foreground">
                              <div>{tab === 'overall' ? `Paper ${index + 1}` : result.label}</div>
                              {tab === 'overall' ? (
                                <p className="mt-0.5 text-xs font-normal text-muted-foreground">
                                  {result.title}
                                </p>
                              ) : (
                                <p className="mt-0.5 text-xs font-normal text-muted-foreground">
                                  {result.paper_date} · {result.teacher_name}
                                </p>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-foreground">
                              {formatMark(result.score)}
                              {result.score !== null && ` / ${result.maximum} `}
                              <span className="font-normal text-muted-foreground">
                                {result.score !== null &&
                                  `(${formatMark(percentage(result.score, result.maximum))}%)`}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-center text-sm text-foreground">
                              {formatMark(result.highest)}
                              {result.highest !== null && ` / ${result.maximum}`}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-center text-sm text-foreground">
                              {formatMark(result.average)}
                              {result.average !== null && ` / ${result.maximum}`}
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {result.count} marked
                              </p>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
