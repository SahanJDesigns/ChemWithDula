'use client';
import Link from 'next/link';
import { Clock3, FileText, Monitor, PenLine } from 'lucide-react';
import type { Paper } from '@/lib/types';
import {
  partAvailability,
  partDelivery,
  partTimes,
  paperDeliveryLabel,
  PaperPart,
} from '@/lib/paper-parts';
import { formatMark } from '@/lib/progress';
import { Button } from '@/components/ui/button';
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Colombo',
  dateStyle: 'medium',
  timeStyle: 'short',
});
export default function StudentExamCard({ paper, groupId }: { paper: Paper; groupId: string }) {
  const classPath = `/student/groups/${groupId}`;
  return (
    <article className="flex min-w-0 flex-col rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="rounded-full bg-primary/10 px-3 py-1 font-medium text-primary">
          {paperDeliveryLabel(paper)}
        </span>
        <span className="text-muted-foreground">{paper.paper_date.slice(0, 10)}</span>
      </div>
      <h3 className="mt-4 break-words text-lg font-semibold">{paper.title}</h3>
      {paper.description && (
        <p className="mt-2 text-sm text-muted-foreground">{paper.description}</p>
      )}
      <div className="mt-5 grid flex-1 gap-3">
        {(
          [...(paper.part1_max > 0 ? [1] : []), ...(paper.part2_max > 0 ? [2] : [])] as PaperPart[]
        ).map((part) => {
          const online = partDelivery(paper, part) === 'online',
            availability = partAvailability(paper, part),
            times = partTimes(paper, part);
          const first = part === 1,
            submitted = first ? !!paper.submitted_at : !!paper.part2_submitted_at,
            started = first && !!paper.attempt_id;
          const href = first
            ? `${classPath}/exams/${paper.id}`
            : `${classPath}/exams/${paper.id}/part2`;
          const canOpen = submitted || started || availability === 'open';
          const questionPdf = first ? null : paper.part2_pdf_url;
          const score = first ? paper.part1_score : paper.part2_score,
            marked = score !== null && score !== undefined;
          const label = submitted
            ? first
              ? 'View result'
              : 'View submission'
            : started
              ? 'Continue Part I'
              : availability === 'scheduled'
                ? 'Not open yet'
                : availability === 'closed'
                  ? 'Closed'
                  : first
                    ? 'Open Part I'
                    : 'Upload answer PDF';
          return (
            <section key={part} className="rounded-lg border bg-muted/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold">Part {first ? 'I' : 'II'}</h4>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                  {online ? (
                    <Monitor className="h-3.5 w-3.5" />
                  ) : (
                    <PenLine className="h-3.5 w-3.5" />
                  )}
                  {online ? (first ? 'Online MCQ' : 'Online PDF') : 'Physical'}
                </span>
              </div>
              <div className="mt-3 space-y-1 text-xs leading-5 text-muted-foreground">
                {times.start && <p>From: {dateFormat.format(new Date(times.start))}</p>}
                {times.end && <p>Until: {dateFormat.format(new Date(times.end))}</p>}
                {!times.start && !times.end && <p>No time restrictions set</p>}
                {first && online && (
                  <p className="flex items-center gap-1">
                    <Clock3 className="h-3.5 w-3.5" />
                    {paper.duration_minutes} minute timer
                  </p>
                )}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                {online ? (
                  <>
                    <p className="text-xs text-muted-foreground">
                      {marked
                        ? `Mark: ${formatMark(score!)} / ${first ? paper.part1_max : paper.part2_max}`
                        : submitted
                          ? 'Submitted'
                          : started
                            ? 'In progress'
                            : first
                              ? 'MCQ question images'
                              : 'Upload your answer PDF'}
                    </p>
                    {marked && (!first || !started) ? (
                      <Button size="sm" variant="outline" asChild>
                        <Link href={classPath + '?view=' + (first ? 'part1' : 'part2')}>
                          View result
                        </Link>
                      </Button>
                    ) : canOpen ? (
                      <Button size="sm" variant={submitted ? 'outline' : 'default'} asChild>
                        <Link href={href}>{label}</Link>
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" disabled>
                        {label}
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">
                      {first
                        ? `Mark: ${formatMark(paper.part1_score ?? null)}`
                        : paper.part2_score !== null && paper.part2_score !== undefined
                          ? `Mark: ${formatMark(paper.part2_score)}`
                          : 'Taken in class'}
                    </p>
                    {first && started && (
                      <Button size="sm" variant="outline" asChild>
                        <Link href={href}>
                          {submitted ? 'View result' : 'Continue saved attempt'}
                        </Link>
                      </Button>
                    )}
                    {questionPdf && availability === 'open' && (
                      <Button variant="outline" size="sm" asChild>
                        <a href={questionPdf || undefined} target="_blank" rel="noreferrer">
                          <FileText className="mr-1 h-3.5 w-3.5" />
                          Question paper
                        </a>
                      </Button>
                    )}
                  </>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </article>
  );
}
