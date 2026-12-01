// In-memory DemenCare state for the hackathon demo. It lives on globalThis so
// Next.js route handlers (and dev hot reloads) share one copy per server process.
// All personal data is fictional.

import type {
  ActivityItem,
  AgentSessionInfo,
  CallSession,
  Contact,
  DemenCareSnapshot,
  DeviceScreen,
  FactStatus,
  MemoryCard,
  PersonalFact,
  QuestionLogItem,
  Reminder,
  ReminderEvent,
} from './types';

export const TIME_ZONE = 'Asia/Kuala_Lumpur';

export interface DemenCareState {
  profile: { name: string; addressAs: string };
  contacts: Contact[];
  facts: PersonalFact[];
  reminders: Reminder[];
  events: ReminderEvent[];
  cards: MemoryCard[];
  questions: QuestionLogItem[];
  call: CallSession | null;
  screen: DeviceScreen;
  screenVersion: number;
  listening: boolean;
  listeningUntil: number;
  agent: AgentSessionInfo | null;
  deviceLastSeen: string | null;
  lastPresenceGreetingAt: number;
  firedKeys: Set<string>; // reminderId + date, so a reminder fires once per day
  activity: ActivityItem[];
  seq: number;
}

export function nowIso(): string {
  return new Date().toISOString();
}

