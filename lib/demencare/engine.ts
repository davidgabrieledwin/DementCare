// DemenCare behaviour: reminder engine, device events, agent tools and
// caregiver calls. Route handlers call into this module.

import { restartAgent, speak, stopAgent } from './agent';
import {
  factStatus,
  findContact,
  formatDate,
  formatTime,
  getState,
  homeScreen,
  localClock,
  log,
  nextId,
  nowIso,
  setListening,
  setScreen,
} from './store';
import type { DeviceEvent, ReminderEvent, ReminderResponse } from './types';

const REPROMPT_SECONDS = Number(process.env.DEMENCARE_REPROMPT_SECONDS ?? 600);
const NO_RESPONSE_SECONDS = Number(process.env.DEMENCARE_NO_RESPONSE_SECONDS ?? 120);
const CALL_RING_SECONDS = Number(process.env.DEMENCARE_CALL_RING_SECONDS ?? 30);

function backHomeSoon(ms = 15000): void {
  const version = getState().screenVersion;
  setTimeout(() => {
    const s = getState();
    // Only go home if nothing else changed the screen meanwhile.
    if (s.screenVersion === version && s.screen.kind !== 'reminder' && s.call?.state !== 'connected' && s.call?.state !== 'ringing') {
      setScreen(homeScreen());
    }
  }, ms);
}

// ---------------------------------------------------------------- reminders

export async function fireReminder(reminderId: string, reason: 'schedule' | 'portal'): Promise<ReminderEvent | null> {
  const s = getState();
  const r = s.reminders.find((x) => x.id === reminderId);
  if (!r) return null;
  const ev: ReminderEvent = {
    id: nextId('ev'),
    reminderId: r.id,
    title: r.title,
    firedAt: nowIso(),
    response: 'pending',
    responseChannel: null,
    respondedAt: null,
    repromptCount: 0,
    nextPromptAt: new Date(Date.now() + REPROMPT_SECONDS * 1000).toISOString(),
    noResponseAt: null,
  };
  s.events.unshift(ev);
  setScreen({
    kind: 'reminder',
    event_id: ev.id,
    title: r.title,
    body: r.prompt,
    buttons: ['done', 'later', 'help'],
  });
  setListening(true, 60);
  log(`Reminder "${r.title}" fired (${reason === 'portal' ? 'sent from caregiver portal' : 'scheduled'}).`);
  await speak(`${r.prompt} Say done when you have finished, or later.`);
  return ev;
}

function latestOpenEvent(eventId?: string): ReminderEvent | undefined {
  const s = getState();
  if (eventId) return s.events.find((e) => e.id === eventId);
  return s.events.find((e) => e.response === 'pending' || e.response === 'later');
}

export async function respondReminder(
  response: Exclude<ReminderResponse, 'pending' | 'no_response'>,
  channel: 'voice' | 'touch' | 'portal',
  eventId?: string,
  options: { speakBack?: boolean } = {},
): Promise<ReminderEvent | null> {
  const ev = latestOpenEvent(eventId);
  if (!ev) return null;
  ev.response = response;
  ev.responseChannel = channel;
  ev.respondedAt = nowIso();
  if (response === 'later') {
    ev.nextPromptAt = new Date(Date.now() + REPROMPT_SECONDS * 1000).toISOString();
  } else {
    ev.nextPromptAt = null;
  }
  setListening(false);
  log(`Reminder "${ev.title}": ${response} (by ${channel}).`);

  const speakBack = options.speakBack ?? channel !== 'voice';
  if (response === 'done') {
    setScreen({ kind: 'answer', title: 'Thank you, Mak ✓', body: `${ev.title} marked as done.`, status: 'confirmed' });
    if (speakBack) await speak('Thank you Mak. I have noted it.', 'APPEND');
    backHomeSoon(8000);
  } else if (response === 'later') {
    const mins = Math.max(1, Math.round(REPROMPT_SECONDS / 60));
    const when = `in ${mins} minute${mins === 1 ? '' : 's'}`;
    setScreen({ kind: 'answer', title: 'Okay, later', body: `I will remind you again ${when}.`, status: 'confirmed' });
    if (speakBack) await speak(`Okay Mak. I will remind you again ${when}.`, 'APPEND');
    backHomeSoon(8000);
  } else if (response === 'help') {
    const first = getState().contacts[0];
    setScreen({ kind: 'answer', title: `Shall I call ${first.name}?`, body: 'Say yes to call.', status: 'stale' });
    setListening(true, 45);
    if (speakBack) await speak(`Okay Mak. Would you like me to call ${first.name}?`, 'INTERRUPT');
  }
  return ev;
}

