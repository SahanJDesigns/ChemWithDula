import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';
import { isUuid } from '@/lib/progress';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) return NextResponse.json({ error: 'Sign in to manage students.' }, { status: 401 });
    if (profile.role !== 'teacher') return NextResponse.json({ error: 'Teacher access required.' }, { status: 403 });
    if (!isUuid(params.id)) return NextResponse.json({ error: 'Invalid student.' }, { status: 400 });
    const body = await req.json();
    if (typeof body?.is_student !== 'boolean' || Object.keys(body).some(key => key !== 'is_student')) {
      return NextResponse.json({ error: 'Provide the is_student flag only.' }, { status: 400 });
    }
    const [student] = await sql`
      UPDATE profiles SET is_student = ${body.is_student} WHERE id = ${params.id} AND role = 'student' RETURNING *
    `;
    if (!student) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    return NextResponse.json({ student });
  } catch (error) {
    console.error('Student update failed:', error);
    return NextResponse.json({ error: 'Unable to update student status.' }, { status: 500 });
  }
}
