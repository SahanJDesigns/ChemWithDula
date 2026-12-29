import { sql } from '@/lib/db';
import {
  accessibleGroup,
  groupProgress,
  paperResponse,
  paperUser,
  PaperError,
} from '@/lib/papers-server';
import { isUuid } from '@/lib/progress';
export const dynamic = 'force-dynamic';
export async function GET(req: Request, { params }: { params: { id: string } }) {
  return paperResponse(async () => {
    const user = await paperUser(),
      group = await accessibleGroup(params.id, user);
    const studentId = new URL(req.url).searchParams.get('student_id') || user.id;
    if (!isUuid(studentId) || (user.role !== 'teacher' && studentId !== user.id))
      throw new PaperError('Student access denied.', 403);
    const [student] =
      await sql`SELECT u.id,u.full_name,u.school,u.avatar_url,true AS has_groups FROM users u
      JOIN student_group_members gm ON gm.student_id=u.id WHERE u.id=${studentId} AND gm.group_id=${group.id} AND u.role='student'`;
    if (!student) throw new PaperError('Student not found in this group.', 404);
    return { group, student, points: await groupProgress(group.id, student.id) };
  });
}
