'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import type { DemenCareSnapshot } from '@/lib/demencare/types';

// Mobile-first caregiver portal (fictional demo data). Polls the backend,
// lets the caregiver edit approved facts live, send reminders, see responses
// and repeated questions, print memory cards and answer DemenCare calls.

const RESPONSE_STYLE: Record<string, string> = {
  pending: 'bg-violet-100 text-violet-800',
  done: 'bg-emerald-100 text-emerald-800',
  later: 'bg-slate-200 text-slate-800',
  help: 'bg-orange-100 text-orange-800',
  no_response: 'bg-amber-100 text-amber-900',
};
const RESPONSE_LABEL: Record<string, string> = {
  pending: 'Waiting',
  done: 'Done',
  later: 'Later',
  help: 'Asked for help',
  no_response: 'No response (not proof of a missed dose)',
};

function time(iso: string | null | undefined) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    hour: 'numeric',
    minute: '2-digit',
  });
}

async function post(url: string, body: unknown, method = 'POST') {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json().catch(() => ({}));
}

type RtcHandle = { leave: () => Promise<void> };

function CallPanel({ snap }: { snap: DemenCareSnapshot }) {
  const call = snap.call;
  const rtcRef = useRef<RtcHandle | null>(null);
  const [joining, setJoining] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const contact = snap.contacts.find((c) => c.id === call?.contactId);

  const leave = useCallback(async () => {
    const h = rtcRef.current;
    rtcRef.current = null;
    await h?.leave().catch(() => {});
  }, []);

  // Leave the RTC channel if the call ends from the device side.
  useEffect(() => {
    if (call && call.state !== 'connected' && rtcRef.current) void leave();
  }, [call, leave]);

  const answer = async () => {
    setErr(null);
    setJoining(true);
    try {
      const creds = (await post('/api/demencare/call', { action: 'answer' })) as {
        appId?: string;
        channel?: string;
        token?: string;
        uid?: number;
        error?: string;
      };
      if (!creds.appId || !creds.channel || !creds.token) throw new Error(creds.error ?? 'Could not answer');
      const { default: AgoraRTC } = await import('agora-rtc-sdk-ng');
      const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
      client.on('user-published', async (user, mediaType) => {
        if (mediaType !== 'audio') return;
        await client.subscribe(user, mediaType);
        user.audioTrack?.play();
      });
      await client.join(creds.appId, creds.channel, creds.token, creds.uid);
      const mic = await AgoraRTC.createMicrophoneAudioTrack();
      await client.publish([mic]);
      rtcRef.current = {
        leave: async () => {
          mic.stop();
          mic.close();
          await client.leave();
        },
      };
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setJoining(false);
    }
  };

  if (!call || call.state === 'ended' || call.state === 'declined') return null;
  if (call.state === 'unanswered') {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
        <p className="font-semibold text-amber-900">Missed call from Mak at {time(call.startedAt)}</p>
        <p className="text-sm text-amber-800">She asked DemenCare to call {contact?.name}.</p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border-2 border-sky-400 bg-sky-50 p-4">
      <p className="text-lg font-semibold text-sky-900">
        {call.state === 'ringing' ? 'Mak is calling you…' : 'Connected with Mak'}
      </p>
      <p className="text-sm text-sky-800">Via DemenCare (Agora RTC) · started {time(call.startedAt)}</p>
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
      <div className="mt-3 flex gap-2">
        {call.state === 'ringing' ? (
          <>
            <button
              onClick={() => void answer()}
              disabled={joining}
              className="flex-1 rounded-xl bg-emerald-600 py-3 text-lg font-semibold text-white"
            >
              {joining ? 'Joining…' : 'Answer'}
            </button>
            <button
              onClick={() => void post('/api/demencare/call', { action: 'decline' })}
              className="rounded-xl bg-slate-300 px-4 py-3 font-semibold text-slate-800"
            >
              Decline
            </button>
          </>
        ) : (
          <button
            onClick={async () => {
              await leave();
              await post('/api/demencare/call', { action: 'hangup' });
            }}
            className="flex-1 rounded-xl bg-red-600 py-3 text-lg font-semibold text-white"
          >
            Hang up
          </button>
        )}
      </div>
    </div>
  );
}

function FactRow({ fact }: { fact: DemenCareSnapshot['facts'][number] }) {
  const [value, setValue] = useState(fact.value ?? '');
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) setValue(fact.value ?? '');
  }, [fact.value, dirty]);
  const pill =
    fact.status === 'confirmed'
      ? 'bg-emerald-100 text-emerald-800'
      : 'bg-amber-100 text-amber-900';
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-center justify-between">
        <p className="font-medium text-[#222821]">{fact.label}</p>
        <span className={`rounded-full px-2 py-0.5 text-xs ${pill}`}>{fact.status}</span>
      </div>
      <textarea
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setDirty(true);
        }}
        rows={2}
        placeholder="Not recorded — DemenCare will say it is not sure"
        className="mt-2 w-full rounded-lg border border-slate-300 p-2 text-base text-[#222821]"
      />
      <div className="mt-1 flex items-center justify-between">
        <p className="text-xs text-slate-500">
          {fact.updatedBy ? `Updated by ${fact.updatedBy} at ${time(fact.updatedAt)}` : 'No record yet'}
        </p>
        <button
          disabled={!dirty}
          onClick={async () => {
            await post('/api/demencare/facts', { topic: fact.topic, value, updated_by: 'Aisyah' }, 'PATCH');
            setDirty(false);
          }}
          className="rounded-lg bg-[#243b32] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
        >
          Save
        </button>
      </div>
    </div>
  );
}

