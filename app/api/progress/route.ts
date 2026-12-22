import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';
import { isUuid } from '@/lib/progress';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) return NextResponse.json({ error: 'Sign in to view progress.' }, { status: 401 });
    const studentId = new URL(req.url).searchParams.get('student_id') || profile.id;
    if (!isUuid(studentId)) return NextResponse.json({ error: 'Invalid student.' }, { status: 400 });
    if (profile.role !== 'teacher' && (studentId !== profile.id || !profile.is_student)) {
      return NextResponse.json({ error: 'Progress is available only for your own student profile.' }, { status: 403 });
    }
    const [student] = await sql`SELECT id, full_name, school, is_student, avatar_url FROM profiles WHERE id = ${studentId} AND role = 'student'`;
    if (!student) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    const points = await sql`
      SELECT p.*, p.part1_max::float8 AS part1_max, p.part2_max::float8 AS part2_max,
        teacher.full_name AS teacher_name, own.part1_score::float8 AS part1_score, own.part2_score::float8 AS part2_score,
        stats.part1_average, stats.part1_highest, stats.part2_average, stats.part2_highest,
        stats.combined_average, stats.combined_highest,
        stats.part1_count, stats.part2_count, stats.combined_count
      FROM progress_papers p
      JOIN profiles teacher ON teacher.id = p.teacher_id
      LEFT JOIN paper_marks own ON own.paper_id = p.id AND own.student_id = ${studentId}
      LEFT JOIN LATERAL (
        SELECT AVG(m.part1_score)::float8 AS part1_average, MAX(m.part1_score)::float8 AS part1_highest,
          AVG(m.part2_score)::float8 AS part2_average, MAX(m.part2_score)::float8 AS part2_highest,
          AVG(m.part1_score + m.part2_score)::float8 AS combined_average,
          MAX(m.part1_score + m.part2_score)::float8 AS combined_highest,
          COUNT(m.part1_score)::int AS part1_count, COUNT(m.part2_score)::int AS part2_count,
          COUNT(m.part1_score + m.part2_score)::int AS combined_count
        FROM paper_marks m JOIN profiles student ON student.id = m.student_id
        WHERE m.paper_id = p.id AND student.role = 'student' AND student.is_student = true
      ) stats ON true
      WHERE (${profile.role === 'teacher'} = false OR p.teacher_id = ${profile.id})
        AND (stats.part1_count > 0 OR stats.part2_count > 0)
      ORDER BY p.created_at ASC, p.id ASC
    `;
    return NextResponse.json({ student, points });
  } catch (error) {
    console.error('Progress lookup failed:', error);
    return NextResponse.json({ error: 'Unable to load student progress.' }, { status: 500 });
  }
}
