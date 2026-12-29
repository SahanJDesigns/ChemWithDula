import { teacherPart2Submissions } from '@/lib/paper-submissions';
export const dynamic = 'force-dynamic';
export function GET(_req: Request, { params }: { params: { id: string } }) {
  return teacherPart2Submissions(params.id);
}
