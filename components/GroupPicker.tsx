'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api-client';
import { StudentGroup } from '@/lib/types';
import { Button } from '@/components/ui/button';

export default function GroupPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const [groups, setGroups] = useState<StudentGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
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
  }, [revision]);
  return (
    <fieldset disabled={disabled || loading} className="rounded-xl border bg-card p-5">
      <legend className="px-2 text-sm font-semibold">Assigned student groups</legend>
      <p className="mb-3 text-sm text-muted-foreground">
        Select one or more groups. Their students can access this paper and its released results
        when published.
      </p>
      {loading ? (
        <p className="text-sm text-muted-foreground">Loading groups…</p>
      ) : error ? (
        <div role="alert" className="text-sm text-destructive">
          {error}{' '}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRevision((value) => value + 1)}
          >
            Retry
          </Button>
        </div>
      ) : groups.length ? (
        <div className="flex flex-wrap gap-3">
          {groups.map((group) => (
            <label
              key={group.id}
              className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm"
            >
              <input
                type="checkbox"
                checked={value.includes(group.id)}
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...value, group.id]
                      : value.filter((id) => id !== group.id)
                  )
                }
                className="h-4 w-4 accent-primary"
              />
              {group.name}
            </label>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Create a group and add students to assign exam access.
        </p>
      )}
      {!loading && !value.length && (
        <p className="mt-3 text-xs text-amber-800">
          No groups selected. Students cannot access this exam.
        </p>
      )}
      <Link
        href="/teacher/groups"
        className="mt-3 inline-block text-sm font-medium text-primary underline underline-offset-4"
      >
        Manage groups
      </Link>
    </fieldset>
  );
}
