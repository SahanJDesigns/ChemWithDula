import { sql } from '@/lib/db';
import { accessibleGroup, paperResponse, paperUser, studentPaperView } from '@/lib/papers-server';
export const dynamic = 'force-dynamic';
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  return paperResponse(async () => {
    const user = await paperUser(),
      group = await accessibleGroup(params.id, user);
    const papers =
      await sql`SELECT p.*,p.paper_date::text AS paper_date,p.part1_max::float8 AS part1_max,p.part2_max::float8 AS part2_max,
      a.id AS attempt_id,a.started_at AS attempt_started_at,a.submitted_at,a.score,a.total_points,
      s.part1_score::float8 AS part1_score,s.part2_score::float8 AS part2_score,
      submission.id AS part2_submission_id,submission.submitted_at AS part2_submitted_at,
      (SELECT count(*)::int FROM questions q WHERE q.exam_id=p.id AND NOT q.is_archived) AS question_count
      FROM papers p JOIN paper_groups pg ON pg.paper_id=p.id AND pg.group_id=${params.id}
      LEFT JOIN exam_attempts a ON a.exam_id=p.id AND a.student_id=${user.id}
      LEFT JOIN paper_scores s ON s.paper_id=p.id AND s.student_id=${user.id}
      LEFT JOIN LATERAL (SELECT id,submitted_at FROM paper_part2_submissions WHERE paper_id=p.id AND student_id=${user.id} ORDER BY submitted_at DESC,id DESC LIMIT 1) submission ON true
      WHERE (${user.role === 'teacher'}=true OR p.is_published=true) ORDER BY p.paper_date DESC,p.created_at DESC`;
    return {
      group,
      papers: user.role === 'student' ? papers.map((paper) => studentPaperView(paper)) : papers,
    };
  });
}
