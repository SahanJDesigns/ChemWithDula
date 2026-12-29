'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowUpRight, BookOpen, Loader2, Users } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';
import { apiRequest } from '@/lib/api-client';
import { StudentGroup } from '@/lib/types';
import { Button } from '@/components/ui/button';

export default function StudentClassesHome() {
  const { ready } = useDashboardAccess('student');
  const [groups, setGroups] = useState<StudentGroup[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    apiRequest<{ groups: StudentGroup[] }>('/api/groups', { signal: controller.signal })
      .then((result) => setGroups(result.groups))
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [ready, revision]);
  return (
    <DashboardLayout role="student">
      <div className="mx-auto w-full max-w-6xl space-y-8 p-4 sm:p-6 lg:p-8">
        <header className="rounded-2xl border bg-card p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[.2em] text-primary">
            Your chemistry workspace
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight">My classes</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
            Choose a class to explore your progress, compare results, or take an online exam. Online
            and physical papers live together in each class.
          </p>
        </header>
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-destructive/30 bg-card p-5 text-sm text-destructive"
          >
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
          <Loader2 className="mx-auto my-16 h-6 w-6 animate-spin" aria-label="Loading classes" />
        ) : groups.length ? (
          <section aria-label="My classes" className="grid gap-5 md:grid-cols-2">
            {groups.map((group, index) => (
              <Link
                key={group.id}
                href={`/student/groups/${group.id}?view=overall`}
                className="group rounded-2xl border bg-card p-6 transition hover:border-primary/40 hover:shadow-sm"
              >
                <div className="flex items-start justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <BookOpen className="h-5 w-5" />
                  </span>
                  <ArrowUpRight className="h-5 w-5 text-muted-foreground transition group-hover:text-primary" />
                </div>
                <p className="mt-5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Class {String(index + 1).padStart(2, '0')}
                </p>
                <h2 className="mt-1 text-xl font-semibold">{group.name}</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {group.teacher_name || 'Chemistry'}
                </p>
                <div className="mt-6 flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-muted px-3 py-1.5">
                    {group.online_count || 0} with online parts
                  </span>
                  <span className="rounded-full bg-muted px-3 py-1.5">
                    {group.physical_count || 0} with physical parts
                  </span>
                </div>
                <p className="mt-5 border-t pt-4 text-xs text-muted-foreground">
                  Overall · Part I · Part II · Top Performers · Exams
                </p>
              </Link>
            ))}
          </section>
        ) : (
          <div className="rounded-2xl border border-dashed bg-card p-12 text-center">
            <Users className="mx-auto mb-4 h-10 w-10 text-muted-foreground" />
            <h2 className="font-semibold">Your classes will appear here</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Ask your teacher to add you to a class.
            </p>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
