'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import StudentProgress from '@/components/StudentProgress';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';
import { apiRequest } from '@/lib/api-client';
import { StudentProfile } from '@/lib/types';
export default function Page({ params }: { params: { id: string } }) {
  const { ready } = useDashboardAccess('teacher');
  const [student, setStudent] = useState<StudentProfile | null>(null),
    [group, setGroup] = useState(''),
    [error, setError] = useState('');
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    apiRequest<{ student: StudentProfile }>(`/api/students/${params.id}`, {
      signal: controller.signal,
    })
      .then((result) => {
        setStudent(result.student);
        setGroup(result.student.groups?.[0]?.id || '');
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, [ready, params.id]);
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      <Button variant="ghost" size="sm" asChild>
        <Link href="/teacher/students">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Students
        </Link>
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : !student ? (
        <Loader2 className="mx-auto my-20 h-6 w-6 animate-spin" aria-label="Loading student" />
      ) : (
        <>
          <header>
            <h1 className="text-2xl font-bold">{student.full_name}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {student.school} ? {student.email}
            </p>
          </header>
          {student.groups?.length ? (
            <>
              <div className="max-w-md space-y-2">
                <Label htmlFor="student-progress-group">Group</Label>
                <select
                  id="student-progress-group"
                  value={group}
                  onChange={(event) => setGroup(event.target.value)}
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                >
                  {student.groups.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
              <StudentProgress key={group} studentId={params.id} groupId={group} />
              <Button asChild variant="outline">
                <Link href={`/teacher/papers?group=${group}`}>Open this group?s papers</Link>
              </Button>
            </>
          ) : (
            <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
              Assign this student to one of your groups to view their progress.{' '}
              <Link href="/teacher/students" className="font-medium text-primary underline">
                Manage assignments
              </Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
