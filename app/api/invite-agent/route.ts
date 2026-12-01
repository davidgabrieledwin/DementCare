import { NextRequest, NextResponse } from 'next/server';
import { ClientStartRequest, AgentResponse } from '@/types/conversation';
import { startDemenCareAgent } from '@/lib/demencare/agent';
import { ensureScheduler } from '@/lib/demencare/engine';
import { homeScreen, setScreen } from '@/lib/demencare/store';

export const runtime = 'nodejs';

// Starts the DemenCare voice agent for the person's device session.
// Prompt, tools (MCP), VAD, STT/LLM/TTS live in lib/demencare/agent.ts.
export async function POST(request: NextRequest) {
  try {
    ensureScheduler();
    const body: ClientStartRequest = await request.json();
    const { requester_id, channel_name } = body;

    if (!channel_name || !requester_id) {
      return NextResponse.json(
        { error: 'channel_name and requester_id are required' },
        { status: 400 },
      );
    }

    const agentId = await startDemenCareAgent(channel_name, requester_id);
    setScreen(homeScreen());

    return NextResponse.json({
      agent_id: agentId,
      create_ts: Math.floor(Date.now() / 1000),
      state: 'RUNNING',
    } as AgentResponse);
  } catch (error) {
    console.error('Error starting conversation:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Failed to start conversation',
      },
      { status: 500 },
    );
  }
}
