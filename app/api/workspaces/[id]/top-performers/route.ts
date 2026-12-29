import { sql } from '@/lib/db';
import {
  accessiblePaper,
  paperResponse,
  paperUser,
  PaperError,
  SCORE_STATS_SQL,
} from '@/lib/papers-server';
export const dynamic = 'force-dynamic';
export async function GET(req: Request, { params }: { params: { id: string } }) {
  return paperResponse(async () => {
    const user = await paperUser(),
      query = new URL(req.url).searchParams;
    const paperId = query.get('paper_id') || '',
      part = query.get('part');
    if (!['overall', 'part1', 'part2'].includes(part || ''))
      throw new PaperError('Choose a paper part.');
    const paper = await accessiblePaper(params.id, paperId, user);
    const column =
      part === 'overall' ? 's.total' : part === 'part1' ? 's.part1_score' : 's.part2_score';
    const performers = await sql(
      `${SCORE_STATS_SQL},ranked AS (
      SELECT u.id AS student_id,u.full_name,u.school,u.avatar_url,${column}::float8 AS score,
        rank() OVER(ORDER BY ${column} DESC)::int AS rank FROM totals s JOIN users u ON u.id=s.student_id
      WHERE s.paper_id=$2::uuid AND ${column} IS NOT NULL
    ) SELECT * FROM ranked WHERE rank<=5 ORDER BY rank,full_name,student_id LIMIT 5`,
      [params.id, paper.id]
    );
    return { performers };
  });
}
