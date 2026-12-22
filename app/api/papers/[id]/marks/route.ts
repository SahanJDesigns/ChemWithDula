import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';
import { isUuid } from '@/lib/progress';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) return NextResponse.json({ error: 'Sign in to view marks.' }, { status: 401 });
    if (profile.role !== 'teacher') return NextResponse.json({ error: 'Teacher access required.' }, { status: 403 });
    if (!isUuid(params.id)) return NextResponse.json({ error: 'Invalid paper.' }, { status: 400 });
    const [paper] = await sql`SELECT *, part1_max::float8 AS part1_max, part2_max::float8 AS part2_max FROM progress_papers WHERE id = ${params.id} AND teacher_id = ${profile.id}`;
    if (!paper) return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
    const searchParams = new URL(req.url).searchParams;
    const pattern = `%${searchParams.get('q')?.trim().slice(0, 200) || ''}%`;
    const studentId = searchParams.get('student_id') || null;
    if (studentId && !isUuid(studentId)) return NextResponse.json({ error: 'Invalid student.' }, { status: 400 });
    const marks = await sql`
      SELECT p.id AS student_id, p.full_name, p.school, m.part1_score::float8 AS part1_score, m.part2_score::float8 AS part2_score
      FROM profiles p JOIN users u ON u.id = p.id
      LEFT JOIN paper_marks m ON m.student_id = p.id AND m.paper_id = ${paper.id}
      WHERE p.role = 'student' AND p.is_student = true
        AND (${studentId}::uuid IS NULL OR p.id = ${studentId}::uuid)
        AND (p.full_name ILIKE ${pattern} OR p.school ILIKE ${pattern} OR u.email ILIKE ${pattern} OR p.phone ILIKE ${pattern})
      ORDER BY p.full_name, p.id LIMIT 100
    `;
    return NextResponse.json({ paper, marks });
  } catch (error) {
    console.error('Marks lookup failed:', error);
    return NextResponse.json({ error: 'Unable to load marks.' }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) return NextResponse.json({ error: 'Sign in to save marks.' }, { status: 401 });
    if (profile.role !== 'teacher') return NextResponse.json({ error: 'Teacher access required.' }, { status: 403 });
    if (!isUuid(params.id)) return NextResponse.json({ error: 'Invalid paper.' }, { status: 400 });
    const body = await req.json();
    if (!isUuid(body?.student_id)) return NextResponse.json({ error: 'Invalid student.' }, { status: 400 });
    const [paper] = await sql`SELECT *, part1_max::float8 AS part1_max, part2_max::float8 AS part2_max FROM progress_papers WHERE id = ${params.id} AND teacher_id = ${profile.id}`;
    if (!paper) return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
    for (const [key, maximum] of [['part1_score', paper.part1_max], ['part2_score', paper.part2_max]] as const) {
      const score = body[key];
      if (score !== null && (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > maximum)) {
        return NextResponse.json({ error: `Enter a mark between 0 and ${maximum} for ${key === 'part1_score' ? 'Part I' : 'Part II'}, or leave it blank.` }, { status: 400 });
      }
    }
    const [student] = await sql`SELECT id FROM profiles WHERE id = ${body.student_id} AND role = 'student' AND is_student = true`;
    if (!student) return NextResponse.json({ error: 'Marks can only be entered for accounts labelled is_student.' }, { status: 400 });
    if (body.part1_score === null && body.part2_score === null) {
      await sql`DELETE FROM paper_marks WHERE paper_id = ${paper.id} AND student_id = ${student.id}`;
      return NextResponse.json({ mark: null });
    }
    const [mark] = await sql`
      INSERT INTO paper_marks (paper_id, student_id, part1_score, part2_score)
      VALUES (${paper.id}, ${student.id}, ${body.part1_score}, ${body.part2_score})
      ON CONFLICT (paper_id, student_id) DO UPDATE SET part1_score = EXCLUDED.part1_score,
        part2_score = EXCLUDED.part2_score, updated_at = now() RETURNING *
    `;
    return NextResponse.json({ mark });
  } catch (error) {
    if ((error as { code?: string }).code === 'P0001') {
      return NextResponse.json({ error: 'A mark cannot exceed its paper part maximum. Refresh and try again.' }, { status: 400 });
    }
    console.error('Saving marks failed:', error);
    return NextResponse.json({ error: 'Unable to save these marks.' }, { status: 500 });
  }
}
