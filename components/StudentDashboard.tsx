'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileText,
  Loader2,
  Monitor,
  PenLine,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import DashboardLayout from '@/components/DashboardLayout';
import { Button } from '@/components/ui/button';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';
import { apiRequest } from '@/lib/api-client';
import { formatMark } from '@/lib/progress';
import type { DashboardExam, StudentDashboardData } from '@/lib/student-dashboard';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Colombo',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Colombo',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
const statusLabels: Record<DashboardExam['status'], string> = {
  in_progress: 'In progress',
  timed_out: 'Time ended',
  available: 'Open now',
  scheduled: 'Upcoming',
  physical: 'Physical exam',
};
const actionLabels: Record<DashboardExam['status'], string> = {
  in_progress: 'Continue exam',
  timed_out: 'View attempt',
  available: 'Open exam',
  scheduled: 'View details',
  physical: 'Class exams',
};
const actionLabel = (exam: DashboardExam) =>
  exam.part === 2 && exam.status === 'available' ? 'Upload PDF' : actionLabels[exam.status];

function examTime(exam: DashboardExam) {
  if (exam.status === 'physical') return dateFormat.format(new Date(exam.event_at!));
  if (exam.status === 'timed_out') return 'View your attempt to submit saved answers';
  if (!exam.event_at) return 'No closing time set';
  const prefix =
    exam.status === 'scheduled' ? 'Opens' : exam.status === 'in_progress' ? 'Time ends' : 'Closes';
  return `${prefix} ${timeFormat.format(new Date(exam.event_at))}`;
}

function DashboardLoading() {
  return (
    <div role="status" aria-label="Loading student dashboard" className="space-y-6 animate-pulse">
      <div className="h-48 rounded-2xl bg-muted" />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="h-36 rounded-2xl border bg-card" />
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="h-80 rounded-2xl border bg-card xl:col-span-2" />
        <div className="h-80 rounded-2xl border bg-card" />
      </div>
      <span className="sr-only">Loading your exams, classes, and results.</span>
    </div>
  );
}

