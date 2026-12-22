import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';
import { validatePaper } from '@/lib/progress';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const profile = await getCurrentProfile();
    if (!profile) return NextResponse.json({ error: 'Sign in to view papers.' }, { status: 401 });
    if (profile.role !== 'teacher') return NextResponse.json({ error: 'Teacher access required.' }, { status: 403 });
    const papers = await sql`SELECT *, part1_max::float8 AS part1_max, part2_max::float8 AS part2_max FROM progress_papers WHERE teacher_id = ${profile.id} ORDER BY paper_date DESC, created_at DESC`;
    return NextResponse.json({ papers });
  } catch (error) {
    console.error('Paper list failed:', error);
    return NextResponse.json({ error: 'Unable to load papers.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) return NextResponse.json({ error: 'Sign in to create papers.' }, { status: 401 });
    if (profile.role !== 'teacher') return NextResponse.json({ error: 'Teacher access required.' }, { status: 403 });
    const body = await req.json();
    const error = validatePaper(body || {});
    if (error) return NextResponse.json({ error }, { status: 400 });
    const [paper] = await sql`
      INSERT INTO progress_papers (teacher_id, title, paper_date, part1_max, part2_max)
      VALUES (${profile.id}, ${body.title.trim()}, ${body.paper_date}, ${body.part1_max}, ${body.part2_max})
      RETURNING *, part1_max::float8 AS part1_max, part2_max::float8 AS part2_max
    `;
    return NextResponse.json({ paper }, { status: 201 });
  } catch (error) {
    console.error('Paper creation failed:', error);
    return NextResponse.json({ error: 'Unable to create this paper.' }, { status: 500 });
  }
}
