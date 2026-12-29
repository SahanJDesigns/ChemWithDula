import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
export async function GET() {
  return NextResponse.json(
    { error: 'Progress is now available inside each group workspace.' },
    { status: 410 }
  );
}
