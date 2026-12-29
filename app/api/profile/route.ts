import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCurrentProfile } from '@/lib/profile-server';
import { AUTH_COOKIE_NAME, signToken } from '@/lib/auth-server';

export async function PATCH(req: Request) {
  try {
    const profile = await getCurrentProfile();
    if (!profile)
      return NextResponse.json({ error: 'Sign in to edit your profile.' }, { status: 401 });
    const body = await req.json();
    const { full_name, phone, school, email } = body || {};
    if (
      typeof full_name !== 'string' ||
      !full_name.trim() ||
      full_name.trim().length > 200 ||
      typeof phone !== 'string' ||
      phone.trim().length > 40 ||
      typeof school !== 'string' ||
      school.trim().length > 200 ||
      typeof email !== 'string' ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      return NextResponse.json(
        { error: 'Enter a valid name, email, phone number, and school.' },
        { status: 400 }
      );
    }
    if (Object.keys(body).some((key) => !['full_name', 'phone', 'school', 'email'].includes(key))) {
      return NextResponse.json(
        { error: 'Only your personal details can be edited here.' },
        { status: 400 }
      );
    }
    const cleanEmail = email.trim().toLowerCase();
    const [updated] = await sql`
      UPDATE users SET email = ${cleanEmail}, full_name = ${full_name.trim()},
        phone = ${phone.trim()}, school = ${school.trim()}
      WHERE id = ${profile.id}
      RETURNING id, email, full_name, role, phone, school, avatar_url, is_student, created_at
    `;
    const token = await signToken({
      id: profile.id,
      email: cleanEmail,
      role: profile.role,
      full_name: full_name.trim(),
    });
    const response = NextResponse.json({
      profile: { ...updated, has_groups: profile.has_groups },
      user: { id: profile.id, email: cleanEmail },
    });
    response.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    });
    return response;
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      return NextResponse.json({ error: 'This email address is already in use.' }, { status: 409 });
    }
    console.error('Profile update failed:', error);
    return NextResponse.json({ error: 'Unable to save your profile.' }, { status: 500 });
  }
}
