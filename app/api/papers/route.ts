import { sql } from '@/lib/db';
import { paperResponse, paperUser, savePaper } from '@/lib/papers-server';
export const dynamic = 'force-dynamic';
export async function GET() {
  return paperResponse(async () => {
    const user = await paperUser(true);
    const papers =
      await sql`SELECT p.*,p.paper_date::text AS paper_date,p.part1_max::float8 AS part1_max,p.part2_max::float8 AS part2_max,
    (SELECT count(*)::int FROM exam_attempts a WHERE a.exam_id=p.id) AS attempt_count,
    (SELECT count(*)::int FROM paper_scores s WHERE s.paper_id=p.id) AS result_count,
    coalesce((SELECT json_agg(json_build_object('id',g.id,'name',g.name) ORDER BY g.name) FROM paper_groups pg
      JOIN student_groups g ON g.id=pg.group_id WHERE pg.paper_id=p.id),'[]'::json) AS groups
    FROM papers p WHERE p.teacher_id=${user.id} ORDER BY p.paper_date DESC,p.created_at DESC`;
    return { papers };
  });
}
export async function POST(req: Request) {
  return paperResponse(async () => ({
    paper: await savePaper(await req.json(), (await paperUser(true)).id),
  }));
}