async function tickReminders(): Promise<void> {
  const s = getState();
  const { hhmm, day } = localClock();
  for (const r of s.reminders) {
    const key = `${r.id}@${day}`;
    if (r.enabled && r.time === hhmm && !s.firedKeys.has(key)) {
      s.firedKeys.add(key);
      await fireReminder(r.id, 'schedule');
    }
  }
  const now = Date.now();
  for (const ev of s.events) {
    const open = ev.response === 'pending' || ev.response === 'later';
    if (!open) continue;
    if (ev.nextPromptAt && Date.parse(ev.nextPromptAt) <= now && ev.repromptCount < 1) {
      ev.repromptCount += 1;
      ev.response = 'pending';
      ev.nextPromptAt = null;
      ev.noResponseAt = new Date(now + NO_RESPONSE_SECONDS * 1000).toISOString();
      const r = s.reminders.find((x) => x.id === ev.reminderId);
      setScreen({ kind: 'reminder', event_id: ev.id, title: ev.title, body: r?.prompt ?? ev.title, buttons: ['done', 'later', 'help'] });
      setListening(true, 60);
      log(`Reminder "${ev.title}" repeated once.`);
      await speak(`A gentle reminder. ${r?.prompt ?? ev.title}`);
    } else if (ev.noResponseAt && Date.parse(ev.noResponseAt) <= now && ev.response === 'pending') {
      ev.response = 'no_response';
      ev.noResponseAt = null;
      log(`Reminder "${ev.title}": no response recorded (not proof that it was missed).`);
      if (s.screen.kind === 'reminder' && s.screen.event_id === ev.id) setScreen(homeScreen());
    }
  }
  if (s.listening && s.listeningUntil && now > s.listeningUntil) setListening(false);
}

// ---------------------------------------------------------------- facts / questions

const TOPIC_ALIASES: Record<string, string> = {
  visit: 'daughter_visit',
  aisyah: 'daughter_visit',
  daughter: 'daughter_visit',
  ahmad: 'son_call',
  son: 'son_call',
  lunch: 'lunch_plan',
  food: 'lunch_plan',
  activity: 'today_activity',
  walk: 'today_activity',
};

export function resolveTopic(topic: string): string {
  const t = topic.toLowerCase().trim();
  const s = getState();
  if (s.facts.some((f) => f.topic === t)) return t;
  for (const [k, v] of Object.entries(TOPIC_ALIASES)) if (t.includes(k)) return v;
  return t;
}

export function getPersonalFact(rawTopic: string) {
  const s = getState();
  const topic = resolveTopic(rawTopic);
  const fact = s.facts.find((f) => f.topic === topic);
  const status = fact ? factStatus(fact) : 'missing';
  s.questions.push({ topic, askedAt: nowIso(), status });
  const { day } = localClock();
  const askedToday = s.questions.filter((q) => q.topic === topic && localClock(new Date(q.askedAt)).day === day).length;

  if (fact && status === 'confirmed' && fact.value) {
    const stamp = fact.updatedAt ? `Updated by ${fact.updatedBy} at ${formatTime(fact.updatedAt)}` : undefined;
    setScreen({ kind: 'answer', title: fact.value, body: stamp, status: 'confirmed' });
    backHomeSoon();
    return {
      topic,
      status,
      value: fact.value,
      updated_by: fact.updatedBy,
      updated_at: fact.updatedAt ? formatTime(fact.updatedAt) : null,
      asked_today: askedToday,
      instruction: 'Tell her the value kindly in one or two sentences. Mention who updated it only if helpful.',
    };
  }
  const first = s.contacts[0];
  setScreen({ kind: 'answer', title: 'I am not sure', body: `Shall I call ${first.name}?`, status });
  setListening(true, 45);
  log(`Question about "${fact?.label ?? rawTopic}" could not be confirmed (${status}).`);
  return {
    topic,
    status,
    value: null,
    asked_today: askedToday,
    instruction: `Say you are not sure about this, without guessing, and ask if she would like you to call ${first.name}.`,
  };
}

