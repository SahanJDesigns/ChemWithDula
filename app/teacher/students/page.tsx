'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { GraduationCap, Loader2, Mail, Phone, Search, Users } from 'lucide-react';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';
import { apiRequest } from '@/lib/api-client';
import { StudentProfile, StudentGroup } from '@/lib/types';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import StudentAvatar from '@/components/StudentAvatar';

export default function TeacherStudentsPage() {
  const { ready } = useDashboardAccess('teacher');
  const params = useSearchParams();
  const [groups, setGroups] = useState<StudentGroup[]>([]);
  const [groupFilter, setGroupFilter] = useState(params.get('group_id') || '');
  const [search, setSearch] = useState('');
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedStudent, setSelectedStudent] = useState<StudentProfile | null>(null);
  const groupTrigger = useRef<HTMLButtonElement | null>(null);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [savingGroups, setSavingGroups] = useState(false);
  const [groupError, setGroupError] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timer = setTimeout(() => {
      Promise.all([
        apiRequest<{ students: StudentProfile[] }>(
          `/api/students?q=${encodeURIComponent(search)}${groupFilter ? `&group_id=${groupFilter}` : ''}`,
          { signal: controller.signal }
        ),
        apiRequest<{ groups: StudentGroup[] }>('/api/groups', { signal: controller.signal }),
      ])
        .then(([result, available]) => {
          setStudents(result.students);
          setGroups(available.groups);
        })
        .catch((err) => {
          if (!controller.signal.aborted)
            setError(err instanceof Error ? err.message : 'Unable to load students.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [ready, search, groupFilter, revision]);

  function openGroups(student: StudentProfile, trigger: HTMLButtonElement) {
    groupTrigger.current = trigger;
    setSelectedStudent(student);
    setSelectedGroupIds((student.groups || []).map((group) => group.id));
    setGroupError('');
    setNotice('');
  }

  async function saveGroups(event: FormEvent) {
    event.preventDefault();
    if (!selectedStudent || savingGroups) return;
    setSavingGroups(true);
    setGroupError('');
    try {
      const result = await apiRequest<{ student: StudentProfile }>(
        `/api/students/${selectedStudent.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ group_ids: selectedGroupIds }),
        }
      );
      setStudents((previous) =>
        previous
          .map((item) => (item.id === selectedStudent.id ? result.student : item))
          .filter((item) => !groupFilter || item.groups?.some((group) => group.id === groupFilter))
      );
      setNotice(`Groups updated for ${selectedStudent.full_name}.`);
      setSelectedStudent(null);
    } catch (err) {
      setGroupError(err instanceof Error ? err.message : 'Unable to update student groups.');
    } finally {
      setSavingGroups(false);
    }
  }

  const groupsChanged =
    !!selectedStudent &&
    (selectedGroupIds.length !== (selectedStudent.groups || []).length ||
      selectedGroupIds.some((id) => !selectedStudent.groups?.some((group) => group.id === id)));

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-6 lg:p-8">
      <h1 className="text-2xl font-bold tracking-tight">Students</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">
        Search students, assign them to your groups, and review their progress.
      </p>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="space-y-2">
          <Label htmlFor="group-filter">Filter by group</Label>
          <select
            id="group-filter"
            value={groupFilter}
            onChange={(event) => setGroupFilter(event.target.value)}
            className="flex h-10 rounded-md border bg-background px-3 py-2 text-sm"
          >
            <option value="">All students</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
        </div>
        <Button asChild variant="outline">
          <Link href="/teacher/groups">Manage groups</Link>
        </Button>
      </div>
      <div className="mb-5 max-w-lg space-y-2">
        <Label htmlFor="student-search">Find a student</Label>
        <div className="relative">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            id="student-search"
            className="pl-9"
            placeholder="Name, school, email, or phone"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            maxLength={200}
          />
        </div>
      </div>
      {notice && (
        <p role="status" className="mb-4 rounded-lg border bg-card p-3 text-sm">
          {notice}
        </p>
      )}
      {error && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-destructive/10 p-4 text-sm text-destructive"
        >
          {error}
          <Button variant="outline" size="sm" onClick={() => setRevision((value) => value + 1)}>
            Retry
          </Button>
        </div>
      )}
      {!ready || loading ? (
        <Loader2 className="mx-auto my-20 h-6 w-6 animate-spin" aria-label="Loading students" />
      ) : students.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-12 text-center">
          <Users className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <p className="font-medium">
            {search
              ? 'No students match your search.'
              : groupFilter
                ? 'No students in this group yet.'
                : 'No student accounts yet.'}
          </p>
        </div>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            {students.length} {students.length === 1 ? 'student' : 'students'}
            {groupFilter ? ' in this group' : ''}
          </p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {students.map((student) => (
              <article
                key={student.id}
                aria-labelledby={`student-${student.id}`}
                className="flex min-w-0 flex-col rounded-xl border bg-card p-5 shadow-sm"
              >
                <div className="flex items-start gap-3">
                  <StudentAvatar
                    name={student.full_name}
                    url={student.avatar_url}
                    className="h-12 w-12 shrink-0"
                  />
                  <div className="min-w-0">
                    <h2
                      id={`student-${student.id}`}
                      className="break-words font-semibold leading-snug"
                    >
                      {student.full_name}
                    </h2>
                    <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
                      <GraduationCap aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                      <span className="break-words">{student.school || 'School not added'}</span>
                    </p>
                  </div>
                </div>
                <div className="my-5 space-y-2 text-sm text-muted-foreground">
                  <p className="flex items-start gap-2">
                    <Mail aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="min-w-0 break-all">{student.email}</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <Phone aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{student.phone || 'No phone number'}</span>
                  </p>
                </div>
                <div className="mb-5 border-t pt-4">
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Groups ({student.groups?.length || 0})
                  </p>
                  {student.groups?.length ? (
                    <ul className="flex flex-wrap gap-1.5">
                      {student.groups.map((group) => (
                        <li key={group.id} className="min-w-0 max-w-full">
                          <Badge variant="secondary" className="max-w-full break-words font-medium">
                            {group.name}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">No groups assigned</p>
                  )}
                </div>
                <div className="mt-auto flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    aria-label={`Manage groups for ${student.full_name}`}
                    onClick={(event) => openGroups(student, event.currentTarget)}
                  >
                    <Users aria-hidden="true" className="mr-2 h-4 w-4" />
                    Manage groups
                  </Button>
                  <Button size="sm" asChild className="flex-1">
                    <Link href={`/teacher/students/${student.id}`}>View progress</Link>
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        Students can belong to several groups. Group assignments control exam and class progress
        access. Removing membership retains saved marks and results. Showing up to 100 matches;
        narrow the search to find more students.
      </p>
      <Dialog
        open={!!selectedStudent}
        onOpenChange={(open) => {
          if (!open && !savingGroups) setSelectedStudent(null);
        }}
      >
        <DialogContent
          className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl sm:max-w-lg"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (groupTrigger.current?.isConnected) groupTrigger.current.focus();
            else document.getElementById('student-search')?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Manage groups</DialogTitle>
            <DialogDescription>
              Choose groups for {selectedStudent?.full_name}. You can select more than one.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={saveGroups} className="space-y-5">
            {groups.length ? (
              <fieldset disabled={savingGroups} className="space-y-2">
                <legend className="sr-only">Student groups</legend>
                {groups.map((group) => (
                  <label
                    key={group.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm transition-colors ${selectedGroupIds.includes(group.id) ? 'border-primary/40 bg-primary/5' : 'hover:bg-muted/50'}`}
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 accent-primary"
                      checked={selectedGroupIds.includes(group.id)}
                      onChange={(event) =>
                        setSelectedGroupIds((previous) =>
                          event.target.checked
                            ? [...previous, group.id]
                            : previous.filter((id) => id !== group.id)
                        )
                      }
                    />
                    <span className="min-w-0 break-words font-medium">{group.name}</span>
                  </label>
                ))}
                <p className="pt-1 text-xs text-muted-foreground">
                  {selectedGroupIds.length} {selectedGroupIds.length === 1 ? 'group' : 'groups'}{' '}
                  selected
                </p>
              </fieldset>
            ) : (
              <div className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
                Create a group before assigning students.{' '}
                <Link
                  href="/teacher/groups"
                  className="font-medium text-primary underline underline-offset-4"
                >
                  Manage groups
                </Link>
              </div>
            )}
            {groupError && (
              <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                {groupError}
              </p>
            )}
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                disabled={savingGroups}
                onClick={() => setSelectedStudent(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingGroups || !groupsChanged}>
                {savingGroups && (
                  <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />
                )}
                {savingGroups ? 'Saving...' : 'Save groups'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
