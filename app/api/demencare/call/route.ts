import { NextRequest, NextResponse } from 'next/server';
import { RtcRole, RtcTokenBuilder } from 'agora-token';
import { answerCall, endCall, requestCall } from '@/lib/demencare/engine';
import { getState } from '@/lib/demencare/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const CAREGIVER_UID = 50005;

// { action: 'request', contact? } | { action: 'answer' } | { action: 'decline' } | { action: 'hangup' }
// 'answer' returns RTC credentials so the caregiver's phone joins the person's channel.
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { action?: string; contact?: string };
  const s = getState();
  switch (body.action) {
    case 'request':
      return NextResponse.json(await requestCall(body.contact ?? s.contacts[0].id));
    case 'answer': {
      const channel = s.agent?.channel;
      const appId = process.env.NEXT_PUBLIC_AGORA_APP_ID;
      const cert = process.env.NEXT_AGORA_APP_CERTIFICATE;
      if (!channel || !appId || !cert) {
        return NextResponse.json({ error: 'No active DemenCare session on the device.' }, { status: 409 });
      }
      const ok = await answerCall();
      if (!ok) return NextResponse.json({ error: 'No ringing call.' }, { status: 409 });
      const expire = Math.floor(Date.now() / 1000) + 3600;
      const token = RtcTokenBuilder.buildTokenWithRtm(
        appId,
        cert,
        channel,
        String(CAREGIVER_UID),
        RtcRole.PUBLISHER,
        expire,
        expire,
      );
      return NextResponse.json({ appId, channel, token, uid: CAREGIVER_UID });
    }
    case 'decline':
      return NextResponse.json({ ok: await endCall('declined') });
    case 'hangup':
      return NextResponse.json({ ok: await endCall('caregiver') });
    default:
      return NextResponse.json({ error: 'unknown action' }, { status: 400 });
  }
}
