import { sql } from '@/lib/db';
import { ownedPaper, paperResponse, paperUser, savePaper, PaperError } from '@/lib/papers-server';
export const dynamic = 'force-dynamic';
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  return paperResponse(async () => {
    const user = await paperUser(true),
      paper = await ownedPaper(params.id, user.id);
    const questions =
      await sql`SELECT * FROM questions WHERE exam_id=${paper.id} AND NOT is_archived ORDER BY order_index,id`;
    const attempts =
      await sql`SELECT a.id,a.student_id,a.started_at,a.submitted_at,a.score,a.total_points,a.is_graded,
    u.full_name,u.school FROM exam_attempts a JOIN users u ON u.id=a.student_id WHERE a.exam_id=${paper.id} AND u.role='student' ORDER BY a.started_at DESC`;
    return { paper, questions, attempts };
  });
}
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  return paperResponse(async () => ({
    paper: await savePaper(await req.json(), (await paperUser(true)).id, params.id),
  }));
}
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  return paperResponse(async () => {
    const user = await paperUser(true),
      paper = await ownedPaper(params.id, user.id);
    const [data] = await sql`SELECT (SELECT count(*) FROM exam_attempts WHERE exam_id=${paper.id})+
    (SELECT count(*) FROM paper_marks WHERE paper_id=${paper.id})+
    (SELECT count(*) FROM paper_part2_submissions WHERE paper_id=${paper.id}) AS count`;
    if (Number(data.count) > 0)
      throw new PaperError(
        'Papers with results or attempts must be unpublished rather than deleted.',
        409
      );
    await sql`DELETE FROM papers WHERE id=${paper.id} AND teacher_id=${user.id}`;
    return { success: true };
  });
}
