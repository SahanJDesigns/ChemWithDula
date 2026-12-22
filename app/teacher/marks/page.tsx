'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ClipboardPenLine, Loader2, Plus, Search, Pencil } from 'lucide-react';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';
import { apiRequest } from '@/lib/api-client';
import { PaperMark, ProgressPaper } from '@/lib/types';
import PaperForm from '@/components/PaperForm';
import StudentMarkRow from '@/components/StudentMarkRow';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

function TeacherMarks() {
  const { ready } = useDashboardAccess('teacher');
  const params = useSearchParams();
  const [studentId, setStudentId] = useState(params.get('student') || '');
  const [papers, setPapers] = useState<ProgressPaper[]>([]);
  const [paperId, setPaperId] = useState('');
  const [marks, setMarks] = useState<PaperMark[]>([]);
  const [search, setSearch] = useState('');
  const [loadingPapers, setLoadingPapers] = useState(true);
  const [loadingMarks, setLoadingMarks] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState<'create' | 'edit' | null>(null);
  const [revision, setRevision] = useState(0);
  const paper = papers.find(item => item.id === paperId);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoadingPapers(true);
    setError('');
    apiRequest<{ papers: ProgressPaper[] }>('/api/papers', { signal: controller.signal })
      .then(result => { setPapers(result.papers); setPaperId(current => current || result.papers[0]?.id || ''); })
      .catch(err => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to load papers.'); })
      .finally(() => { if (!controller.signal.aborted) setLoadingPapers(false); });
    return () => controller.abort();
  }, [ready, revision]);

  useEffect(() => {
    if (!ready || !paperId) return;
    const controller = new AbortController();
    setLoadingMarks(true);
    setError('');
    const timer = setTimeout(() => {
      apiRequest<{ marks: PaperMark[] }>(`/api/papers/${paperId}/marks?q=${encodeURIComponent(search)}${studentId ? `&student_id=${encodeURIComponent(studentId)}` : ''}`, { signal: controller.signal })
        .then(result => setMarks(result.marks))
        .catch(err => { if (!controller.signal.aborted) { setError(err instanceof Error ? err.message : 'Unable to load marks.'); setMarks([]); } })
        .finally(() => { if (!controller.signal.aborted) setLoadingMarks(false); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [ready, paperId, search, studentId, revision]);

  function savedPaper(saved: ProgressPaper) {
    setPapers(current => [saved, ...current.filter(item => item.id !== saved.id)].sort((a, b) => b.paper_date.localeCompare(a.paper_date)));
    setPaperId(saved.id);
    setForm(null);
    setRevision(value => value + 1);
  }

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-6 lg:p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-2xl font-bold tracking-tight">Student marks</h1><p className="mt-1 text-sm text-muted-foreground">Record Part I and Part II, and track progress across papers.</p></div>
        <Button disabled={!ready} onClick={() => setForm('create')}><Plus className="mr-2 h-4 w-4" />Create paper</Button>
      </div>
      {error && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-destructive/10 p-4 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={() => setRevision(value => value + 1)}>Retry</Button></div>}
      {!ready || loadingPapers ? <Loader2 className="mx-auto my-20 h-6 w-6 animate-spin" aria-label="Loading papers" /> : papers.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-12 text-center"><ClipboardPenLine className="mx-auto mb-3 h-10 w-10 text-muted-foreground" /><h2 className="font-semibold">Create your first paper</h2><p className="mt-2 text-sm text-muted-foreground">Give it a date and maximum marks for both parts, then add student marks.</p><Button className="mt-5" onClick={() => setForm('create')}>Create paper</Button></div>
      ) : (
        <>
          <div className="mb-5 grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2 sm:p-5">
            <div className="space-y-2"><Label htmlFor="paper-select">Paper</Label><div className="flex gap-2"><Select value={paperId} onValueChange={setPaperId}><SelectTrigger id="paper-select"><SelectValue placeholder="Select paper" /></SelectTrigger><SelectContent>{papers.map(item => <SelectItem key={item.id} value={item.id}>{item.title} · {item.paper_date.slice(0, 10)}</SelectItem>)}</SelectContent></Select><Button variant="outline" size="icon" aria-label="Edit selected paper" onClick={() => setForm('edit')} disabled={!paper}><Pencil className="h-4 w-4" /></Button></div></div>
            <div className="space-y-2"><Label htmlFor="marks-search">Find a student</Label><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input id="marks-search" className="pl-9" value={search} onChange={event => setSearch(event.target.value)} placeholder="Name, school, email, or phone" maxLength={200} /></div></div>
            <p className="text-xs text-muted-foreground sm:col-span-2">Leave an unmarked part blank. Zero is a recorded mark. Save each student’s row; clearing both fields and saving removes their marks for this paper.</p>
          </div>
          {studentId && <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-sm"><span>Showing the selected student.</span><Button variant="ghost" size="sm" onClick={() => setStudentId('')}>Show all students</Button></div>}
          {loadingMarks ? <Loader2 className="mx-auto my-16 h-6 w-6 animate-spin" aria-label="Loading student marks" /> : paper && marks.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full text-sm"><thead className="border-b bg-muted/50 text-left text-xs uppercase text-muted-foreground"><tr><th scope="col" className="px-4 py-3">Student</th><th scope="col" className="px-4 py-3">Part I / {paper.part1_max}</th><th scope="col" className="px-4 py-3">Part II / {paper.part2_max}</th><th scope="col" className="px-4 py-3">Combined</th><th scope="col" className="px-4 py-3">Save</th></tr></thead><tbody className="divide-y">{marks.map(mark => <StudentMarkRow key={`${paper.id}-${mark.student_id}-${revision}`} mark={mark} paper={paper} />)}</tbody></table></div>
          ) : <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">No students found. Search again or enable the is_student label in Students.</div>}
          <p className="mt-4 text-xs text-muted-foreground">Showing up to 100 matches. Class averages and maximums update automatically when marks are saved. Click a student’s name to view progress.</p>
        </>
      )}
      {form && <PaperForm paper={form === 'edit' ? paper : undefined} onClose={() => setForm(null)} onSaved={savedPaper} />}
    </div>
  );
}

export default function TeacherMarksPage() {
  return <Suspense fallback={<Loader2 className="mx-auto my-20 h-6 w-6 animate-spin" />}><TeacherMarks /></Suspense>;
}