export function updateFact(topic: string, value: string | null, updatedBy: string): boolean {
  const s = getState();
  const f = s.facts.find((x) => x.topic === topic);
  if (!f) return false;
  f.value = value && value.trim() ? value.trim() : null;
  f.updatedBy = updatedBy;
  f.updatedAt = nowIso();
  const { day } = localClock();
  f.validUntil = new Date(`${day}T23:59:00+08:00`).toISOString();
  log(`${updatedBy} updated "${f.label}".`);
  if (s.screen.kind === 'home') setScreen(homeScreen());
  return true;
}

export function todaySchedule() {
  const s = getState();
  const { hhmm } = localClock();
  return {
    date: formatDate(),
    time: formatTime(nowIso()),
    reminders: s.reminders
      .filter((r) => r.enabled)
      .map((r) => {
        const ev = s.events.find((e) => e.reminderId === r.id);
        return {
          title: r.title,
          time: r.time,
          upcoming: r.time > hhmm,
          last_status: ev ? ev.response : 'not yet',
          note: r.category === 'medication' ? 'A reminder status is not proof that medicine was taken.' : undefined,
        };
      }),
    plans: s.facts
      .filter((f) => factStatus(f) === 'confirmed')
      .map((f) => f.value),
  };
}

// ---------------------------------------------------------------- calls

export async function requestCall(contactId: string): Promise<{ call_id: string; state: string; contact: string }> {
  const s = getState();
  const contact = findContact(contactId) ?? s.contacts[0];
  if (s.call && (s.call.state === 'ringing' || s.call.state === 'connected')) {
    return { call_id: s.call.id, state: s.call.state, contact: contact.name };
  }
  const call = {
    id: nextId('call'),
    contactId: contact.id,
    state: 'ringing' as const,
    startedAt: nowIso(),
    answeredAt: null,
    endedAt: null,
  };
  s.call = call;
  setScreen({ kind: 'call', title: `Calling ${contact.name}…`, status: 'ringing' });
  log(`Calling ${contact.name}.`);
  const callId = call.id;
  setTimeout(async () => {
    const cur = getState().call;
    if (cur && cur.id === callId && cur.state === 'ringing') {
      cur.state = 'unanswered';
      cur.endedAt = nowIso();
      setScreen({ kind: 'call', title: `${contact.name} did not answer`, status: 'unanswered' });
      log(`${contact.name} did not answer (missed call shown in portal).`);
      await speak(`${contact.name} did not answer, Mak. She will see that you called.`);
      backHomeSoon(10000);
    }
  }, CALL_RING_SECONDS * 1000);
  return { call_id: call.id, state: call.state, contact: contact.name };
}

export function callStatus(callId?: string) {
  const c = getState().call;
  if (!c || (callId && c.id !== callId)) return { state: 'none' };
  const contact = findContact(c.contactId);
  return { call_id: c.id, contact: contact?.name, state: c.state };
}

export async function answerCall(): Promise<boolean> {
  const s = getState();
  if (!s.call || s.call.state !== 'ringing') return false;
  const contact = findContact(s.call.contactId);
  s.call.state = 'connected';
  s.call.answeredAt = nowIso();
  setScreen({ kind: 'call', title: `Talking with ${contact?.name ?? 'family'}`, status: 'connected' });
  log(`${contact?.name} answered. The voice agent pauses during the call.`);
  await speak(`${contact?.name} is on the line now.`, 'INTERRUPT');
  // Give the sentence time to play, then step the agent out of the call.
  setTimeout(() => void stopAgent(), 2500);
  return true;
}