function MemoryCards({ snap }: { snap: DemenCareSnapshot }) {
  const [qr, setQr] = useState<Record<string, string>>({});
  useEffect(() => {
    snap.cards.forEach((c) => {
      if (qr[c.id]) return;
      void QRCode.toDataURL(c.id, { margin: 1, width: 240 }).then((url) =>
        setQr((m) => ({ ...m, [c.id]: url })),
      );
    });
  }, [snap.cards, qr]);
  return (
    <div className="grid grid-cols-2 gap-3 print:grid-cols-2">
      {snap.cards.map((c) => {
        const contact = snap.contacts.find((x) => x.id === c.contactId);
        return (
          <div key={c.id} className="flex flex-col items-center rounded-2xl border-4 border-[#243b32] bg-white p-3 text-center">
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#c8d0bc] text-4xl font-bold text-[#243b32]">
              {contact?.name.slice(0, 1)}
            </div>
            <p className="mt-2 text-2xl font-bold text-[#222821]">{contact?.name}</p>
            <p className="text-base text-slate-700">{contact?.relationship.replace('your ', 'Your ')}</p>
            {qr[c.id] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr[c.id]} alt={`QR ${c.id}`} className="mt-2 h-24 w-24" />
            )}
            <p className="text-[10px] text-slate-400">{c.id}</p>
          </div>
        );
      })}
    </div>
  );
}

export default function CaregiverPage() {
  const [snap, setSnap] = useState<DemenCareSnapshot | null>(null);

  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      try {
        const res = await fetch('/api/demencare/state', { cache: 'no-store' });
        if (!stopped && res.ok) setSnap((await res.json()) as DemenCareSnapshot);
      } catch {
        /* retry */
      }
    };
    void tick();
    const id = setInterval(() => void tick(), 1500);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, []);

  if (!snap) return <main className="p-6 text-slate-600">Loading DemenCare…</main>;

  const deviceOnline = snap.deviceLastSeen && Date.parse(snap.now) - Date.parse(snap.deviceLastSeen) < 15000;

  return (
    <main className="min-h-screen bg-[#f7f6f0] text-[#222821]">
      <div className="mx-auto flex max-w-xl flex-col gap-4 p-4 print:hidden">
        <header>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#c54f32]">DemenCare · Caregiver</p>
          <h1 className="text-2xl font-bold">Mak ({snap.profile.name})</h1>
          <p className="text-sm text-slate-600">
            Voice agent: {snap.agent ? 'running' : 'not started'} · Device: {deviceOnline ? 'online' : 'not seen'} ·
            Tools: {snap.toolsEnabled ? 'live' : 'prompt only'}
          </p>
        </header>

        <CallPanel snap={snap} />

        <section>
          <h2 className="mb-2 text-lg font-semibold">Reminders today</h2>
          <div className="flex flex-col gap-2">
            {snap.reminders.map((r) => {
              const ev = snap.events.find((e) => e.reminderId === r.id);
              return (
                <div key={r.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3">
                  <div>
                    <p className="font-medium">
                      {r.time} · {r.title}
                    </p>
                    {ev ? (
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs ${RESPONSE_STYLE[ev.response]}`}>
                        {RESPONSE_LABEL[ev.response]}
                        {ev.respondedAt ? ` · ${time(ev.respondedAt)} by ${ev.responseChannel}` : ''}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">Not sent yet</span>
                    )}
                  </div>
                  <button
                    onClick={() => void post('/api/demencare/reminders', { action: 'fire', reminder_id: r.id })}
                    className="rounded-lg border border-[#243b32] px-3 py-1.5 text-sm font-semibold text-[#243b32]"
                  >
                    Send now
                  </button>
                </div>
              );
            })}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Medication times come from Mak&apos;s existing care instructions. DemenCare never changes doses.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-semibold">What DemenCare can tell Mak</h2>
          <div className="flex flex-col gap-2">
            {snap.facts.map((f) => (
              <FactRow key={f.topic} fact={f} />
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-semibold">Questions Mak asked today</h2>
          {snap.questionCounts.length === 0 ? (
            <p className="text-sm text-slate-500">None yet.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {snap.questionCounts.map((q) => (
                <li key={q.topic} className="rounded-lg bg-white p-2 text-sm">
                  Asked about <b>{q.label}</b> {q.count} time{q.count === 1 ? '' : 's'}
                  {q.count >= 3 ? ' — she may like a call from you.' : ''}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-xs text-slate-500">A count for your information, not a diagnosis.</p>
        </section>

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Photo memory cards</h2>
            <button onClick={() => window.print()} className="rounded-lg bg-[#222821] px-3 py-1.5 text-sm font-semibold text-white">
              Print
            </button>
          </div>
          <MemoryCards snap={snap} />
          <p className="mt-1 text-xs text-slate-500">
            Mak shows a card to the DemenCare camera. The QR code identifies the card; no face recognition.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-semibold">Activity</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {snap.activity.map((a, i) => (
              <li key={i} className="rounded-lg bg-white p-2">
                <span className="text-slate-500">{time(a.at)}</span> {a.text}
              </li>
            ))}
          </ul>
        </section>

        <button
          onClick={() => void post('/api/demencare/reset', {})}
          className="self-start text-xs text-slate-500 underline"
        >
          Reset demo data
        </button>
      </div>

      {/* Print view: memory cards only. */}
      <div className="hidden p-6 print:block">
        <MemoryCards snap={snap} />
      </div>
    </main>
  );
}
