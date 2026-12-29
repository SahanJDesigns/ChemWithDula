import { NextResponse } from 'next/server';
export function retiredExamApi() {
  return NextResponse.json(
    { error: 'This exam API was retired. Use the group paper workspace.' },
    { status: 410 }
  );
}
