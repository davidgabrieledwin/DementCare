import { NextResponse } from 'next/server';
import { snapshot } from '@/lib/demencare/store';
import { ensureScheduler } from '@/lib/demencare/engine';
import { agentSessionStatus } from '@/lib/demencare/agent';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  ensureScheduler();
  return NextResponse.json({ ...snapshot(), agentSessionStatus: agentSessionStatus() }, { headers: { 'Cache-Control': 'no-store' } });
}
