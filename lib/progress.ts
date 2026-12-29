import { ProgressPoint } from '@/lib/types';

export type PaperPart = 'combined' | 'part1' | 'part2';
export type IndividualPaperPart = Exclude<PaperPart, 'combined'>;

export function getReleasedResults(points: ProgressPoint[]) {
  // Creation order determines the latest paper, even when its paper date is backdated.
  return [...points]
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id))
    .flatMap((point) =>
      (['part1', 'part2'] as const)
        .filter((part) => point[`${part}_max`] > 0 && point[`${part}_count`] > 0)
        .map((part) => ({
          ...getProgressValues(point, part),
          id: `${point.id}-${part}`,
          paper_id: point.id,
          combined_maximum: point.combined_maximum ?? point.part1_max + point.part2_max,
          part,
          title: point.title,
          label: `${point.title} · ${part === 'part1' ? 'Part I' : 'Part II'}`,
          paper_date: point.paper_date.slice(0, 10),
          teacher_name: point.teacher_name,
        }))
    );
}

export type ReleasedResult = ReturnType<typeof getReleasedResults>[number];

export function getProgressValues(point: ProgressPoint, part: PaperPart) {
  if (part === 'combined') {
    return {
      score:
        'combined_score' in point
          ? (point.combined_score ?? null)
          : (point.part1_max === 0 || point.part1_score !== null) &&
              (point.part2_max === 0 || point.part2_score !== null)
            ? (point.part1_max === 0 ? 0 : point.part1_score!) +
              (point.part2_max === 0 ? 0 : point.part2_score!)
            : null,
      maximum: point.combined_maximum ?? point.part1_max + point.part2_max,
      average: point.combined_average,
      highest: point.combined_highest,
      count: point.combined_count,
    };
  }
  return {
    score: point[`${part}_score`],
    maximum: point[`${part}_max`],
    average: point[`${part}_average`],
    highest: point[`${part}_highest`],
    count: point[`${part}_count`],
  };
}

export function percentage(score: number | null, maximum: number): number | null {
  return score === null || maximum <= 0 ? null : Math.round((score / maximum) * 10000) / 100;
}

export function formatMark(score: number | null): string {
  return score === null ? 'Pending' : Number(score.toFixed(2)).toString();
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

export function validatePaper(body: Record<string, unknown>): string | null {
  if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 200) {
    return 'Enter a paper title of up to 200 characters.';
  }
  if (
    typeof body.paper_date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(body.paper_date) ||
    !Number.isFinite(Date.parse(body.paper_date)) ||
    new Date(body.paper_date).toISOString().slice(0, 10) !== body.paper_date
  ) {
    return 'Enter a valid paper date.';
  }
  for (const key of ['part1_max', 'part2_max']) {
    const value = body[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 10000) {
      return 'Maximum marks for each part must be from 0 to 10,000.';
    }
  }
  if (body.part1_max === 0 && body.part2_max === 0) return 'Include at least one paper part.';
  return null;
}
