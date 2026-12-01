import { NextRequest, NextResponse } from 'next/server';
import { handleMcp } from '@/lib/demencare/mcp';
import { ensureScheduler } from '@/lib/demencare/engine';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// MCP server (Streamable HTTP, JSON responses) used by the Agora agent.
// Optional shared secret: set DEMENCARE_MCP_TOKEN and the agent sends it.
function authorised(request: NextRequest): boolean {
  const expected = process.env.DEMENCARE_MCP_TOKEN;
  return !expected || request.headers.get('x-demencare-token') === expected;
}

export async function POST(request: NextRequest) {
  ensureScheduler();
  console.log(`[mcp] ${request.method} accept=${request.headers.get('accept')}`);
  if (!authorised(request)) {
    return NextResponse.json({ error: 'unauthorised' }, { status: 401 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
      { status: 400 },
    );
  }
  const batch = Array.isArray(body) ? body : [body];
  const results = (
    await Promise.all(batch.map((m) => handleMcp(m as Parameters<typeof handleMcp>[0])))
  ).filter((r) => r !== null);
  if (results.length === 0) return new NextResponse(null, { status: 202 });
  const payload = Array.isArray(body) ? results : results[0];
  // Streamable HTTP: answer as a one-event SSE stream when the client accepts it
  // (what FastMCP-style servers do by default); plain JSON otherwise.
  if ((request.headers.get('accept') ?? '').includes('text/event-stream')) {
    return new NextResponse(`event: message\ndata: ${JSON.stringify(payload)}\n\n`, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
    });
  }
  return NextResponse.json(payload);
}

export async function GET() {
  // No server-initiated stream; clients use POST only.
  return new NextResponse('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
}