/** "4:00 PM" style time in Malaysia time. */
export function formatTime(iso: string | Date): string {
  return new Date(iso).toLocaleTimeString('en-MY', {
    timeZone: TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/** "Saturday, 28 November" in Malaysia time. */
export function formatDate(d: Date = new Date()): string {
  return d.toLocaleDateString('en-MY', {
    timeZone: TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

/** HH:MM and YYYY-MM-DD in Malaysia time. */
export function localClock(d: Date = new Date()): { hhmm: string; day: string } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return {
    hhmm: `${get('hour')}:${get('minute')}`,
    day: `${get('year')}-${get('month')}-${get('day')}`,
  };
}

/** ISO timestamp for today at HH:MM Malaysia time (UTC+8, no DST). */
function todayAt(hhmm: string): string {
  const { day } = localClock();
  return new Date(`${day}T${hhmm}:00+08:00`).toISOString();
}

function endOfToday(): string {
  const { day } = localClock();
  return new Date(`${day}T23:59:00+08:00`).toISOString();
}

function seed(): DemenCareState {
  const yesterday = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  return {
    profile: { name: 'Siti Aminah', addressAs: 'Mak' },
    contacts: [
      { id: 'aisyah', name: 'Aisyah', relationship: 'your daughter' },
      { id: 'ahmad', name: 'Ahmad', relationship: 'your son' },
    ],
    facts: [
      {
        topic: 'daughter_visit',
        label: "Aisyah's visit",
        value: 'Aisyah is visiting today at 4:00 PM.',
        updatedBy: 'Aisyah',
        updatedAt: todayAt('09:12'),
        validUntil: endOfToday(),
      },
      {
        topic: 'son_call',
        label: "Ahmad's call",
        value: 'Ahmad will video call on Sunday evening after Maghrib.',
        updatedBy: 'Ahmad',
        updatedAt: yesterday,
        validUntil: null,
      },
      {
        topic: 'today_activity',
        label: "Today's activity",
        value: 'Kak Ros will take you for a short walk at 10:00 AM.',
        updatedBy: 'Aisyah',
        updatedAt: todayAt('08:30'),
        validUntil: endOfToday(),
      },
      {
        topic: 'lunch_plan',
        label: 'Lunch plan',
        value: null,
        updatedBy: null,
        updatedAt: null,
        validUntil: null,
      },
    ],
    reminders: [
      {
        id: 'med_morning',
        category: 'medication',
        title: 'Morning medicine',
        prompt: 'Mak, it is time for your morning medicine.',
        time: '08:00',
        enabled: true,
      },
      {
        id: 'lunch',
        category: 'meal',
        title: 'Lunch',
        prompt: 'Mak, it is lunchtime. Shall we have something to eat?',
        time: '12:30',
        enabled: true,
      },
      {
        id: 'walk',
        category: 'routine',
        title: 'Afternoon walk',
        prompt: 'Mak, it is time for your short afternoon walk.',
        time: '17:00',
        enabled: true,
      },
      {
        id: 'med_evening',
        category: 'medication',
        title: 'Evening medicine',
        prompt: 'Mak, it is time for your evening medicine.',
        time: '20:00',
        enabled: true,
      },
    ],
    events: [],
    cards: [
      { id: 'DC-AISYAH', contactId: 'aisyah' },
      { id: 'DC-AHMAD', contactId: 'ahmad' },
    ],
    questions: [],
    call: null,
    screen: { kind: 'home', title: formatDate(), hint: 'Touch me to talk' },
    screenVersion: 1,
    listening: false,
    listeningUntil: 0,
    agent: null,
    deviceLastSeen: null,
    lastPresenceGreetingAt: 0,
    firedKeys: new Set(),
    activity: [],
    seq: 1,
  };
}

const g = globalThis as unknown as { __demencare?: DemenCareState };

export function getState(): DemenCareState {
  if (!g.__demencare) g.__demencare = seed();
  return g.__demencare;
}

export function resetState(): void {
  g.__demencare = seed();
}

export function nextId(prefix: string): string {
  const s = getState();
  s.seq += 1;
  return `${prefix}_${s.seq}`;
}

export function log(text: string): void {
  const s = getState();
  s.activity.unshift({ at: nowIso(), text });
  s.activity = s.activity.slice(0, 60);
}

export function factStatus(f: PersonalFact): FactStatus {
  if (!f.value) return 'missing';
  if (f.validUntil && Date.parse(f.validUntil) < Date.now()) return 'stale';
  return 'confirmed';
}

export function findContact(id: string): Contact | undefined {
  return getState().contacts.find((c) => c.id === id);
}

export function homeScreen(): DeviceScreen {
  const s = getState();
  const visit = s.facts.find((f) => f.topic === 'daughter_visit');
  const body =
    visit && factStatus(visit) === 'confirmed' && visit.value
      ? `Next: ${visit.value}`
      : undefined;
  return { kind: 'home', title: formatDate(), body, hint: 'Touch me to talk' };
}

export function setScreen(screen: DeviceScreen): void {
  const s = getState();
  s.screen = screen;
  s.screenVersion += 1;
}

export function setListening(on: boolean, seconds = 45): void {
  const s = getState();
  s.listening = on;
  s.listeningUntil = on ? Date.now() + seconds * 1000 : 0;
  s.screenVersion += 1;
}

export function toolsEnabled(): boolean {
  return Boolean(process.env.DEMENCARE_PUBLIC_URL) && process.env.DEMENCARE_DISABLE_MCP !== '1';
}

export function snapshot(): DemenCareSnapshot {
  const s = getState();
  const { day } = localClock();
  const today = s.questions.filter((q) => localClock(new Date(q.askedAt)).day === day);
  const counts = new Map<string, number>();
  today.forEach((q) => counts.set(q.topic, (counts.get(q.topic) ?? 0) + 1));
  return {
    profile: s.profile,
    contacts: s.contacts,
    facts: s.facts.map((f) => ({ ...f, status: factStatus(f) })),
    reminders: s.reminders,
    events: s.events.slice(0, 30),
    cards: s.cards,
    questionCounts: [...counts.entries()].map(([topic, count]) => ({
      topic,
      label: s.facts.find((f) => f.topic === topic)?.label ?? topic,
      count,
    })),
    call: s.call,
    screen: s.screen,
    screenVersion: s.screenVersion,
    listening: s.listening,
    agent: s.agent,
    toolsEnabled: toolsEnabled(),
    deviceLastSeen: s.deviceLastSeen,
    activity: s.activity.slice(0, 30),
    now: nowIso(),
  };
}
