import { NextResponse } from 'next/server';
import { agentSessionInfo, agentSessionStatus } from '@/lib/demencare/agent';
import { getState, toolsEnabled } from '@/lib/demencare/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Diagnostics: SDK status plus Agora's session info for the running agent.
export async function GET() {
  return NextResponse.json({
    toolsEnabled: toolsEnabled(),
    agent: getState().agent,
    sdkStatus: agentSessionStatus(),
    info: await agentSessionInfo(),
  });
}
