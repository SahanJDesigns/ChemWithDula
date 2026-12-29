import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) return NextResponse.json({ error: 'Sign in to view students.' }, { status: 401 });
    if (profile.role !== 'teacher')
      return NextResponse.json({ error: 'Teacher access required.' }, { status: 403 });
    const searchParams = new URL(req.url).searchParams;
    const search = searchParams.get('q')?.trim().slice(0, 200) || '';
    const groupId = searchParams.get('group_id');
    const pattern = `%${search}%`;
    const students = await sql`
      SELECT u.id, u.email, u.full_name, u.role, u.phone, u.school, u.avatar_url, u.created_at,
        EXISTS (SELECT 1 FROM student_group_members gm JOIN student_groups g ON g.id = gm.group_id
          WHERE gm.student_id = u.id AND g.teacher_id = ${profile.id}) AS has_groups,
        COALESCE((SELECT json_agg(json_build_object('id', g.id, 'name', g.name) ORDER BY g.name)
          FROM student_group_members gm JOIN student_groups g ON g.id = gm.group_id
          WHERE gm.student_id = u.id AND g.teacher_id = ${profile.id}), '[]'::json) AS groups
      FROM users u WHERE u.role = 'student' AND
        (u.full_name ILIKE ${pattern} OR u.school ILIKE ${pattern} OR u.email ILIKE ${pattern} OR u.phone ILIKE ${pattern})
        AND (${groupId}::text IS NULL OR EXISTS (SELECT 1 FROM student_group_members gm JOIN student_groups g ON g.id = gm.group_id
          WHERE gm.student_id = u.id AND g.id::text = ${groupId} AND g.teacher_id = ${profile.id}))
      ORDER BY u.full_name, u.id LIMIT 100
    `;
    return NextResponse.json({ students });
  } catch (error) {
    console.error('Student search failed:', error);
    return NextResponse.json({ error: 'Unable to load students.' }, { status: 500 });
  }
}
