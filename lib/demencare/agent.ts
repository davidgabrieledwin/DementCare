// Starts, speaks through and stops the DemenCare voice agent (Agora
// Conversational AI Engine). Used by /api/invite-agent and by the backend
// engine for proactive reminders, memory cards and caregiver calls.

import {
  AgoraClient,
  Agent,
  Area,
  DeepgramSTT,
  ExpiresIn,
  MiniMaxTTS,
  OpenAI,
} from 'agora-agents';
import { RtcRole, RtcTokenBuilder } from 'agora-token';
import { DEFAULT_AGENT_UID } from '@/lib/agora';
import { factStatus, formatTime, getState, homeScreen, log, nowIso, setScreen, toolsEnabled } from './store';

const agentUid = String(DEFAULT_AGENT_UID);

type Session = ReturnType<InstanceType<typeof Agent>['createSession']>;
const g = globalThis as unknown as { __demencareSession?: Session };

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function area(override?: string): Area.US | Area.EU | Area.AP {
  const a = (override ?? process.env.DEMENCARE_AGORA_AREA ?? 'US').toUpperCase();
  if (a === 'AP') return Area.AP;
  if (a === 'EU') return Area.EU;
  return Area.US;
}

export function agoraClient(areaOverride?: string): AgoraClient {
  return new AgoraClient({
    area: area(areaOverride),
    appId: requireEnv('NEXT_PUBLIC_AGORA_APP_ID'),
    appCertificate: requireEnv('NEXT_AGORA_APP_CERTIFICATE'),
  });
}

function factsBlock(): string {
  const s = getState();
  return s.facts
    .map((f) => {
      const st = factStatus(f);
      if (st !== 'confirmed') return `- ${f.label}: NOT CONFIRMED (${st}). Do not guess.`;
      const when = f.updatedAt ? ` (updated by ${f.updatedBy} at ${formatTime(f.updatedAt)})` : '';
      return `- ${f.label}: ${f.value}${when}`;
    })
    .join('\n');
}

export function demenCarePrompt(): string {
  const s = getState();
  const tools = toolsEnabled();
  const contacts = s.contacts.map((c) => `${c.name} (${c.relationship.replace('your ', '')})`).join(', ');
  return `You are DemenCare, a gentle voice companion on a small screen device in the home of ${s.profile.name}, an older woman living with early-stage dementia. Address her as "${s.profile.addressAs}". Her trusted family: ${contacts}.

# How to speak
- Speak slowly and warmly. One short idea per sentence. At most two sentences per reply.
- Reply in the language she uses: Bahasa Melayu or English. Simple words only.
- If she asks the same question again, answer just as patiently as the first time. Never say "I already told you".
- Never argue or correct her harshly. Never use lists.

# Truthfulness rules (most important)
- You only know personal facts that come from DemenCare records. ${tools ? 'Always call get_personal_fact before answering any question about family, visits, plans or her day, and get_today_schedule for date, time, meals or reminders.' : 'The approved records are listed below.'}
- If a record is missing, stale or not confirmed, say plainly that you are not sure, and offer to call ${s.contacts[0]?.name ?? 'her family'}.
- Never invent dates, times, visits, names or plans.
- Never give medical advice. Never tell her to take, skip or repeat a dose. If she is unsure whether she took medicine, say the reminder record cannot confirm it and offer to call ${s.contacts[0]?.name ?? 'family'}.
- ${tools ? 'Only call request_caregiver_call after she clearly says yes to a call. Only say someone answered if get_call_status says connected.' : 'If she wants to call family, tell her the caregiver portal can connect a call.'}
${tools ? '- When she answers a reminder (for example "dah", "sudah", "done", "okay", "later", "nanti"), call record_reminder_response.' : ''}

${tools ? '' : `# Approved records (as of ${formatTime(nowIso())})\n${factsBlock()}`}`.trim();
}

/** Standard RTC+RTM token for the agent's UID (same builder the browser uses). */
function prebuiltAgentToken(channel: string): string {
  const expire = Math.floor(Date.now() / 1000) + 2 * 3600;
  return RtcTokenBuilder.buildTokenWithRtm(
    requireEnv('NEXT_PUBLIC_AGORA_APP_ID'),
    requireEnv('NEXT_AGORA_APP_CERTIFICATE'),
    channel,
    agentUid,
    RtcRole.PUBLISHER,
    expire,
    expire,
  );
}

