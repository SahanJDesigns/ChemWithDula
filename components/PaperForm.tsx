'use client';

import { FormEvent, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ProgressPaper } from '@/lib/types';
import { apiRequest } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';

export default function PaperForm({ paper, onClose, onSaved }: { paper?: ProgressPaper; onClose: () => void; onSaved: (paper: ProgressPaper) => void }) {
  const [title, setTitle] = useState(paper?.title || '');
  const [date, setDate] = useState(paper?.paper_date.slice(0, 10) || new Date().toLocaleDateString('en-CA'));
  const [part1, setPart1] = useState(String(paper?.part1_max ?? 100));
  const [part2, setPart2] = useState(String(paper?.part2_max ?? 100));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = await apiRequest<{ paper: ProgressPaper }>(paper ? `/api/papers/${paper.id}` : '/api/papers', {
        method: paper ? 'PATCH' : 'POST', body: JSON.stringify({ title, paper_date: date, part1_max: Number(part1), part2_max: Number(part2) }),
      });
      onSaved(result.paper);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save paper.');
    } finally { setSaving(false); }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{paper ? 'Edit paper' : 'Create a paper'}</DialogTitle><DialogDescription>Set up Part I and Part II for a single paper. Each part appears separately in progress and Top Performers once marks are added.</DialogDescription></DialogHeader>
        <form onSubmit={save} className="space-y-5">
          <div className="space-y-2"><Label htmlFor="paper-title">Paper title</Label><Input id="paper-title" value={title} onChange={event => setTitle(event.target.value)} required maxLength={200} placeholder="e.g. Chemistry monthly paper 01" disabled={saving} /></div>
          <div className="space-y-2"><Label htmlFor="paper-date">Paper date</Label><Input id="paper-date" type="date" value={date} onChange={event => setDate(event.target.value)} required disabled={saving} /></div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2"><Label htmlFor="part1-max">Part I maximum</Label><Input id="part1-max" type="number" min="0.01" max="10000" step="any" value={part1} onChange={event => setPart1(event.target.value)} required disabled={saving} /></div>
            <div className="space-y-2"><Label htmlFor="part2-max">Part II maximum</Label><Input id="part2-max" type="number" min="0.01" max="10000" step="any" value={part2} onChange={event => setPart2(event.target.value)} required disabled={saving} /></div>
          </div>
          {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-3"><Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button><Button type="submit" disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{paper ? 'Save paper' : 'Create paper'}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
