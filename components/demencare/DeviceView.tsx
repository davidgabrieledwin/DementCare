'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, ChevronDown, ChevronUp, Mic } from 'lucide-react';
import type { DemenCareSnapshot, DeviceScreen } from '@/lib/demencare/types';

// Mirror of the Mosaico screen for the person's laptop/tablet. It shows the
// same screen the backend sends to the device, offers the same touch actions,
// and can scan a photo memory card with the laptop camera (fallback when the
// Mosaico camera is not available).

const BUTTON_STYLE: Record<string, string> = {
  done: 'bg-emerald-600 hover:bg-emerald-500',
  later: 'bg-neutral-600 hover:bg-neutral-500',
  help: 'bg-orange-600 hover:bg-orange-500',
};
const BUTTON_LABEL: Record<string, string> = { done: 'Done ✓', later: 'Later', help: 'Help' };

async function postEvent(ev: unknown) {
  await fetch('/api/demencare/device/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(ev),
  }).catch(() => {});
}

function ScreenBody({ screen }: { screen: DeviceScreen }) {
  const statusBar =
    screen.kind === 'answer'
      ? screen.status === 'confirmed'
        ? 'bg-emerald-500'
        : 'bg-amber-500'
      : screen.kind === 'card'
        ? 'bg-teal-500'
        : screen.kind === 'call'
          ? 'bg-sky-500'
          : screen.kind === 'reminder'
            ? 'bg-violet-500'
            : 'bg-transparent';
  return (
    <div className="flex h-full flex-col">
      <div className={`h-2 w-full rounded-full ${statusBar}`} />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
        {screen.kind === 'card' && (
          <div className="mb-1 flex h-20 w-20 items-center justify-center rounded-full border-4 border-teal-400 text-3xl font-semibold">
            {screen.title.slice(0, 1)}
          </div>
        )}
        <p
          className={`font-semibold leading-tight text-white ${
            screen.kind === 'card' ? 'text-4xl' : 'text-2xl'
          }`}
        >
          {screen.title}
        </p>
        {screen.body && <p className="text-lg leading-snug text-neutral-300">{screen.body}</p>}
        {screen.kind === 'call' && screen.status && (
          <span className="rounded-full bg-sky-900 px-3 py-1 text-sm uppercase tracking-wide text-sky-200">
            {screen.status}
          </span>
        )}
      </div>
      {screen.hint && <p className="pb-2 text-center text-sm text-neutral-400">{screen.hint}</p>}
    </div>
  );
}

function CameraScanner({ onCard }: { onCard: (id: string) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let lastId = '';
    let lastAt = 0;
    let stopped = false;
    (async () => {
      try {
        const { default: jsQR } = await import('jsqr');
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
        const video = videoRef.current;
        if (!video || stopped) return;
        video.srcObject = stream;
        await video.play();
        const loop = () => {
          if (stopped) return;
          const canvas = canvasRef.current;
          if (canvas && video.videoWidth) {
            canvas.width = 320;
            canvas.height = Math.round((320 * video.videoHeight) / video.videoWidth);
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(img.data, img.width, img.height);
              const now = Date.now();
              if (code?.data && (code.data !== lastId || now - lastAt > 5000)) {
                lastId = code.data;
                lastAt = now;
                onCard(code.data.trim());
              }
            }
          }
          raf = requestAnimationFrame(loop);
        };
        loop();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Camera unavailable');
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCard]);

  return (
    <div className="mt-2">
      {error ? (
        <p className="text-xs text-red-400">{error}</p>
      ) : (
        <video ref={videoRef} muted playsInline className="h-28 w-full rounded-md object-cover" />
      )}
      <canvas ref={canvasRef} className="hidden" />
      <p className="mt-1 text-[11px] text-neutral-500">
        Frames are read in this browser only and never stored or sent.
      </p>
    </div>
  );
}

export function DeviceView() {
  const [snap, setSnap] = useState<DemenCareSnapshot | null>(null);
  const [open, setOpen] = useState(true);
  const [scanning, setScanning] = useState(false);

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
    const id = setInterval(() => void tick(), 1000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, []);

  const onCard = useCallback((id: string) => void postEvent({ t: 'card', id }), []);

  if (!snap) return null;
  const screen = snap.screen;

  return (
    <section
      className="fixed right-4 top-4 z-40 w-[min(92vw,340px)] rounded-[20px] border border-[#2b2b2b] bg-[#0b0b0b] p-3 text-white shadow-[0_10px_24px_rgba(0,0,0,0.5)]"
      aria-label="DemenCare device screen"
    >
      <header className="mb-2 flex items-center justify-between text-xs text-neutral-400">
        <span>
          DemenCare device ·{' '}
          {snap.deviceLastSeen && Date.parse(snap.now) - Date.parse(snap.deviceLastSeen) < 15000
            ? 'Mosaico connected'
            : 'mirror'}
        </span>
        <div className="flex items-center gap-2">
          {snap.listening && <Mic className="h-4 w-4 animate-pulse text-emerald-400" aria-label="listening" />}
          <button onClick={() => setOpen((o) => !o)} aria-label={open ? 'Collapse' : 'Expand'}>
            {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {open && (
        <>
          <button
            type="button"
            onClick={() => screen.kind === 'home' && void postEvent({ t: 'touch', action: 'talk' })}
            className="aspect-square w-full rounded-[16px] bg-black p-3 text-left"
            aria-label="Device screen"
          >
            <ScreenBody screen={screen} />
          </button>

          {screen.kind === 'reminder' && (
            <div className="mt-2 grid grid-cols-3 gap-2">
              {(screen.buttons ?? ['done', 'later', 'help']).map((b) => (
                <button
                  key={b}
                  onClick={() => void postEvent({ t: 'touch', action: b, event_id: screen.event_id })}
                  className={`rounded-xl py-3 text-base font-semibold ${BUTTON_STYLE[b] ?? 'bg-neutral-700'}`}
                >
                  {BUTTON_LABEL[b] ?? b}
                </button>
              ))}
            </div>
          )}

          <div className="mt-2 flex items-center justify-between text-xs">
            <button
              onClick={() => setScanning((v) => !v)}
              className="flex items-center gap-1 rounded-md border border-[#2b2b2b] px-2 py-1 text-neutral-300 hover:bg-[#1c1c1c]"
            >
              {scanning ? <CameraOff className="h-3 w-3" /> : <Camera className="h-3 w-3" />}
              {scanning ? 'Stop card scan' : 'Scan memory card (laptop camera)'}
            </button>
            <a href="/caregiver" target="_blank" className="text-neutral-400 underline">
              Caregiver
            </a>
          </div>
          {scanning && <CameraScanner onCard={onCard} />}
          {!snap.toolsEnabled && (
            <p className="mt-2 text-[11px] text-amber-400">
              Live agent tools are off. Set DEMENCARE_PUBLIC_URL to a public HTTPS URL of this app.
            </p>
          )}
        </>
      )}
    </section>
  );
}
