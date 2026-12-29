'use client';
import Link from 'next/link';
import { useEffect,useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft,BookOpen,Clock,FileText,Loader2,Monitor,PenLine } from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import StudentProgress from '@/components/StudentProgress';
import { useDashboardAccess } from '@/hooks/use-dashboard-access';
import { apiRequest } from '@/lib/api-client';
import { Paper,StudentGroup } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { formatMark } from '@/lib/progress';

const views=[['overall','Overall'],['part1','Part I'],['part2','Part II'],['top-performers','Top Performers'],['exams','Exams']] as const;
export default function GroupWorkspace({groupId}:{groupId:string}){
  const {ready}=useDashboardAccess('student'),params=useSearchParams(),requested=params.get('view');
  const view=views.some(([key])=>key===requested)?requested:'overall';
  const [group,setGroup]=useState<StudentGroup|null>(null),[papers,setPapers]=useState<Paper[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  useEffect(()=>{if(!ready)return;const controller=new AbortController();setLoading(true);setError('');
    apiRequest<{group:StudentGroup;papers:Paper[]}>(`/api/workspaces/${groupId}`,{signal:controller.signal}).then(result=>{setGroup(result.group);setPapers(result.papers);})
      .catch(err=>{if(!controller.signal.aborted)setError(err.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();
  },[ready,groupId,revision]);
  return <DashboardLayout role="student"><div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
    <Link href="/student/classes" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowLeft className="h-4 w-4"/>My classes</Link>
    {!ready||loading?<Loader2 className="mx-auto my-20 h-6 w-6 animate-spin" aria-label="Loading class"/>:error?<div role="alert" className="rounded-xl border p-6 text-sm text-destructive">{error}<Button className="ml-3" variant="outline" onClick={()=>setRevision(v=>v+1)}>Retry</Button></div>:group&&<>
      <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-primary">Class workspace</p><h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{group.name}</h1><p className="mt-2 text-sm text-muted-foreground">{group.teacher_name} · {papers.length} papers</p></div><div className="flex gap-2 text-xs"><span className="rounded-full border bg-card px-3 py-2">{papers.filter(p=>p.delivery_mode==='online').length} online</span><span className="rounded-full border bg-card px-3 py-2">{papers.filter(p=>p.delivery_mode==='physical').length} physical</span></div></header>
      <nav aria-label="Class sections" className="flex flex-wrap gap-1 rounded-xl border bg-card p-1.5">{views.map(([key,label])=><Link key={key} href={`/student/groups/${groupId}?view=${key}`} scroll={false} aria-current={view===key?'page':undefined} className={`whitespace-nowrap rounded-lg px-4 py-2.5 text-sm font-medium transition ${view===key?'bg-primary/10 text-primary ring-1 ring-primary/15':'text-muted-foreground hover:bg-muted'}`}>{label}</Link>)}</nav>
      {view!=='exams'?<StudentProgress key={groupId} groupId={groupId}/>:<section className="space-y-4"><div><h2 className="text-lg font-semibold">Exams & papers</h2><p className="mt-1 text-sm text-muted-foreground">Take online exams here. Your teacher records marks for physical papers.</p></div>{papers.length?<div className="grid gap-4 lg:grid-cols-2">{papers.map(paper=>{
        const online=paper.delivery_mode==='online',upcoming=!!paper.start_time&&Date.parse(paper.start_time)>Date.now(),closed=!!paper.end_time&&Date.parse(paper.end_time)<=Date.now();
        const label=paper.submitted_at?'View result':paper.attempt_id?'Continue exam':upcoming?'Not open yet':closed?'Exam closed':'Start exam';
        return <article key={paper.id} className="flex flex-col rounded-xl border bg-card p-5"><div className="flex items-start justify-between gap-3"><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${online?'bg-blue-50 text-blue-800':'bg-amber-50 text-amber-800'}`}>{online?<Monitor className="h-3.5 w-3.5"/>:<PenLine className="h-3.5 w-3.5"/>}{online?'Online':'Physical'}</span><span className="text-xs text-muted-foreground">{paper.paper_date.slice(0,10)}</span></div><h3 className="mt-4 text-lg font-semibold">{paper.title}</h3>{paper.description&&<p className="mt-2 text-sm text-muted-foreground">{paper.description}</p>}<div className="mt-4 flex flex-wrap gap-4 text-xs text-muted-foreground"><span className="flex items-center gap-1"><FileText className="h-3.5 w-3.5"/>Part I / {paper.part1_max}{paper.part2_max>0?` · Part II / ${paper.part2_max}`:' · Part I only'}</span>{online&&<span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5"/>{paper.duration_minutes} min</span>}</div>
          <div className="mt-5 flex flex-1 items-end justify-between gap-3 border-t pt-4">{online?<><p className="text-sm text-muted-foreground">{paper.submitted_at?`${paper.score??0} / ${paper.total_points??paper.part1_max}`:paper.attempt_id?'Attempt in progress':upcoming?'Scheduled':closed?'No longer accepting attempts':'Ready when you are'}</p>{upcoming&&!paper.attempt_id||closed&&!paper.attempt_id?<Button variant="outline" disabled>{label}</Button>:<Button asChild variant={paper.submitted_at?'outline':'default'}><Link href={`/student/groups/${groupId}/exams/${paper.id}`}>{label}</Link></Button>}</>:<><p className="text-sm text-muted-foreground">Part I: {formatMark(paper.part1_score??null)}{paper.part2_max>0?` · Part II: ${formatMark(paper.part2_score??null)}`:''}</p><Button asChild variant="outline"><Link href={`/student/groups/${groupId}?view=part1`}>View progress</Link></Button></>}</div>
        </article>;
      })}</div>:<div className="rounded-xl border border-dashed bg-card p-12 text-center"><BookOpen className="mx-auto mb-3 h-8 w-8 text-muted-foreground"/><h3 className="font-semibold">No published papers yet</h3><p className="mt-2 text-sm text-muted-foreground">Your teacher’s online and physical papers will appear here.</p></div>}</section>}
    </>}
  </div></DashboardLayout>;
}
