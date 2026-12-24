import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';
import { isUuid } from '@/lib/progress';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) return NextResponse.json({ error: 'Sign in to view top performers.' }, { status: 401 });
    if (profile.role !== 'teacher' && !profile.is_student) {
      return NextResponse.json({ error: 'Student progress access required.' }, { status: 403 });
    }
    const params = new URL(req.url).searchParams;
    const paperId = params.get('paper_id');
    const part = params.get('part');
    if (!isUuid(paperId) || (part !== 'overall' && part !== 'part1' && part !== 'part2')) {
      return NextResponse.json({ error: 'Select a paper and part.' }, { status: 400 });
    }
    const [paper] = await sql`
      SELECT id FROM progress_papers WHERE id = ${paperId}
        AND (${profile.role === 'teacher'} = false OR teacher_id = ${profile.id})
    `;
    if (!paper) return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
    const performers = await sql`
      WITH scores AS (
        SELECT p.id AS student_id, p.full_name, p.school, p.avatar_url,
          (CASE
            WHEN ${part} = 'part1' THEN m.part1_score
            WHEN ${part} = 'part2' THEN m.part2_score
            ELSE m.part1_score + m.part2_score
          END)::float8 AS score
        FROM paper_marks m JOIN profiles p ON p.id = m.student_id
        WHERE m.paper_id = ${paper.id} AND p.role = 'student' AND p.is_student = true
      ), ranked AS (
        SELECT *, RANK() OVER (ORDER BY score DESC)::int AS rank FROM scores WHERE score IS NOT NULL
      )
      SELECT * FROM ranked WHERE rank <= 5 ORDER BY rank, full_name, student_id LIMIT 5
    `;
    return NextResponse.json({ performers });
  } catch (error) {
    console.error('Top performers lookup failed:', error);
    return NextResponse.json({ error: 'Unable to load top performers.' }, { status: 500 });
  }
}
