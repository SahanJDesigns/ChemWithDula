import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) return NextResponse.json({ error: 'Sign in to view students.' }, { status: 401 });
    if (profile.role !== 'teacher') return NextResponse.json({ error: 'Teacher access required.' }, { status: 403 });
    const search = new URL(req.url).searchParams.get('q')?.trim().slice(0, 200) || '';
    const pattern = `%${search}%`;
    const students = await sql`
      SELECT p.*, u.email FROM profiles p JOIN users u ON u.id = p.id
      WHERE p.role = 'student' AND
        (p.full_name ILIKE ${pattern} OR p.school ILIKE ${pattern} OR u.email ILIKE ${pattern} OR p.phone ILIKE ${pattern})
      ORDER BY p.full_name, p.id LIMIT 100
    `;
    return NextResponse.json({ students });
  } catch (error) {
    console.error('Student search failed:', error);
    return NextResponse.json({ error: 'Unable to load students.' }, { status: 500 });
  }
}
