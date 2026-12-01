import { NextResponse } from 'next/server';
import { selfTestAgentJoin } from '@/lib/demencare/agent';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

// Diagnostics: GET /api/demencare/selftest starts four short test agents
// (US/AP area x SDK/RTC token) and reports which ones stay connected.
export async function GET() {
  return NextResponse.json({ results: await selfTestAgentJoin() });
}
