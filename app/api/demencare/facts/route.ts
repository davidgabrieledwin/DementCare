import { NextRequest, NextResponse } from 'next/server';
import { updateFact } from '@/lib/demencare/engine';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Caregiver edits an approved fact. An empty value marks it as missing.
export async function PATCH(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as {
    topic?: string;
    value?: string | null;
    updated_by?: string;
  };
  if (!body.topic) return NextResponse.json({ error: 'topic is required' }, { status: 400 });
  const ok = updateFact(body.topic, body.value ?? null, body.updated_by || 'Aisyah');
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}
