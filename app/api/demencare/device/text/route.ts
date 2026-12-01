import { NextRequest, NextResponse } from 'next/server';
import { showTextReply } from '@/lib/demencare/agent';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Text fallback: the agent's latest reply is shown on the device screen so
// Mak can read it if the audio does not work. Body: { text }
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { text?: string };
  if (!body.text || !body.text.trim()) return NextResponse.json({ error: 'text is required' }, { status: 400 });
  showTextReply(body.text.trim());
  return NextResponse.json({ ok: true });
}
