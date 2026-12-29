import type { Paper, StudentGroup } from '@/lib/types';

export type DashboardClass = Pick<StudentGroup, 'id' | 'name'>;
export interface DashboardPaper
  extends Pick<
      Paper,
      | 'id'
      | 'title'
      | 'delivery_mode'
      | 'paper_date'
      | 'part1_max'
      | 'part2_max'
      | 'duration_minutes'
      | 'start_time'
      | 'end_time'
      | 'created_at'
    >,
    Partial<
      Pick<
        Paper,
        'part2_delivery_mode' | 'part2_start_time' | 'part2_end_time' | 'part2_submitted_at'
      >
    > {
  classes: DashboardClass[];
  attempt_id: string | null;
  attempt_started_at: string | null;
  submitted_at: string | null;
  part1_score: number | null;
  part2_score: number | null;
}
export interface DashboardExam {
  id: string;
  part: 1 | 2;
  title: string;
  delivery_mode: Paper['delivery_mode'];
  classes: DashboardClass[];
  status: 'in_progress' | 'timed_out' | 'available' | 'scheduled' | 'physical';
  event_at: string | null;
  duration_minutes: number;
  href: string;
}
export interface DashboardResult {
  id: string;
  title: string;
  paper_date: string;
  delivery_mode: Paper['delivery_mode'];
  classes: DashboardClass[];
  score: number;
  maximum: number;
  percentage: number;
  complete: boolean;
  part_label: string;
  href: string;
}
export interface StudentDashboardData {
  generated_at: string;
  classes: StudentGroup[];
  stats: {
    class_count: number;
    upcoming_count: number;
    available_count: number;
    in_progress_count: number;
    completed_count: number;
    result_count: number;
    awaiting_marks: number;
    part2_submitted_count: number;
    average_percentage: number | null;
    best_percentage: number | null;
  };
  exams: DashboardExam[];
  recent_results: DashboardResult[];
  progress: DashboardResult[];
}

