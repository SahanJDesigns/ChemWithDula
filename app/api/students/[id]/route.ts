import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';
import { isUuid } from '@/lib/progress';
import { GroupAccessError, parseGroupIds, requireOwnedGroups } from '@/lib/groups-server';

export const dynamic = 'force-dynamic';
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const user = await getCurrentProfile();
    if (!user) return NextResponse.json({ error: 'Sign in to view students.' }, { status: 401 });
    if (user.role !== 'teacher')
      return NextResponse.json({ error: 'Teacher access required.' }, { status: 403 });
    if (!isUuid(params.id))
      return NextResponse.json({ error: 'Invalid student.' }, { status: 400 });
    const [student] = await sql`SELECT u.id,u.full_name,u.school,u.email,u.phone,u.avatar_url,
      coalesce((SELECT json_agg(json_build_object('id',g.id,'name',g.name) ORDER BY g.name)
        FROM student_groups g JOIN student_group_members gm ON gm.group_id=g.id
        WHERE gm.student_id=u.id AND g.teacher_id=${user.id}),'[]'::json) AS groups
      FROM users u WHERE u.id=${params.id} AND u.role='student'`;
    if (!student) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    return NextResponse.json({ student });
  } catch (error) {
    console.error('Student lookup failed:', error);
    return NextResponse.json({ error: 'Unable to load student.' }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const profile = await getCurrentProfile();
    if (!profile)
      return NextResponse.json({ error: 'Sign in to manage students.' }, { status: 401 });
    if (profile.role !== 'teacher')
      return NextResponse.json({ error: 'Teacher access required.' }, { status: 403 });
    if (!isUuid(params.id))
      return NextResponse.json({ error: 'Invalid student.' }, { status: 400 });
    const body = await req.json();
    if (!body || Object.keys(body).some((key) => key !== 'group_ids')) {
      return NextResponse.json(
        { error: 'Provide student group assignments only.' },
        { status: 400 }
      );
    }
    const ids = parseGroupIds(body.group_ids);
    await requireOwnedGroups(profile.id, ids);
    const [student] = await sql`
      SELECT id, email, full_name, role, phone, school, avatar_url, created_at
      FROM users WHERE id = ${params.id} AND role = 'student'
    `;
    if (!student) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    await sql.transaction([
      sql`SELECT id FROM users WHERE id = ${params.id} FOR UPDATE`,
      sql`DELETE FROM student_group_members gm USING student_groups g
        WHERE gm.group_id = g.id AND g.teacher_id = ${profile.id} AND gm.student_id = ${params.id}`,
      sql`INSERT INTO student_group_members (group_id, student_id)
        SELECT id, ${params.id}::uuid FROM student_groups WHERE teacher_id = ${profile.id} AND id = ANY(${ids}::uuid[])
        ON CONFLICT DO NOTHING`,
    ]);
    const groups =
      await sql`SELECT id, name FROM student_groups WHERE teacher_id = ${profile.id} AND id = ANY(${ids}::uuid[]) ORDER BY name`;
    return NextResponse.json({ student: { ...student, has_groups: groups.length > 0, groups } });
  } catch (error) {
    if (error instanceof GroupAccessError)
      return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Student update failed:', error);
    return NextResponse.json({ error: 'Unable to update student status.' }, { status: 500 });
  }
}
