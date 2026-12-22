import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';
import { isUuid, validatePaper } from '@/lib/progress';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) return NextResponse.json({ error: 'Sign in to edit papers.' }, { status: 401 });
    if (profile.role !== 'teacher') return NextResponse.json({ error: 'Teacher access required.' }, { status: 403 });
    if (!isUuid(params.id)) return NextResponse.json({ error: 'Invalid paper.' }, { status: 400 });
    const body = await req.json();
    const error = validatePaper(body || {});
    if (error) return NextResponse.json({ error }, { status: 400 });
    const [paper] = await sql`
      UPDATE progress_papers SET title = ${body.title.trim()}, paper_date = ${body.paper_date},
        part1_max = ${body.part1_max}, part2_max = ${body.part2_max}
      WHERE id = ${params.id} AND teacher_id = ${profile.id}
      RETURNING *, part1_max::float8 AS part1_max, part2_max::float8 AS part2_max
    `;
    if (!paper) return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
    return NextResponse.json({ paper });
  } catch (error) {
    if ((error as { code?: string }).code === 'P0001') {
      return NextResponse.json({ error: 'Maximum marks cannot be lower than marks already recorded.' }, { status: 400 });
    }
    console.error('Paper update failed:', error);
    return NextResponse.json({ error: 'Unable to update this paper.' }, { status: 500 });
  }
}
