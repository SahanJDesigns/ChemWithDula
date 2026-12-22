import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getAuthUser } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const authUser = await getAuthUser();
    if (!authUser) {
      return NextResponse.json({ user: null, profile: null });
    }

    const [profile] = await sql`
      SELECT p.*, u.email FROM profiles p JOIN users u ON u.id = p.id
      WHERE p.id = ${authUser.id}
      LIMIT 1;
    `;

    return NextResponse.json({
      user: profile ? { id: profile.id, email: profile.email } : null,
      profile: profile || null,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Session error';
    return NextResponse.json({ error: msg, user: null, profile: null }, { status: 500 });
  }
}
