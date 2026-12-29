'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BookOpen, Loader2, Monitor, PenLine, Plus, Search } from 'lucide-react';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';
import { apiRequest } from '@/lib/api-client';
import { Paper, StudentGroup } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import PaperSetup from '@/components/PaperSetup';
import { hasOnlinePart, hasPhysicalPart, paperDeliveryLabel } from '@/lib/paper-parts';

export default function TeacherPapers() {
  const { ready } = useDashboardAccess('teacher'),
    router = useRouter(),
    params = useSearchParams();
  const [papers, setPapers] = useState<Paper[]>([]),
    [groups, setGroups] = useState<StudentGroup[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  const [group, setGroup] = useState(params.get('group') || ''),
    [mode, setMode] = useState(''),
    [search, setSearch] = useState(''),
    [creating, setCreating] = useState(params.get('create') === '1');
  useEffect(() => {
    if (params.get('create') === '1') setCreating(true);
  }, [params]);
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    Promise.all([
      apiRequest<{ papers: Paper[] }>('/api/papers', { signal: controller.signal }),
      apiRequest<{ groups: StudentGroup[] }>('/api/groups', { signal: controller.signal }),
    ])
      .then(([result, list]) => {
        setPapers(result.papers);
        setGroups(list.groups);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [ready, revision]);
  const visible = papers.filter(
    (paper) =>
      (!group || paper.groups.some((item) => item.id === group)) &&
      (!mode || (mode === 'online' ? hasOnlinePart(paper) : hasPhysicalPart(paper))) &&
      paper.title.toLowerCase().includes(search.toLowerCase())
  );
  function close() {
    setCreating(false);
    if (params.get('create')) router.replace('/teacher/papers');
  }
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.18em] text-primary">
            Teaching workspace
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">Papers & exams</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Create online exams, record physical marks, and organize every paper by group.
          </p>
        </div>
        <Button onClick={() => setCreating(true)} disabled={!ready}>
          <Plus className="mr-2 h-4 w-4" />
          Create paper
        </Button>
      </header>
      <section className="grid gap-3 sm:grid-cols-3">
        {[
          [BookOpen, 'All papers', papers.length],
          [Monitor, 'Papers with online parts', papers.filter(hasOnlinePart).length],
          [PenLine, 'Papers with physical parts', papers.filter(hasPhysicalPart).length],
        ].map(([Icon, label, count]) => {
          const Glyph = Icon as typeof BookOpen;
          return (
            <div
              key={String(label)}
              className="flex items-center gap-4 rounded-xl border bg-card p-5"
            >
              <Glyph className="h-6 w-6 text-primary" />
              <div>
                <p className="text-2xl font-semibold">{String(count)}</p>
                <p className="text-xs text-muted-foreground">{String(label)}</p>
              </div>
            </div>
          );
        })}
      </section>
      <div className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="catalogue-search">Find a paper</Label>
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              id="catalogue-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
              placeholder="Paper title"
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="catalogue-group">Group</Label>
          <select
            id="catalogue-group"
            value={group}
            onChange={(event) => setGroup(event.target.value)}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          >
            <option value="">All groups</option>
            {groups.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="catalogue-mode">Delivery</Label>
          <select
            id="catalogue-mode"
            value={mode}
            onChange={(event) => setMode(event.target.value)}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          >
            <option value="">Online & physical</option>
            <option value="online">Online</option>
            <option value="physical">Physical</option>
          </select>
        </div>
      </div>
      {error && (
        <div role="alert" className="rounded-xl border p-5 text-sm text-destructive">
          {error}
          <Button
            variant="outline"
            size="sm"
            className="ml-3"
            onClick={() => setRevision((v) => v + 1)}
          >
            Retry
          </Button>
        </div>
      )}
      {!ready || loading ? (
        <Loader2 className="mx-auto my-20 h-6 w-6 animate-spin" aria-label="Loading papers" />
      ) : visible.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {visible.map((paper) => (
            <Link
              key={paper.id}
              href={`/teacher/papers/${paper.id}`}
              className="rounded-xl border bg-card p-5 transition hover:border-primary/40 hover:shadow-sm"
            >
              <div className="flex justify-between gap-3">
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${hasOnlinePart(paper) ? 'bg-blue-50 text-blue-800' : 'bg-amber-50 text-amber-800'}`}
                >
                  {paperDeliveryLabel(paper)}
                </span>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${paper.is_published ? 'bg-emerald-50 text-emerald-800' : 'bg-muted text-muted-foreground'}`}
                >
                  {paper.is_published ? 'Published' : 'Draft'}
                </span>
              </div>
              <h2 className="mt-4 text-lg font-semibold">{paper.title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {paper.paper_date.slice(0, 10)} ·{' '}
                {[
                  paper.part1_max > 0 ? `Part I / ${paper.part1_max}` : null,
                  paper.part2_max > 0 ? `Part II / ${paper.part2_max}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {paper.groups.map((item) => (
                  <span
                    key={item.id}
                    className="rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground"
                  >
                    {item.name}
                  </span>
                ))}
              </div>
              <div className="mt-5 flex justify-between border-t pt-3 text-xs text-muted-foreground">
                <span>
                  {paper.part1_max > 0 && paper.delivery_mode === 'online'
                    ? `${paper.attempt_count || 0} attempts`
                    : `${paper.result_count || 0} recorded results`}
                </span>
                <span className="font-medium text-primary">Manage paper →</span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed bg-card p-12 text-center">
          <BookOpen className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <h2 className="font-semibold">No matching papers</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Create a paper or choose a different filter.
          </p>
        </div>
      )}
      {creating && (
        <PaperSetup
          initialGroup={group}
          onClose={close}
          onSaved={(paper) => router.push(`/teacher/papers/${paper.id}`)}
        />
      )}
    </div>
  );
}
