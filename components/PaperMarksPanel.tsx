'use client';
import { useEffect,useState } from 'react';
import { Loader2,Search } from 'lucide-react';
import { Paper,PaperMark } from '@/lib/types';
import { apiRequest } from '@/lib/api-client';
import StudentMarkRow from '@/components/StudentMarkRow';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function PaperMarksPanel({paper}:{paper:Paper}){
  const [marks,setMarks]=useState<PaperMark[]>([]),[search,setSearch]=useState(''),[group,setGroup]=useState(''),[loading,setLoading]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  useEffect(()=>{const controller=new AbortController();setLoading(true);setError('');const timer=setTimeout(()=>{
    apiRequest<{marks:PaperMark[]}>(`/api/papers/${paper.id}/marks?q=${encodeURIComponent(search)}${group?`&group_id=${group}`:''}`,{signal:controller.signal}).then(result=>setMarks(result.marks))
      .catch(err=>{if(!controller.signal.aborted)setError(err.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});},200);
    return()=>{clearTimeout(timer);controller.abort();};},[paper.id,search,group,revision]);
  return <section className="space-y-5"><div><h2 className="text-lg font-semibold">{paper.delivery_mode==='physical'?'Record physical marks':'Student marks'}</h2><p className="mt-1 text-sm text-muted-foreground">{paper.delivery_mode==='online'?'Part I comes from submitted online attempts. Enter Part II marks here if this paper includes it.':'Enter Part I and Part II after marking the physical paper. Leave missing marks blank; zero is a recorded mark.'}</p></div>
    <div className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="paper-marks-search">Find a student</Label><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><Input id="paper-marks-search" value={search} onChange={event=>setSearch(event.target.value)} className="pl-9" placeholder="Name, school, email, or phone"/></div></div><div className="space-y-2"><Label htmlFor="paper-marks-group">Assigned group</Label><select id="paper-marks-group" value={group} onChange={event=>setGroup(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-sm"><option value="">All assigned groups</option>{paper.groups.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></div></div>
    {error&&<p role="alert" className="text-sm text-destructive">{error}<Button className="ml-3" size="sm" variant="outline" onClick={()=>setRevision(v=>v+1)}>Retry</Button></p>}
    {loading?<Loader2 className="mx-auto my-16 h-6 w-6 animate-spin" aria-label="Loading marks"/>:marks.length?<div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full text-sm"><thead className="border-b bg-muted/50 text-left text-xs uppercase text-muted-foreground"><tr><th className="px-4 py-3" scope="col">Student</th><th className="px-4 py-3" scope="col">Part I / {paper.part1_max}</th><th className="px-4 py-3" scope="col">{paper.part2_max?'Part II / '+paper.part2_max:'Part II'}</th><th className="px-4 py-3" scope="col">Total</th><th className="px-4 py-3" scope="col">Save</th></tr></thead><tbody className="divide-y">{marks.map(mark=><StudentMarkRow key={`${paper.id}-${mark.student_id}-${revision}`} mark={mark} paper={paper}/>)}</tbody></table></div>:<div className="rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">No eligible students match. Assign students to this paper’s groups on the Students page.</div>}
    <p className="text-xs leading-5 text-muted-foreground">Each student appears once, even when they belong to several assigned groups. Results feed the charts and rankings in every assigned group. Showing up to 200 matches.</p>
  </section>;
}
