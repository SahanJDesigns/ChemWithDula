import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';
import { isUuid } from '@/lib/progress';

async function change(req: Request, id: string, remove: boolean) {
  try {
    const user = await getCurrentProfile();
    if (!user) return NextResponse.json({ error: 'Sign in to manage groups.' }, { status: 401 });
    if (user.role !== 'teacher')
      return NextResponse.json({ error: 'Teacher access required.' }, { status: 403 });
    if (!isUuid(id)) return NextResponse.json({ error: 'Invalid group.' }, { status: 400 });
    let rows;
    if (remove) {
      rows =
        await sql`DELETE FROM student_groups WHERE id = ${id} AND teacher_id = ${user.id} RETURNING id`;
    } else {
      const body = await req.json();
      if (typeof body?.name !== 'string' || !body.name.trim() || body.name.trim().length > 100) {
        return NextResponse.json(
          { error: 'Enter a group name of up to 100 characters.' },
          { status: 400 }
        );
      }
      rows =
        await sql`UPDATE student_groups SET name = ${body.name.trim()} WHERE id = ${id} AND teacher_id = ${user.id} RETURNING *`;
    }
    if (!rows.length) return NextResponse.json({ error: 'Group not found.' }, { status: 404 });
    return NextResponse.json(remove ? { success: true } : { group: rows[0] });
  } catch (error) {
    if ((error as { code?: string }).code === '23505')
      return NextResponse.json(
        { error: 'You already have a group with that name.' },
        { status: 409 }
      );
    console.error('Group update failed:', error);
    return NextResponse.json({ error: 'Unable to update group.' }, { status: 500 });
  }
}
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  return change(req, params.id, false);
}
export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  return change(req, params.id, true);
}
