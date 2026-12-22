'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Loader2, Search, Users } from 'lucide-react';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';
import { apiRequest } from '@/lib/api-client';
import { StudentProfile } from '@/lib/types';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import StudentAvatar from '@/components/StudentAvatar';

export default function TeacherStudentsPage() {
  const { ready } = useDashboardAccess('teacher');
  const [search, setSearch] = useState('');
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timer = setTimeout(() => {
      apiRequest<{ students: StudentProfile[] }>(`/api/students?q=${encodeURIComponent(search)}`, { signal: controller.signal })
        .then(result => setStudents(result.students))
        .catch(err => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to load students.'); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [ready, search, revision]);

  async function changeStatus(student: StudentProfile, is_student: boolean) {
    setUpdating(student.id);
    setError('');
    try {
      await apiRequest(`/api/students/${student.id}`, { method: 'PATCH', body: JSON.stringify({ is_student }) });
      setStudents(previous => previous.map(item => item.id === student.id ? { ...item, is_student } : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update student.');
    } finally { setUpdating(null); }
  }

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-6 lg:p-8">
      <h1 className="text-2xl font-bold tracking-tight">Students</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">Search students, manage the is_student label, and review their progress.</p>
      <div className="mb-5 max-w-lg space-y-2">
        <Label htmlFor="student-search">Find a student</Label>
        <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input id="student-search" className="pl-9" placeholder="Name, school, email, or phone" value={search} onChange={event => setSearch(event.target.value)} maxLength={200} /></div>
      </div>
      {error && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-destructive/10 p-4 text-sm text-destructive">{error}<Button variant="outline" size="sm" onClick={() => setRevision(value => value + 1)}>Retry</Button></div>}
      {!ready || loading ? <Loader2 className="mx-auto my-20 h-6 w-6 animate-spin" aria-label="Loading students" /> : students.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-12 text-center"><Users className="mx-auto mb-3 h-10 w-10 text-muted-foreground" /><p className="font-medium">{search ? 'No students match your search.' : 'No student accounts yet.'}</p></div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs uppercase text-muted-foreground"><tr>{['Student', 'School', 'Contact', 'is_student', 'Progress'].map(label => <th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead>
            <tbody className="divide-y">{students.map(student => <tr key={student.id}>
              <td className="min-w-[160px] px-4 py-4 font-medium"><div className="flex items-center gap-3"><StudentAvatar name={student.full_name} url={student.avatar_url} />{student.full_name}</div></td>
              <td className="min-w-[140px] px-4 py-4 text-muted-foreground">{student.school || 'Not added'}</td>
              <td className="px-4 py-4"><p>{student.email}</p><p className="mt-1 text-xs text-muted-foreground">{student.phone || 'No phone number'}</p></td>
              <td className="px-4 py-4"><Switch checked={student.is_student} disabled={updating !== null} onCheckedChange={checked => changeStatus(student, checked)} aria-label={`is_student for ${student.full_name}`} /></td>
              <td className="px-4 py-4"><Button variant="outline" size="sm" asChild><Link href={`/teacher/students/${student.id}`}>View progress</Link></Button></td>
            </tr>)}</tbody>
          </table>
        </div>
      )}
      <p className="mt-4 text-xs text-muted-foreground">The is_student label enables marks and the student Progress tab. Turning it off retains existing marks. Showing up to 100 matches; narrow the search to find more students.</p>
    </div>
  );
}
