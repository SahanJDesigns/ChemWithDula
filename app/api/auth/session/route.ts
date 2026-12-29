import { NextResponse } from 'next/server';
import { getCurrentProfile } from '@/lib/profile-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const profile = await getCurrentProfile();

    return NextResponse.json({
      user: profile ? { id: profile.id, email: profile.email } : null,
      profile: profile || null,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Session error';
    return NextResponse.json({ error: msg, user: null, profile: null }, { status: 500 });
  }
}