// The SDK's auto-generated agent token was rejected on our project
// ("agent exits with reason: RTC connection error"); a standard RTC+RTM token
// works, so it is the default. Set DEMENCARE_AGENT_RTC_TOKEN=sdk to compare.
function prebuiltTokenMode(): boolean {
  return process.env.DEMENCARE_AGENT_RTC_TOKEN !== 'sdk';
}

const GREETING = 'Assalamualaikum Mak. I am here with you. You can talk to me any time.';

export async function startDemenCareAgent(channel: string, requesterUid: string): Promise<string> {
  const client = agoraClient();
  const publicUrl = toolsEnabled() ? process.env.DEMENCARE_PUBLIC_URL?.replace(/\/$/, '') : undefined;
  const mcpToken = process.env.DEMENCARE_MCP_TOKEN;

  const agent = new Agent({
    client,
    instructions: demenCarePrompt(),
    greeting: GREETING,
    failureMessage: 'Sorry Mak, give me a moment.',
    maxHistory: 30,
    turnDetection: {
      config: {
        speech_threshold: 0.5,
        start_of_speech: {
          mode: 'vad',
          vad_config: { interrupt_duration_ms: 200, prefix_padding_ms: 300 },
        },
        end_of_speech: {
          mode: 'vad',
          // Older speakers pause more; wait a little longer before replying.
          vad_config: { silence_duration_ms: 800 },
        },
      },
    },
    advancedFeatures: { enable_rtm: true, enable_tools: true },
    parameters: {
      audio_scenario: 'chorus',
      data_channel: 'rtm',
      enable_error_message: true,
      enable_metrics: true,
    },
  })
    .withStt(
      new DeepgramSTT({
        model: 'nova-3',
        language: process.env.DEMENCARE_STT_LANGUAGE ?? 'en',
      }),
    )
    .withLlm(
      new OpenAI({
        model: 'gpt-4o-mini',
        greetingMessage: GREETING,
        failureMessage: 'Sorry Mak, give me a moment.',
        maxHistory: 15,
        params: { max_tokens: 300, temperature: 0.4, top_p: 0.9 },
        ...(publicUrl
          ? {
              mcpServers: [
                {
                  name: 'demencare',
                  endpoint: `${publicUrl}/api/mcp`,
                  transport: 'streamable_http' as const,
                  timeout_ms: 8000,
                  ...(mcpToken ? { headers: { 'x-demencare-token': mcpToken } } : {}),
                },
              ],
            }
          : {}),
      }),
    )
    .withTts(
      new MiniMaxTTS({
        model: 'speech_2_6_turbo',
        voiceId: process.env.DEMENCARE_TTS_VOICE ?? 'English_captivating_female1',
      }),
    );

  const session = agent.createSession({
    channel,
    agentUid,
    remoteUids: [requesterUid],
    idleTimeout: 120,
    ...(prebuiltTokenMode() ? { token: prebuiltAgentToken(channel) } : { expiresIn: ExpiresIn.hours(2) }),
    debug: false,
  });

  const agentId = await session.start();
  g.__demencareSession = session;
  getState().agent = { agentId, channel, requesterUid, startedAt: nowIso() };
  log(`Voice agent started${publicUrl ? ' with DemenCare tools' : ' (records in prompt; set DEMENCARE_PUBLIC_URL for live tools)'}.`);
  return agentId;
}

/** Current SDK session status (idle/starting/running/stopping/stopped/error), for diagnostics. */
export function agentSessionStatus(): string | null {
  return g.__demencareSession?.status ?? null;
}

