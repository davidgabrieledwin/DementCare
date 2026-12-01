// Shared DemenCare types used by the backend routes, the caregiver portal and
// the person's device view. Everything here is demo data held in memory.

export type FactStatus = 'confirmed' | 'stale' | 'missing' | 'conflicting';

export interface PersonalFact {
  topic: string;
  label: string;
  value: string | null;
  updatedBy: string | null;
  updatedAt: string | null; // ISO
  validUntil: string | null; // ISO; after this the fact is stale
}

export interface Contact {
  id: string;
  name: string;
  relationship: string; // e.g. "your daughter"
}

export type ReminderCategory = 'medication' | 'meal' | 'routine' | 'appointment';

export interface Reminder {
  id: string;
  category: ReminderCategory;
  title: string;
  prompt: string; // what the device says
  time: string; // HH:MM, Malaysia time
  enabled: boolean;
}

export type ReminderResponse = 'pending' | 'done' | 'later' | 'help' | 'no_response';

export interface ReminderEvent {
  id: string;
  reminderId: string;
  title: string;
  firedAt: string;
  response: ReminderResponse;
  responseChannel: 'voice' | 'touch' | 'portal' | null;
  respondedAt: string | null;
  repromptCount: number;
  nextPromptAt: string | null;
  noResponseAt: string | null;
}

export interface MemoryCard {
  id: string; // text encoded in the QR code, e.g. DC-AISYAH
  contactId: string;
}

export interface QuestionLogItem {
  topic: string;
  askedAt: string;
  status: FactStatus;
}

export type CallState = 'ringing' | 'connected' | 'unanswered' | 'declined' | 'ended';

export interface CallSession {
  id: string;
  contactId: string;
  state: CallState;
  startedAt: string;
  answeredAt: string | null;
  endedAt: string | null;
}

export type ScreenKind = 'home' | 'reminder' | 'answer' | 'card' | 'call';

export interface DeviceScreen {
  kind: ScreenKind;
  title: string;
  body?: string;
  hint?: string;
  status?: string;
  event_id?: string;
  card_id?: string;
  buttons?: string[];
}

export interface AgentSessionInfo {
  agentId: string;
  channel: string;
  requesterUid: string;
  startedAt: string;
}

export interface ActivityItem {
  at: string;
  text: string;
}

export interface DemenCareSnapshot {
  profile: { name: string; addressAs: string };
  contacts: Contact[];
  facts: Array<PersonalFact & { status: FactStatus }>;
  reminders: Reminder[];
  events: ReminderEvent[];
  cards: MemoryCard[];
  questionCounts: Array<{ topic: string; label: string; count: number }>;
  call: CallSession | null;
  screen: DeviceScreen;
  screenVersion: number;
  listening: boolean;
  agent: AgentSessionInfo | null;
  toolsEnabled: boolean;
  deviceLastSeen: string | null;
  activity: ActivityItem[];
  now: string;
}

/** Device → host events (USB serial bridge or Wi-Fi polling). */
export type DeviceEvent =
  | { t: 'hello'; fw?: string }
  | { t: 'touch'; action: 'done' | 'later' | 'help' | 'talk'; event_id?: string }
  | { t: 'card'; id: string }
  | { t: 'presence' }
  | { t: 'pong' };