export async function endCall(by: 'caregiver' | 'device' | 'declined'): Promise<boolean> {
  const s = getState();
  if (!s.call) return false;
  const wasConnected = s.call.state === 'connected';
  s.call.state = by === 'declined' ? 'declined' : 'ended';
  s.call.endedAt = nowIso();
  setScreen({ kind: 'call', title: by === 'declined' ? 'Call declined' : 'Call ended', status: s.call.state });
  log(`Call ${s.call.state}.`);
  if (wasConnected) await restartAgent();
  backHomeSoon(6000);
  return true;
}

// ---------------------------------------------------------------- device events

export async function handleDeviceEvent(ev: DeviceEvent): Promise<{ ok: boolean; note?: string }> {
  const s = getState();
  s.deviceLastSeen = nowIso();
  switch (ev.t) {
    case 'hello':
      log(`Device connected${ev.fw ? ` (${ev.fw})` : ''}.`);
      setScreen(s.screen.kind === 'home' ? homeScreen() : s.screen);
      return { ok: true };
    case 'pong':
      return { ok: true };
    case 'touch': {
      if (ev.action === 'talk') {
        setListening(true, 45);
        await speak('Yes Mak, I am listening.', 'IGNORE');
        return { ok: true };
      }
      const r = await respondReminder(ev.action, 'touch', ev.event_id);
      return { ok: Boolean(r), note: r ? undefined : 'no open reminder' };
    }
    case 'card': {
      const card = s.cards.find((c) => c.id.toUpperCase() === ev.id.trim().toUpperCase());
      if (!card) {
        log(`Unknown memory card scanned: ${ev.id}`);
        await speak('I do not know this card yet, Mak.', 'INTERRUPT');
        return { ok: false, note: 'unknown card' };
      }
      const contact = findContact(card.contactId);
      if (!contact) return { ok: false };
      let extra = '';
      const visit = s.facts.find((f) => f.topic === 'daughter_visit');
      const call = s.facts.find((f) => f.topic === 'son_call');
      if (contact.id === 'aisyah' && visit && factStatus(visit) === 'confirmed' && visit.value) {
        extra = visit.value.replace(/^Aisyah is/, 'She is');
      } else if (contact.id === 'ahmad' && call && factStatus(call) === 'confirmed' && call.value) {
        extra = call.value.replace(/^Ahmad will/, 'He will');
      }
      const sentence = `This is ${contact.name}, ${contact.relationship}.${extra ? ` ${extra}` : ''}`;
      setScreen({ kind: 'card', card_id: card.id, title: contact.name, body: `${contact.relationship[0].toUpperCase()}${contact.relationship.slice(1)}.${extra ? ` ${extra}` : ''}` });
      log(`Memory card ${card.id} shown: ${contact.name}.`);
      await speak(sentence, 'INTERRUPT');
      backHomeSoon(20000);
      return { ok: true };
    }
    case 'presence': {
      const open = s.events.find((e) => e.response === 'pending');
      if (open) {
        const r = s.reminders.find((x) => x.id === open.reminderId);
        setScreen({ kind: 'reminder', event_id: open.id, title: open.title, body: r?.prompt ?? open.title, buttons: ['done', 'later', 'help'] });
        setListening(true, 60);
        await speak(`Mak, ${r?.prompt ?? open.title}`);
        return { ok: true, note: 'delivered waiting reminder' };
      }
      if (Date.now() - s.lastPresenceGreetingAt > 10 * 60 * 1000) {
        s.lastPresenceGreetingAt = Date.now();
        setListening(true, 45);
        await speak('Hi Mak. Do you need anything?', 'IGNORE');
      }
      return { ok: true };
    }
    default:
      return { ok: false, note: 'unknown event' };
  }
}

// ---------------------------------------------------------------- scheduler

const g = globalThis as unknown as { __demencareTimer?: ReturnType<typeof setInterval> };

/** Starts the once-per-process reminder loop (idempotent). */
export function ensureScheduler(): void {
  if (g.__demencareTimer) return;
  g.__demencareTimer = setInterval(() => {
    tickReminders().catch((e) => log(`Scheduler error: ${e instanceof Error ? e.message : String(e)}`));
  }, 10_000);
}
