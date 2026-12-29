'use client';
import { FormEvent,useState } from 'react';
import { Loader2,Monitor,PenLine } from 'lucide-react';
import { Paper } from '@/lib/types';
import { apiRequest } from '@/lib/api-client';
import GroupPicker from '@/components/GroupPicker';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';

function localTime(value:string|null|undefined){if(!value)return '';const date=new Date(value),pad=(n:number)=>String(n).padStart(2,'0');return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;}
export function paperPayload(paper:Paper){return {...paper,group_ids:paper.groups.map(group=>group.id)};}
export default function PaperSetup({paper,onClose,onSaved,initialGroup}:{paper?:Paper;onClose:()=>void;onSaved:(paper:Paper)=>void;initialGroup?:string}){
  const [mode,setMode]=useState<'physical'|'online'>(paper?.delivery_mode||'physical'),[title,setTitle]=useState(paper?.title||''),[description,setDescription]=useState(paper?.description||'');
  const [date,setDate]=useState(paper?.paper_date.slice(0,10)||new Date().toISOString().slice(0,10)),[groups,setGroups]=useState<string[]>(paper?.groups.map(group=>group.id)||(initialGroup?[initialGroup]:[]));
  const [part1,setPart1]=useState(String(paper?.part1_max??50)),[part2,setPart2]=useState(String(paper?.part2_max??100)),[count,setCount]=useState('50'),[duration,setDuration]=useState(String(paper?.duration_minutes||120));
  const [start,setStart]=useState(localTime(paper?.start_time)),[end,setEnd]=useState(localTime(paper?.end_time)),[published,setPublished]=useState(paper?.is_published??true),[saving,setSaving]=useState(false),[error,setError]=useState('');
  async function save(event:FormEvent){event.preventDefault();setSaving(true);setError('');try{
    const body={title,description,delivery_mode:mode,paper_date:date,group_ids:groups,part1_max:Number(part1),part2_max:Number(part2),duration_minutes:Number(duration),question_count:Number(count),
      start_time:start?new Date(start).toISOString():null,end_time:end?new Date(end).toISOString():null,is_published:published};
    const result=await apiRequest<{paper:Paper}>(paper?`/api/papers/${paper.id}`:'/api/papers',{method:paper?'PATCH':'POST',body:JSON.stringify(body)});onSaved(result.paper);
  }catch(err){setError(err instanceof Error?err.message:'Unable to save paper.');}finally{setSaving(false);}}
  return <Dialog open onOpenChange={open=>{if(!open&&!saving)onClose();}}><DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>{paper?'Edit paper':'Create a paper'}</DialogTitle><DialogDescription>One place for online exams, physical papers, group access, and results.</DialogDescription></DialogHeader>
    <form onSubmit={save} className="space-y-5"><fieldset disabled={!!paper||saving} className="grid grid-cols-2 gap-3"><legend className="mb-2 text-sm font-medium">Delivery</legend>{(['physical','online'] as const).map(value=><label key={value} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-4 text-sm ${mode===value?'border-primary bg-primary/5':''}`}><input type="radio" name="delivery" value={value} checked={mode===value} onChange={()=>{setMode(value);setPart2(value==='online'?'0':'100');}}/>{value==='online'?<Monitor className="h-4 w-4"/>:<PenLine className="h-4 w-4"/>}{value==='online'?'Online exam':'Physical paper'}</label>)}</fieldset>
      <div className="space-y-2"><Label htmlFor="new-paper-title">Paper title</Label><Input id="new-paper-title" value={title} onChange={event=>setTitle(event.target.value)} maxLength={200} required disabled={saving}/></div>
      <div className="space-y-2"><Label htmlFor="new-paper-description">Instructions / description</Label><Textarea id="new-paper-description" value={description} onChange={event=>setDescription(event.target.value)} maxLength={10000} disabled={saving}/></div>
      <GroupPicker value={groups} onChange={setGroups} disabled={saving}/>
      <div className="grid gap-4 sm:grid-cols-3"><div className="space-y-2"><Label htmlFor="new-paper-date">Paper date</Label><Input id="new-paper-date" type="date" value={date} onChange={event=>setDate(event.target.value)} required disabled={saving}/></div><div className="space-y-2"><Label htmlFor="new-paper-p1">Part I maximum</Label><Input id="new-paper-p1" type="number" min="0.01" max="10000" step="any" value={mode==='online'&&!paper?count:part1} onChange={event=>setPart1(event.target.value)} disabled={saving||mode==='online'} required/></div><div className="space-y-2"><Label htmlFor="new-paper-p2">Part II maximum</Label><Input id="new-paper-p2" type="number" min="0" max="10000" step="any" value={part2} onChange={event=>setPart2(event.target.value)} disabled={saving} required/><p className="text-xs text-muted-foreground">Use 0 for Part I only.</p></div></div>
      {mode==='online'&&<div className="space-y-4 rounded-xl border bg-muted/30 p-4"><div className="grid grid-cols-2 gap-4">{!paper&&<div className="space-y-2"><Label htmlFor="new-paper-count">MCQ questions</Label><Input id="new-paper-count" type="number" min="1" max="200" value={count} onChange={event=>setCount(event.target.value)} required disabled={saving}/></div>}<div className="space-y-2"><Label htmlFor="new-paper-duration">Duration (minutes)</Label><Input id="new-paper-duration" type="number" min="1" max="1440" value={duration} onChange={event=>setDuration(event.target.value)} required disabled={saving}/></div></div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="new-paper-start">Available from</Label><Input id="new-paper-start" type="datetime-local" value={start} onChange={event=>setStart(event.target.value)} disabled={saving}/></div><div className="space-y-2"><Label htmlFor="new-paper-end">Available until</Label><Input id="new-paper-end" type="datetime-local" value={end} onChange={event=>setEnd(event.target.value)} disabled={saving}/></div></div><p className="text-xs leading-5 text-muted-foreground">Part I is graded automatically. Optional Part II marks can be entered by the teacher. New online papers start as drafts until their answer key is complete.</p></div>}
      {(mode==='physical'||paper)&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={published} onChange={event=>setPublished(event.target.checked)} disabled={saving}/>Published to assigned groups</label>}
      {error&&<p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}<div className="flex justify-end gap-3"><Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving||!groups.length}>{saving&&<Loader2 className="mr-2 h-4 w-4 animate-spin"/>}{paper?'Save changes':'Create paper'}</Button></div>
    </form>
  </DialogContent></Dialog>;
}
