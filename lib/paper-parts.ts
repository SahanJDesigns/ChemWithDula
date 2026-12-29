import type { Paper } from '@/lib/types';

export type PaperPart = 1 | 2;
type PartSettings = Pick<
  Paper,
  'delivery_mode' | 'start_time' | 'end_time' | 'part1_max' | 'part2_max'
> &
  Partial<Pick<Paper, 'part2_delivery_mode' | 'part2_start_time' | 'part2_end_time'>>;

export function partDelivery(
  paper: Pick<PartSettings, 'delivery_mode' | 'part2_delivery_mode'>,
  part: PaperPart
) {
  return part === 1 ? paper.delivery_mode : paper.part2_delivery_mode || 'physical';
}
export function partTimes(paper: PartSettings, part: PaperPart) {
  return part === 1
    ? { start: paper.start_time, end: paper.end_time }
    : { start: paper.part2_start_time || null, end: paper.part2_end_time || null };
}
export function partAvailability(paper: PartSettings, part: PaperPart, now = Date.now()) {
  if ((part === 1 ? paper.part1_max : paper.part2_max) === 0) return 'not_included' as const;
  const { start, end } = partTimes(paper, part);
  if (end && Date.parse(end) <= now) return 'closed' as const;
  if (start && Date.parse(start) > now) return 'scheduled' as const;
  return 'open' as const;
}
export function hasOnlinePart(
  paper: Pick<PartSettings, 'delivery_mode' | 'part2_delivery_mode' | 'part1_max' | 'part2_max'>
) {
  return (
    (paper.part1_max > 0 && paper.delivery_mode === 'online') ||
    (paper.part2_max > 0 && paper.part2_delivery_mode === 'online')
  );
}
export function hasPhysicalPart(
  paper: Pick<PartSettings, 'delivery_mode' | 'part2_delivery_mode' | 'part1_max' | 'part2_max'>
) {
  return (
    (paper.part1_max > 0 && paper.delivery_mode === 'physical') ||
    (paper.part2_max > 0 && (paper.part2_delivery_mode || 'physical') === 'physical')
  );
}
export function paperDeliveryLabel(
  paper: Pick<PartSettings, 'delivery_mode' | 'part2_delivery_mode' | 'part1_max' | 'part2_max'>
) {
  if (hasOnlinePart(paper) && hasPhysicalPart(paper)) return 'Mixed delivery';
  return hasOnlinePart(paper) ? 'Online' : 'Physical';
}