export function buildStudentDashboard(
  classes: StudentGroup[],
  papers: DashboardPaper[],
  now = new Date()
): StudentDashboardData {
  // Use the same school timezone for physical dates and online schedules.
  const schoolDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const today = schoolDate.format(now);
  const exams: DashboardExam[] = [],
    results: DashboardResult[] = [];
  let completed = 0,
    awaiting = 0,
    part2Submitted = 0;
  for (const paper of new Map(papers.map((paper) => [paper.id, paper])).values()) {
    if (!paper.classes.length) continue;
    const classPath = `/student/groups/${paper.classes[0].id}`;
    const hasPart1 = paper.part1_max > 0 && paper.part1_score !== null,
      hasPart2 = paper.part2_max > 0 && paper.part2_score !== null;
    const complete = (paper.part1_max === 0 || hasPart1) && (paper.part2_max === 0 || hasPart2);
    const online = paper.delivery_mode === 'online' || !!paper.attempt_id,
      date = paper.paper_date.slice(0, 10);
    if (
      (paper.part1_max === 0 || hasPart1 || !!paper.submitted_at) &&
      (paper.part2_max === 0 || hasPart2 || !!paper.part2_submitted_at)
    )
      completed++;
    if (
      (paper.part1_max > 0 && !hasPart1 && (online ? !!paper.submitted_at : date < today)) ||
      (paper.part2_max > 0 &&
        !hasPart2 &&
        (paper.part2_delivery_mode === 'online' ? !!paper.part2_submitted_at : date < today))
    )
      awaiting++;
    if (paper.part2_submitted_at) part2Submitted++;
    if (hasPart1 || hasPart2) {
      const score = (hasPart1 ? paper.part1_score! : 0) + (hasPart2 ? paper.part2_score! : 0);
      const maximum = (hasPart1 ? paper.part1_max : 0) + (hasPart2 ? paper.part2_max : 0);
      if (maximum > 0)
        results.push({
          id: paper.id,
          title: paper.title,
          paper_date: date,
          delivery_mode:
            paper.part1_max > 0 ? paper.delivery_mode : paper.part2_delivery_mode || 'physical',
          classes: paper.classes,
          score,
          maximum,
          percentage: Math.round((score / maximum) * 1000) / 10,
          complete,
          part_label:
            paper.part1_max === 0
              ? 'Part II'
              : paper.part2_max === 0
                ? 'Part I'
                : complete
                  ? 'Full paper'
                  : hasPart1
                    ? 'Part I marked'
                    : 'Part II marked',
          href:
            online && paper.submitted_at
              ? `${classPath}/exams/${paper.id}`
              : `${classPath}?view=overall`,
        });
    }
    const exam = {
      id: paper.id,
      part: 1 as const,
      title: `${paper.title} / Part I`,
      delivery_mode: online ? ('online' as const) : ('physical' as const),
      classes: paper.classes,
      duration_minutes: paper.duration_minutes,
    };
    if (paper.part1_max > 0 && !online) {
      if (
        (paper.start_time
          ? schoolDate.format(new Date(paper.start_time)) >= today
          : date >= today) &&
        !hasPart1 &&
        (!paper.end_time || Date.parse(paper.end_time) > now.getTime())
      )
        exams.push({
          ...exam,
          status: 'physical',
          event_at: paper.start_time || `${date}T00:00:00+05:30`,
          href: `${classPath}?view=exams`,
        });
    } else if (paper.part1_max > 0 && !paper.submitted_at && (!hasPart1 || paper.attempt_id)) {
      const href = `${classPath}/exams/${paper.id}`;
      if (paper.attempt_id && paper.attempt_started_at) {
        const deadline = Math.min(
          Date.parse(paper.attempt_started_at) + paper.duration_minutes * 60000,
          paper.end_time ? Date.parse(paper.end_time) : Infinity
        );
        exams.push({
          ...exam,
          status: deadline > now.getTime() ? 'in_progress' : 'timed_out',
          event_at: new Date(deadline).toISOString(),
          href,
        });
      } else if (!paper.end_time || Date.parse(paper.end_time) > now.getTime()) {
        const scheduled = !!paper.start_time && Date.parse(paper.start_time) > now.getTime();
        exams.push({
          ...exam,
          status: scheduled ? 'scheduled' : 'available',
          event_at: scheduled ? paper.start_time : paper.end_time,
          href: scheduled ? `${classPath}?view=exams` : href,
        });
      }
    }
    if (paper.part2_max > 0) {
      const online2 = paper.part2_delivery_mode === 'online',
        start = paper.part2_start_time,
        end = paper.part2_end_time;
      const second = {
        ...exam,
        id: `${paper.id}:part2`,
        part: 2 as const,
        title: `${paper.title} / Part II`,
        delivery_mode: online2 ? ('online' as const) : ('physical' as const),
        duration_minutes: 0,
      };
      const href = `${classPath}/exams/${paper.id}/part2`;
      if (
        online2 &&
        !hasPart2 &&
        !paper.part2_submitted_at &&
        (!end || Date.parse(end) > now.getTime())
      ) {
        const scheduled = !!start && Date.parse(start) > now.getTime();
        exams.push({
          ...second,
          status: scheduled ? 'scheduled' : 'available',
          event_at: scheduled ? start! : end || null,
          href,
        });
      } else if (
        !online2 &&
        !hasPart2 &&
        (!end || Date.parse(end) > now.getTime()) &&
        (start ? schoolDate.format(new Date(start)) >= today : date >= today)
      ) {
        exams.push({
          ...second,
          status: 'physical',
          event_at: start || `${date}T00:00:00+05:30`,
          href: `${classPath}?view=exams`,
        });
      }
    }
  }
  const priority = (exam: DashboardExam) =>
    exam.status === 'in_progress' ? 0 : exam.status === 'timed_out' ? 1 : 2;
  exams.sort(
    (a, b) =>
      priority(a) - priority(b) ||
      (a.event_at ? Date.parse(a.event_at) : Infinity) -
        (b.event_at ? Date.parse(b.event_at) : Infinity) ||
      a.title.localeCompare(b.title) ||
      a.id.localeCompare(b.id)
  );
  results.sort(
    (a, b) =>
      a.paper_date.localeCompare(b.paper_date) ||
      a.title.localeCompare(b.title) ||
      a.id.localeCompare(b.id)
  );
  return {
    generated_at: now.toISOString(),
    classes,
    stats: {
      class_count: classes.length,
      upcoming_count: exams.filter(
        (exam) => exam.status === 'scheduled' || exam.status === 'physical'
      ).length,
      available_count: exams.filter((exam) => exam.status === 'available').length,
      in_progress_count: exams.filter((exam) => exam.status === 'in_progress').length,
      completed_count: completed,
      result_count: results.length,
      awaiting_marks: awaiting,
      part2_submitted_count: part2Submitted,
      average_percentage: results.length
        ? Math.round(
            (results.reduce((sum, result) => sum + result.percentage, 0) / results.length) * 10
          ) / 10
        : null,
      best_percentage: results.length
        ? Math.max(...results.map((result) => result.percentage))
        : null,
    },
    exams,
    recent_results: results.slice(-4).reverse(),
    progress: results.slice(-8),
  };
}
