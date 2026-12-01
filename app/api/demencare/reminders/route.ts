import { NextRequest, NextResponse } from 'next/server';
import { ensureScheduler, fireReminder, respondReminder } from '@/lib/demencare/engine';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// { action: 'fire', reminder_id }  -> deliver a reminder now (demo / caregiver)
// { action: 'respond', response: 'done'|'later'|'help', event_id?, channel? }
export async function POST(request: NextRequest) {
  ensureScheduler();
  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    reminder_id?: string;
    response?: 'done' | 'later' | 'help';
    event_id?: string;
    channel?: 'touch' | 'portal';
  };
  if (body.action === 'fire' && body.reminder_id) {
    const ev = await fireReminder(body.reminder_id, 'portal');
    return NextResponse.json({ ok: Boolean(ev), event: ev }, { status: ev ? 200 : 404 });
  }
  if (body.action === 'respond' && body.response) {
    const ev = await respondReminder(body.response, body.channel ?? 'touch', body.event_id);
    return NextResponse.json({ ok: Boolean(ev), event: ev }, { status: ev ? 200 : 404 });
  }
  return NextResponse.json({ error: 'unknown action' }, { status: 400 });
}