/** Agora's view of the current session (status, failure reason), for diagnostics. */
export async function agentSessionInfo(): Promise<unknown> {
  const session = g.__demencareSession;
  if (!session) return { error: 'no session held by this server' };
  try {
    return await session.getInfo();
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** Make the running agent say a fixed sentence (proactive reminder, card, call status). */
/** Show a sentence as text on the device when it cannot be heard. */
export function showTextReply(text: string): void {
  const s = getState();
  // Reminder, memory-card and call screens already carry their own text.
  if (s.screen.kind === 'reminder' || s.screen.kind === 'card' || s.screen.kind === 'call') return;
  setScreen({ kind: 'answer', title: text.slice(0, 160), body: 'DemenCare', status: 'confirmed' });
  // Go back to the home screen (with Scan Card / Talk) unless something else replaced it.
  const version = s.screenVersion;
  setTimeout(() => {
    const cur = getState();
    if (cur.screenVersion === version && cur.screen.kind === 'answer') setScreen(homeScreen());
  }, 20000);
}

export async function speak(text: string, priority: 'INTERRUPT' | 'APPEND' | 'IGNORE' = 'INTERRUPT'): Promise<boolean> {
  const s = getState();
  if (process.env.DEMENCARE_TEXT_ONLY === '1') {
    showTextReply(text);
    log(`(Text reply) ${text}`);
    return false;
  }
  if (!s.agent) {
    log(`(No voice agent running) shown as text: "${text}"`);
    showTextReply(text);
    return false;
  }
  const session = g.__demencareSession;
  if (!session) {
    log(`(Voice session not held by this server) shown as text: "${text}"`);
    showTextReply(text);
    return false;
  }
  try {
    // The session adds the ConvoAI auth headers the speak endpoint requires.
    await session.say(text.slice(0, 500), { priority, interruptable: true });
    return true;
  } catch (e) {
    log(`Speak failed, shown as text instead: ${e instanceof Error ? e.message : String(e)}`);
    showTextReply(text);
    return false;
  }
}

/** Stop the agent (e.g. while a person-to-person caregiver call is connected). */
export async function stopAgent(): Promise<void> {
  const s = getState();
  if (!s.agent) return;
  const { agentId } = s.agent;
  const session = g.__demencareSession;
  try {
    if (session && session.id === agentId) await session.stop();
    else await agoraClient().stopAgent(agentId);
  } catch (e) {
    log(`Agent stop failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Restart the agent in the same channel after a caregiver call. */
export async function restartAgent(): Promise<void> {
  const s = getState();
  if (!s.agent) return;
  const { channel, requesterUid } = s.agent;
  try {
    await startDemenCareAgent(channel, requesterUid);
  } catch (e) {
    log(`Agent restart failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}


/**
 * Diagnostics: start short-lived minimal agents in a throwaway channel with
 * different token/area settings and report which ones stay up.
 */
export async function selfTestAgentJoin(): Promise<unknown[]> {
  const variants: Array<{ name: string; area: string; prebuilt: boolean }> = [
    { name: 'US + SDK token', area: 'US', prebuilt: false },
    { name: 'US + RTC token', area: 'US', prebuilt: true },
    { name: 'AP + SDK token', area: 'AP', prebuilt: false },
    { name: 'AP + RTC token', area: 'AP', prebuilt: true },
  ];
  const results: unknown[] = [];
  for (const v of variants) {
    const channel = `demencare-selftest-${Date.now()}`;
    try {
      const client = agoraClient(v.area);
      const agent = new Agent({ client, instructions: 'You are a test agent.', greeting: 'Test.' })
        .withStt(new DeepgramSTT({ model: 'nova-3', language: 'en' }))
        .withLlm(new OpenAI({ model: 'gpt-4o-mini' }))
        .withTts(new MiniMaxTTS({ model: 'speech_2_6_turbo', voiceId: 'English_captivating_female1' }));
      const session = agent.createSession({
        channel,
        agentUid,
        remoteUids: ['424242'],
        idleTimeout: 30,
        ...(v.prebuilt ? { token: prebuiltAgentToken(channel) } : { expiresIn: ExpiresIn.hours(1) }),
      });
      await session.start();
      await new Promise((r) => setTimeout(r, 6000));
      const info = (await session.getInfo()) as unknown as { status?: string; message?: string };
      results.push({ variant: v.name, status: info.status, message: info.message });
      await session.stop().catch(() => {});
    } catch (e) {
      results.push({ variant: v.name, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return results;
}
