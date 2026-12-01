import { NextRequest, NextResponse } from 'next/server';
import { RtcRole, RtcTokenBuilder } from 'agora-token';
import { startDemenCareAgent, stopAgent } from '@/lib/demencare/agent';
import { ensureScheduler } from '@/lib/demencare/engine';
import { getState, homeScreen, log, setScreen } from '@/lib/demencare/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const DEVICE_UID = 7001;

// On-device voice: the Mosaico joins the Agora RTC channel itself (RTSA),
// publishing its mic and playing the agent on its speaker.
// POST {"action":"start"} -> { appId, channel, token, uid, agent_id }
// POST {"action":"stop"}
export async function POST(request: NextRequest) {
  ensureScheduler();
  const body = (await request.json().catch(() => ({}))) as { action?: string };
  const appId = process.env.NEXT_PUBLIC_AGORA_APP_ID;
  const cert = process.env.NEXT_AGORA_APP_CERTIFICATE;
  if (!appId || !cert) return NextResponse.json({ error: 'Agora credentials missing' }, { status: 500 });

  if (body.action === 'stop') {
    await stopAgent();
    getState().agent = null;
    log('Device voice session stopped.');
    return NextResponse.json({ ok: true });
  }

  // Reuse the running device session if there is one.
  const s = getState();
  if (s.agent && s.agent.requesterUid === String(DEVICE_UID)) {
    await stopAgent();
  }
  const channel = `demencare-device-${Date.now()}`;
  const expire = Math.floor(Date.now() / 1000) + 4 * 3600;
  const token = RtcTokenBuilder.buildTokenWithRtm(appId, cert, channel, String(DEVICE_UID), RtcRole.PUBLISHER, expire, expire);
  try {
    const agentId = await startDemenCareAgent(channel, String(DEVICE_UID));
    setScreen(homeScreen());
    log('Device voice session started on the Mosaico (mic and speaker on device).');
    return NextResponse.json({ appId, channel, token, uid: DEVICE_UID, agent_id: agentId });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
