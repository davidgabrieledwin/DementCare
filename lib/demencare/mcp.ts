// Minimal MCP server (Streamable HTTP transport, JSON responses) exposing the
// DemenCare tools to the Agora Conversational AI agent.

import {
  callStatus,
  getPersonalFact,
  requestCall,
  respondReminder,
  todaySchedule,
} from './engine';
import { getState } from './store';

type Json = Record<string, unknown>;

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Json;
}

function topics(): string[] {
  return getState().facts.map((f) => f.topic);
}

function toolList() {
  const contacts = getState().contacts.map((c) => c.id);
  return [
    {
      name: 'get_personal_fact',
      description:
        'Look up an approved personal fact about her family, visits, plans or day. Always call this before answering such questions. Returns the value with who updated it and a status (confirmed, stale, missing, conflicting). Only state the value when status is confirmed.',
      inputSchema: {
        type: 'object',
        properties: {
          topic: {
            type: 'string',
            description: `One of: ${topics().join(', ')}. Use the closest match (daughter_visit for questions about Aisyah coming).`,
          },
        },
        required: ['topic'],
      },
    },
    {
      name: 'get_today_schedule',
      description:
        "Today's date, time, reminders with their latest status, and confirmed plans. Use for orientation questions (what day is it, have I eaten, what is next). A reminder status is not proof that medicine was taken.",
      inputSchema: { type: 'object', properties: {} },
    },
    {
      name: 'record_reminder_response',
      description:
        'Record her answer to the current reminder: done (dah, sudah, okay), later (nanti), or help.',
      inputSchema: {
        type: 'object',
        properties: {
          response: { type: 'string', enum: ['done', 'later', 'help'] },
        },
        required: ['response'],
      },
    },
    {
      name: 'request_caregiver_call',
      description:
        'Start a voice call to a trusted family member. Only call this after she clearly agrees to the call.',
      inputSchema: {
        type: 'object',
        properties: {
          contact: { type: 'string', enum: contacts, description: 'Who to call.' },
        },
        required: ['contact'],
      },
    },
    {
      name: 'get_call_status',
      description:
        'Current caregiver call status: ringing, connected, unanswered, declined, ended or none. Never say someone answered unless this says connected.',
      inputSchema: { type: 'object', properties: {} },
    },
  ];
}

async function callTool(name: string, args: Json): Promise<Json> {
  switch (name) {
    case 'get_personal_fact':
      return getPersonalFact(String(args.topic ?? ''));
    case 'get_today_schedule':
      return todaySchedule();
    case 'record_reminder_response': {
      const r = String(args.response ?? 'done');
      const response = r === 'later' || r === 'help' ? r : 'done';
      const ev = await respondReminder(response, 'voice', undefined, { speakBack: false });
      return ev
        ? { saved: true, reminder: ev.title, status: ev.response }
        : { saved: false, note: 'There is no open reminder right now.' };
    }
    case 'request_caregiver_call':
      return requestCall(String(args.contact ?? getState().contacts[0].id));
    case 'get_call_status':
      return callStatus();
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export async function handleMcp(req: JsonRpcRequest): Promise<Json | null> {
  const id = req.id ?? null;
  const ok = (result: Json) => ({ jsonrpc: '2.0', id, result });
  const err = (code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });

  // Notifications (no id) get no response body.
  if (req.id === undefined) return null;

  switch (req.method) {
    case 'initialize':
      return ok({
        protocolVersion: (req.params?.protocolVersion as string) ?? '2025-03-26',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'demencare', version: '0.1.0' },
      });
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: toolList() });
    case 'tools/call': {
      const name = String(req.params?.name ?? '');
      const args = (req.params?.arguments as Json) ?? {};
      try {
        const result = await callTool(name, args);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], isError: false });
      } catch (e) {
        return ok({
          content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }],
          isError: true,
        });
      }
    }
    default:
      return err(-32601, `Method not found: ${req.method}`);
  }
}