export default function StudentDashboard() {
  const { ready, profile } = useDashboardAccess('student');
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    let pending = false;
    setLoading(true);
    async function refresh() {
      if (pending) return;
      pending = true;
      try {
        const result = await apiRequest<StudentDashboardData>('/api/student/dashboard', {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setData(result);
          setError('');
        }
      } catch (err) {
        if (!controller.signal.aborted)
          setError(err instanceof Error ? err.message : 'Unable to load your dashboard.');
      } finally {
        pending = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 60000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [ready, revision]);

  const nextExam = data?.exams[0];
  const chartData =
    data?.progress.map((result, index) => ({ ...result, paper_number: index + 1 })) || [];
  const stats = data
    ? [
        {
          label: 'My classes',
          value: data.stats.class_count,
          detail: 'Your learning spaces',
          icon: BookOpen,
          color: 'bg-indigo-50 text-indigo-700',
        },
        {
          label: 'Upcoming exams',
          value: data.stats.upcoming_count,
          detail: 'Scheduled online & physical',
          icon: CalendarDays,
          color: 'bg-amber-50 text-amber-700',
        },
        {
          label: 'Papers completed',
          value: data.stats.completed_count,
          detail: 'All included parts submitted or marked',
          icon: CheckCircle2,
          color: 'bg-emerald-50 text-emerald-700',
        },
        {
          label: 'Average score',
          value:
            data.stats.average_percentage === null
              ? '--'
              : `${formatMark(data.stats.average_percentage)}%`,
          detail: data.stats.result_count
            ? `Across ${data.stats.result_count} marked ${data.stats.result_count === 1 ? 'paper' : 'papers'}`
            : 'Your first result starts here',
          icon: TrendingUp,
          color: 'bg-sky-50 text-sky-700',
        },
      ]
    : [];

  return (
    <DashboardLayout role="student">
      <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.18em] text-primary">
              Student dashboard
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">Your learning at a glance</h1>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={!ready || loading}
            onClick={() => setRevision((value) => value + 1)}
          >
            <RefreshCw
              aria-hidden="true"
              className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`}
            />
            Refresh
          </Button>
        </div>
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-card p-4 text-sm text-destructive"
          >
            <p>{error}</p>
            <Button variant="outline" size="sm" onClick={() => setRevision((value) => value + 1)}>
              Try again
            </Button>
          </div>
        )}
        {(!ready || loading) && !data ? (
          <DashboardLoading />
        ) : (
          data && (
            <>
              <header className="relative overflow-hidden rounded-2xl bg-primary p-6 text-primary-foreground sm:p-8">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-16 -top-24 h-80 w-80 rounded-full border-[40px] border-white/5"
                />
                <div className="relative grid items-center gap-7 lg:grid-cols-[1.4fr_1fr]">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-[.16em] text-primary-foreground/70">
                      {new Intl.DateTimeFormat('en-GB', {
                        timeZone: 'Asia/Colombo',
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                      }).format(new Date(data.generated_at))}
                    </p>
                    <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                      Welcome back
                      {profile?.full_name ? `, ${profile.full_name.trim().split(/\s+/)[0]}` : ''}.
                    </h2>
                    <p className="mt-3 max-w-lg text-sm leading-6 text-primary-foreground/80">
                      Keep up with your classes, get ready for your next exam, and see how your work
                      is paying off.
                    </p>
                    <Button asChild variant="secondary" className="mt-5">
                      <Link href="/student/classes">
                        Explore my classes
                        <ArrowRight aria-hidden="true" className="ml-2 h-4 w-4" />
                      </Link>
                    </Button>
                  </div>
                  <div className="min-w-0 rounded-xl border border-white/15 bg-white/10 p-5">
                    <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-primary-foreground/75">
                      <CalendarDays aria-hidden="true" className="h-4 w-4" />
                      {nextExam ? 'Next on your list' : 'Your next step'}
                    </p>
                    <h3 className="mt-3 break-words text-lg font-semibold">
                      {nextExam?.title ||
                        (data.classes.length
                          ? 'Stay connected to your classes'
                          : 'Your chemistry journey starts here')}
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-primary-foreground/80">
                      {nextExam
                        ? examTime(nextExam)
                        : data.classes.length
                          ? 'Open a class to explore its papers, results, and progress.'
                          : 'Your classes will appear once your teacher adds you.'}
                    </p>
                    <Link
                      href={nextExam?.href || '/student/classes'}
                      className="mt-4 inline-flex items-center gap-2 text-sm font-semibold underline-offset-4 hover:underline"
                    >
                      {nextExam ? actionLabel(nextExam) : 'Go to my classes'}
                      <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              </header>

              <section
                aria-label="Your statistics"
                className="grid grid-cols-2 gap-3 xl:grid-cols-4 sm:gap-4"
              >
                {stats.map((stat) => (
                  <article
                    key={stat.label}
                    className="min-w-0 rounded-2xl border bg-card p-4 sm:p-5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-medium text-muted-foreground sm:text-sm">
                        {stat.label}
                      </p>
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${stat.color}`}
                      >
                        <stat.icon aria-hidden="true" className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-4 text-3xl font-semibold tracking-tight">{stat.value}</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">{stat.detail}</p>
                  </article>
                ))}
              </section>

              <div className="grid items-start gap-6 xl:grid-cols-3">
                <section
                  aria-labelledby="upcoming-exams"
                  className="min-w-0 rounded-2xl border bg-card p-5 sm:p-6 xl:col-span-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 id="upcoming-exams" className="text-lg font-semibold">
                        Exams & deadlines
                      </h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Upcoming exams and papers you can work on now.
                      </p>
                    </div>
                    <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium">
                      {data.exams.length} on your list
                    </span>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-emerald-50 px-3 py-1.5 font-medium text-emerald-800">
                      {data.stats.available_count} open now
                    </span>
                    <span className="rounded-full bg-blue-50 px-3 py-1.5 font-medium text-blue-800">
                      {data.stats.in_progress_count} in progress
                    </span>
                  </div>
                  {data.exams.length ? (
                    <div className="mt-5 space-y-3">
                      {(showAll ? data.exams : data.exams.slice(0, 5)).map((exam) => (
                        <article key={exam.id} className="rounded-xl border p-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ${exam.delivery_mode === 'online' ? 'bg-blue-50 text-blue-800' : 'bg-amber-50 text-amber-800'}`}
                            >
                              {exam.delivery_mode === 'online' ? (
                                <Monitor aria-hidden="true" className="h-3.5 w-3.5" />
                              ) : (
                                <PenLine aria-hidden="true" className="h-3.5 w-3.5" />
                              )}
                              {exam.delivery_mode === 'online' ? 'Online' : 'Physical'}
                            </span>
                            <span
                              className={`text-xs font-medium ${exam.status === 'available' ? 'text-emerald-700' : exam.status === 'in_progress' ? 'text-blue-700' : 'text-muted-foreground'}`}
                            >
                              {statusLabels[exam.status]}
                            </span>
                          </div>
                          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                            <div className="min-w-0 flex-1 basis-48">
                              <h3 className="break-words font-semibold">{exam.title}</h3>
                              <p
                                className="mt-1 break-words text-xs text-muted-foreground"
                                title={exam.classes.map((item) => item.name).join(', ')}
                              >
                                {exam.classes[0].name}
                                {exam.classes.length > 1 ? ` +${exam.classes.length - 1} more` : ''}
                              </p>
                              <p className="mt-3 flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
                                <Clock3
                                  aria-hidden="true"
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                />
                                {examTime(exam)}
                                {exam.delivery_mode === 'online' && exam.part !== 2
                                  ? ` / ${exam.duration_minutes} min`
                                  : ''}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant={
                                exam.status === 'available' || exam.status === 'in_progress'
                                  ? 'default'
                                  : 'outline'
                              }
                              asChild
                            >
                              <Link href={exam.href}>
                                {actionLabel(exam)}
                                <ArrowRight aria-hidden="true" className="ml-2 h-3.5 w-3.5" />
                              </Link>
                            </Button>
                          </div>
                        </article>
                      ))}
                      {data.exams.length > 5 && (
                        <Button
                          variant="ghost"
                          className="w-full"
                          onClick={() => setShowAll((value) => !value)}
                        >
                          {showAll ? 'Show fewer exams' : `Show all ${data.exams.length} exams`}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="my-6 rounded-xl border border-dashed bg-muted/20 px-4 py-9 text-center">
                      <CalendarDays
                        aria-hidden="true"
                        className="mx-auto h-9 w-9 text-muted-foreground/60"
                      />
                      <h3 className="mt-3 font-medium">No upcoming exams right now</h3>
                      <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
                        New online and physical exams will appear here when your teacher publishes
                        them for your classes.
                      </p>
                    </div>
                  )}
                  <p className="mt-4 text-xs text-muted-foreground">
                    Times shown in Sri Lanka time. Physical exams are taken in class.
                  </p>
                </section>

                <aside className="min-w-0 space-y-6">
                  <section
                    aria-labelledby="dashboard-classes"
                    className="rounded-2xl border bg-card p-5 sm:p-6"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <h2 id="dashboard-classes" className="text-lg font-semibold">
                        My classes
                      </h2>
                      <Link
                        href="/student/classes"
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        View all
                      </Link>
                    </div>
                    {data.classes.length ? (
                      <div className="mt-4 space-y-2">
                        {data.classes.slice(0, 3).map((item) => (
                          <Link
                            key={item.id}
                            href={`/student/groups/${item.id}?view=overall`}
                            className="flex items-start gap-3 rounded-xl p-3 transition hover:bg-muted"
                          >
                            <span className="mt-0.5 rounded-lg bg-primary/10 p-2 text-primary">
                              <BookOpen aria-hidden="true" className="h-4 w-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <h3 className="break-words text-sm font-semibold">{item.name}</h3>
                              <p className="mt-1 text-xs text-muted-foreground">
                                {item.paper_count || 0} papers
                              </p>
                            </div>
                            <ArrowUpRight
                              aria-hidden="true"
                              className="mt-2 h-4 w-4 shrink-0 text-muted-foreground"
                            />
                          </Link>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-4 text-sm leading-6 text-muted-foreground">
                        Ask your teacher to add you to a class. Your papers and progress will appear
                        here.
                      </p>
                    )}
                  </section>
                  <section
                    aria-labelledby="results-snapshot"
                    className="rounded-2xl border bg-card p-5 sm:p-6"
                  >
                    <h2 id="results-snapshot" className="text-lg font-semibold">
                      Results snapshot
                    </h2>
                    <dl className="mt-5 space-y-4 text-sm">
                      <div className="flex items-center justify-between gap-3">
                        <dt className="flex items-center gap-2 text-muted-foreground">
                          <Award aria-hidden="true" className="h-4 w-4" />
                          Best score
                        </dt>
                        <dd className="font-semibold">
                          {data.stats.best_percentage === null
                            ? '--'
                            : `${formatMark(data.stats.best_percentage)}%`}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="flex items-center gap-2 text-muted-foreground">
                          <FileText aria-hidden="true" className="h-4 w-4" />
                          Papers with marks
                        </dt>
                        <dd className="font-semibold">{data.stats.result_count}</dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="flex items-center gap-2 text-muted-foreground">
                          <Clock3 aria-hidden="true" className="h-4 w-4" />
                          Awaiting marks
                        </dt>
                        <dd className="font-semibold">{data.stats.awaiting_marks}</dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-muted-foreground">Part II PDFs submitted</dt>
                        <dd className="font-semibold">{data.stats.part2_submitted_count || 0}</dd>
                      </div>
                    </dl>
                    <p className="mt-5 border-t pt-4 text-xs leading-5 text-muted-foreground">
                      Scores use marked parts only. Parts still awaiting marks are left pending.
                    </p>
                  </section>
                </aside>
              </div>

              <div className="grid items-start gap-6 xl:grid-cols-3">
                <section
                  aria-labelledby="score-trend"
                  className="min-w-0 rounded-2xl border bg-card p-5 sm:p-6 xl:col-span-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 id="score-trend" className="text-lg font-semibold">
                        Your score trend
                      </h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Your last {chartData.length || 'few'} marked papers across all classes.
                      </p>
                    </div>
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="h-2 w-2 rounded-full bg-primary" />
                      Your score
                    </span>
                  </div>
                  {chartData.length ? (
                    <>
                      <div
                        className="mt-6 h-64 w-full"
                        role="img"
                        aria-label="Paper scores as percentages of marked parts. Exact scores follow in an accessible list."
                      >
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart
                            data={chartData}
                            margin={{ top: 12, right: 12, bottom: 4, left: -22 }}
                          >
                            <defs>
                              <linearGradient id="student-score-fill" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#2949a1" stopOpacity={0.2} />
                                <stop offset="100%" stopColor="#2949a1" stopOpacity={0.01} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid
                              strokeDasharray="3 3"
                              vertical={false}
                              stroke="#e2e8f0"
                            />
                            <XAxis
                              dataKey="paper_number"
                              tickFormatter={(value) => `P${value}`}
                              tick={{ fontSize: 11 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              domain={[0, 100]}
                              tickFormatter={(value) => `${value}%`}
                              tick={{ fontSize: 11 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip
                              contentStyle={{
                                borderRadius: 12,
                                backgroundColor: '#fff',
                                color: '#0f172a',
                                maxWidth: 260,
                              }}
                              labelFormatter={(value) =>
                                chartData.find((result) => result.paper_number === Number(value))
                                  ?.title || ''
                              }
                              formatter={(value: number) => [
                                `${formatMark(value)}%`,
                                'Marked parts',
                              ]}
                            />
                            <Area
                              type="linear"
                              dataKey="percentage"
                              stroke="#2949a1"
                              strokeWidth={2.5}
                              fill="url(#student-score-fill)"
                              dot={{ r: 4, fill: '#2949a1', strokeWidth: 2, stroke: '#fff' }}
                              activeDot={{ r: 6 }}
                              isAnimationActive={false}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                      <ul className="sr-only">
                        {chartData.map((result) => (
                          <li key={result.id}>
                            {result.title}: {formatMark(result.score)} out of{' '}
                            {formatMark(result.maximum)}, {result.percentage} percent,{' '}
                            {result.part_label}.
                          </li>
                        ))}
                      </ul>
                      <p className="mt-3 text-xs leading-5 text-muted-foreground">
                        Ordered by paper date. Each paper appears once, even when shared by several
                        classes.
                      </p>
                    </>
                  ) : (
                    <div className="flex min-h-[264px] flex-col items-center justify-center text-center">
                      <TrendingUp aria-hidden="true" className="h-9 w-9 text-muted-foreground/60" />
                      <h3 className="mt-3 font-medium">
                        Your progress starts with your first result
                      </h3>
                      <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
                        Online scores and teacher-entered physical marks will build your trend here.
                      </p>
                    </div>
                  )}
                </section>
                <section
                  aria-labelledby="recent-results"
                  className="min-w-0 rounded-2xl border bg-card p-5 sm:p-6"
                >
                  <h2 id="recent-results" className="text-lg font-semibold">
                    Recent results
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">Your latest marked papers.</p>
                  {data.recent_results.length ? (
                    <div className="mt-4 divide-y">
                      {data.recent_results.map((result) => (
                        <Link
                          key={result.id}
                          href={result.href}
                          className="block py-4 first:pt-1 hover:text-primary"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <h3 className="min-w-0 break-words text-sm font-semibold">
                              {result.title}
                            </h3>
                            <span className="shrink-0 text-sm font-semibold">
                              {formatMark(result.percentage)}%
                            </span>
                          </div>
                          <p className="mt-1 break-words text-xs text-muted-foreground">
                            {result.classes[0].name}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-medium">
                              {formatMark(result.score)} / {formatMark(result.maximum)}
                              <span className="ml-1 font-normal text-muted-foreground">
                                {result.part_label}
                              </span>
                            </span>
                            <span className="text-muted-foreground">
                              {dateFormat.format(new Date(result.paper_date))}
                            </span>
                          </div>
                          <div
                            aria-hidden="true"
                            className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
                          >
                            <div
                              className="h-full rounded-full bg-primary/75"
                              style={{ width: `${Math.max(0, Math.min(100, result.percentage))}%` }}
                            />
                          </div>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <div className="py-9 text-center">
                      <FileText
                        aria-hidden="true"
                        className="mx-auto h-8 w-8 text-muted-foreground/60"
                      />
                      <p className="mt-3 text-sm text-muted-foreground">
                        Your results will appear as soon as marks are available.
                      </p>
                    </div>
                  )}
                </section>
              </div>
            </>
          )
        )}
      </div>
    </DashboardLayout>
  );
}
