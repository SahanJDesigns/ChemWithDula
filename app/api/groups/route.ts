import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await getCurrentProfile();
    if (!user) return NextResponse.json({ error: 'Sign in to view groups.' }, { status: 401 });
    const groups =
      user.role === 'teacher'
        ? await sql`
      SELECT g.*, (SELECT count(*)::int FROM student_group_members m WHERE m.group_id = g.id) AS student_count,
        (SELECT count(*)::int FROM paper_groups pg WHERE pg.group_id=g.id) AS paper_count
      FROM student_groups g WHERE g.teacher_id = ${user.id} ORDER BY g.name, g.id
    `
        : await sql`
      SELECT g.id,g.name,g.teacher_id,g.created_at,u.full_name AS teacher_name,
        (SELECT count(*)::int FROM paper_groups pg JOIN papers p ON p.id=pg.paper_id WHERE pg.group_id=g.id AND p.is_published) AS paper_count,
        (SELECT count(*)::int FROM paper_groups pg JOIN papers p ON p.id=pg.paper_id WHERE pg.group_id=g.id AND p.is_published AND (p.part1_max>0 AND p.delivery_mode='online' OR p.part2_max>0 AND p.part2_delivery_mode='online')) AS online_count,
        (SELECT count(*)::int FROM paper_groups pg JOIN papers p ON p.id=pg.paper_id WHERE pg.group_id=g.id AND p.is_published AND (p.part1_max>0 AND p.delivery_mode='physical' OR p.part2_max>0 AND p.part2_delivery_mode='physical')) AS physical_count
      FROM student_groups g JOIN users u ON u.id=g.teacher_id
      JOIN student_group_members m ON m.group_id=g.id WHERE m.student_id=${user.id} ORDER BY g.name,g.id
    `;
    return NextResponse.json({ groups });
  } catch (error) {
    console.error('Group list failed:', error);
    return NextResponse.json({ error: 'Unable to load groups.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentProfile();
    if (!user) return NextResponse.json({ error: 'Sign in to create groups.' }, { status: 401 });
    if (user.role !== 'teacher')
      return NextResponse.json({ error: 'Teacher access required.' }, { status: 403 });
    const body = await req.json();
    if (typeof body?.name !== 'string' || !body.name.trim() || body.name.trim().length > 100) {
      return NextResponse.json(
        { error: 'Enter a group name of up to 100 characters.' },
        { status: 400 }
      );
    }
    const [group] =
      await sql`INSERT INTO student_groups (teacher_id, name) VALUES (${user.id}, ${body.name.trim()}) RETURNING *`;
    return NextResponse.json({ group: { ...group, student_count: 0 } }, { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === '23505')
      return NextResponse.json(
        { error: 'You already have a group with that name.' },
        { status: 409 }
      );
    console.error('Group creation failed:', error);
    return NextResponse.json({ error: 'Unable to create group.' }, { status: 500 });
  }
}
