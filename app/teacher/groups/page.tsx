'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { Loader2, Plus, Users } from 'lucide-react';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';
import { apiRequest } from '@/lib/api-client';
import { StudentGroup } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export default function TeacherGroupsPage() {
  const { ready } = useDashboardAccess('teacher');
  const [groups, setGroups] = useState<StudentGroup[]>([]);
  const [name, setName] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const createTrigger = useRef<HTMLButtonElement>(null);
  const [createError, setCreateError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    apiRequest<{ groups: StudentGroup[] }>('/api/groups', { signal: controller.signal })
      .then((result) => setGroups(result.groups))
      .catch((err) => {
        if (!controller.signal.aborted)
          setError(err instanceof Error ? err.message : 'Unable to load groups.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [ready, revision]);
  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy('create');
    setCreateError('');
    try {
      const result = await apiRequest<{ group: StudentGroup }>('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      setGroups((previous) => [...previous, result.group]);
      setName('');
      setCreateOpen(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create group.');
    } finally {
      setBusy(null);
    }
  }
  async function change(group: StudentGroup, remove: boolean) {
    if (
      remove &&
      !window.confirm(
        `Delete “${group.name}”? Students will lose access provided by this group. Accounts, marks, and results will be kept.`
      )
    )
      return;
    setBusy(group.id);
    setError('');
    try {
      await apiRequest(`/api/groups/${group.id}`, {
        method: remove ? 'DELETE' : 'PATCH',
        ...(remove ? {} : { body: JSON.stringify({ name: editName }) }),
      });
      setGroups((previous) =>
        remove
          ? previous.filter((item) => item.id !== group.id)
          : previous.map((item) =>
              item.id === group.id ? { ...item, name: editName.trim() } : item
            )
      );
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update group.');
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Student groups</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create groups, assign students, and choose which groups can take each exam.
          </p>
        </div>
        <Button
          ref={createTrigger}
          disabled={busy !== null || !ready}
          onClick={() => {
            setName('');
            setCreateError('');
            setCreateOpen(true);
          }}
        >
          <Plus aria-hidden="true" className="mr-2 h-4 w-4" />
          Create group
        </Button>
      </div>
      {error && (
        <div role="alert" className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
          {error}{' '}
          <Button variant="outline" size="sm" onClick={() => setRevision((value) => value + 1)}>
            Retry
          </Button>
        </div>
      )}
      {!ready || loading ? (
        <Loader2 className="mx-auto my-16 h-6 w-6 animate-spin" aria-label="Loading groups" />
      ) : groups.length ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {groups.map((group) => (
            <article key={group.id} className="space-y-4 rounded-xl border bg-card p-5">
              <div className="flex items-start gap-3">
                <Users className="mt-1 h-5 w-5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  {editing === group.id ? (
                    <>
                      <Label htmlFor={`rename-${group.id}`} className="sr-only">
                        Group name
                      </Label>
                      <Input
                        id={`rename-${group.id}`}
                        value={editName}
                        onChange={(event) => setEditName(event.target.value)}
                        maxLength={100}
                      />
                    </>
                  ) : (
                    <h2 className="break-words font-semibold">{group.name}</h2>
                  )}
                  <p className="mt-1 text-sm text-muted-foreground">
                    {group.student_count || 0} students
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link href={`/teacher/papers?group=${group.id}`}>
                    Papers ({group.paper_count || 0})
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/teacher/students?group_id=${group.id}`}>Manage students</Link>
                </Button>
                {editing === group.id ? (
                  <>
                    <Button
                      size="sm"
                      disabled={busy !== null || !editName.trim()}
                      onClick={() => change(group, false)}
                    >
                      Save name
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy !== null}
                    onClick={() => {
                      setEditing(group.id);
                      setEditName(group.name);
                    }}
                  >
                    Rename
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  disabled={busy !== null}
                  onClick={() => change(group, true)}
                >
                  Delete
                </Button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
          Create your first group, then assign students on the Students page.
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        Students can belong to several groups. An exam can allow several groups; membership in any
        selected group grants access.
      </p>
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          if (busy !== 'create') setCreateOpen(open);
        }}
      >
        <DialogContent
          className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl sm:max-w-lg"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            createTrigger.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Create group</DialogTitle>
            <DialogDescription>
              Add a group, then assign students and papers to it.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={create} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="group-name">Group name</Label>
              <Input
                id="group-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. 2027 Chemistry - Saturday"
                maxLength={100}
                required
                disabled={busy === 'create'}
              />
            </div>
            {createError && (
              <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                {createError}
              </p>
            )}
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                disabled={busy === 'create'}
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button disabled={busy === 'create' || !name.trim()} type="submit">
                {busy === 'create' && (
                  <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />
                )}
                {busy === 'create' ? 'Creating...' : 'Create group'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
