'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Cpu, Trash2, Unplug, Usb, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

// Shows what an ESP board prints over its USB cable, using the browser's Web
// Serial API (Chrome/Edge), and bridges the DemenCare IDEA to the backend:
// - device -> backend: JSON lines with a "t" field (touch, card, presence,
//   hello, pong) are POSTed to /api/demencare/device/events.
// - backend -> device: the current screen is polled from
//   /api/demencare/device/poll and written to the board as a JSON line
//   whenever its version changes (protocol: device/IDEA_BRIEF.md).
// Lines that are JSON objects are shown as key/value cards; other lines are
// shown as raw text.

const MAX_LINES = 200;
const DEVICE_EVENT_TYPES = new Set(['hello', 'touch', 'card', 'presence', 'pong']);
const encoder = new TextEncoder();
const BAUD_RATES = [9600, 74880, 115200, 230400, 460800, 921600];

type BoardLine = {
  id: number;
  at: string;
  raw: string;
  json: Record<string, unknown> | null;
};

type Status = 'idle' | 'connecting' | 'connected' | 'error';

function parseLine(raw: string): Record<string, unknown> | null {
  const t = raw.trim();
  if (!t.startsWith('{')) return null;
  try {
    const v: unknown = JSON.parse(t);
    return v && typeof v === 'object' && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function BoardSerialPanel() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [baud, setBaud] = useState(115200);
  const [lines, setLines] = useState<BoardLine[]>([]);
  const [supported, setSupported] = useState(true);

  const portRef = useRef<SerialPort | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<string> | null>(null);
  const pipeDoneRef = useRef<Promise<void> | null>(null);
  const idRef = useRef(0);
  const writerRef = useRef<WritableStreamDefaultWriter<Uint8Array> | null>(null);
  const lastVersionRef = useRef(0);
  const [bridged, setBridged] = useState(0);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSupported(typeof navigator !== 'undefined' && !!navigator.serial);
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [lines, open]);

  const pushLine = useCallback((raw: string) => {
    const text = raw.replace(/\r$/, '');
    if (!text.trim()) return;
    const line: BoardLine = {
      id: idRef.current++,
      at: new Date().toLocaleTimeString(),
      raw: text,
      json: parseLine(text),
    };
    setLines((prev) => [...prev, line].slice(-MAX_LINES));
    const t = line.json?.t;
    if (typeof t === 'string' && DEVICE_EVENT_TYPES.has(t)) {
      // A rebooted board needs the current screen again.
      if (t === 'hello') lastVersionRef.current = 0;
      void fetch('/api/demencare/device/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(line.json),
      }).catch(() => {});
    }
  }, []);

  const writeLine = useCallback(async (obj: unknown) => {
    const writer = writerRef.current;
    if (!writer) return;
    await writer.write(encoder.encode(`${JSON.stringify(obj)}\n`));
  }, []);

  const disconnect = useCallback(async () => {
    const reader = readerRef.current;
    const port = portRef.current;
    readerRef.current = null;
    portRef.current = null;
    try {
      writerRef.current?.releaseLock();
    } catch {
      /* already released */
    }
    writerRef.current = null;
    try {
      await reader?.cancel();
    } catch {
      /* already closed */
    }
    try {
      await pipeDoneRef.current;
    } catch {
      /* pipe errors on cancel are expected */
    }
    pipeDoneRef.current = null;
    try {
      await port?.close();
    } catch {
      /* already closed */
    }
    setStatus('idle');
  }, []);

  const connect = useCallback(async () => {
    if (!navigator.serial) return;
    setError(null);
    setStatus('connecting');
    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: baud });
      if (!port.readable) throw new Error('Port has no readable stream.');
      portRef.current = port;
      writerRef.current = port.writable?.getWriter() ?? null;
      lastVersionRef.current = 0;

      const decoder = new TextDecoderStream();
      pipeDoneRef.current = port.readable
        .pipeTo(decoder.writable as unknown as WritableStream<Uint8Array>)
        .catch(() => {});
      const reader = decoder.readable.getReader();
      readerRef.current = reader;
      setStatus('connected');

      let buffer = '';
      // Read until the user disconnects or the cable is unplugged.
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const parts = buffer.split('\n');
        buffer = parts.pop() ?? '';
        parts.forEach(pushLine);
      }
      if (buffer) pushLine(buffer);
    } catch (e) {
      // NotFoundError = user closed the port picker; not a real error.
      if (e instanceof DOMException && e.name === 'NotFoundError') {
        setStatus('idle');
        return;
      }
      setError(
        e instanceof Error
          ? e.message
          : 'Could not open the port. Is another program using it?',
      );
      setStatus('error');
    } finally {
      if (portRef.current) await disconnect();
    }
  }, [baud, disconnect, pushLine]);

  // Backend -> device: push the current DemenCare screen when it changes.
  useEffect(() => {
    if (status !== 'connected') return;
    let stopped = false;
    const tick = async () => {
      try {
        const res = await fetch(
          `/api/demencare/device/poll?since=${lastVersionRef.current}`,
          { cache: 'no-store' },
        );
        const data = (await res.json()) as {
          v: number;
          screen: unknown;
          listening: boolean;
          changed: boolean;
        };
        if (!stopped && data.changed) {
          lastVersionRef.current = data.v;
          await writeLine({ t: 'screen', v: data.v, screen: data.screen });
          await writeLine({ t: 'listening', on: data.listening });
          setBridged((n) => n + 1);
        }
      } catch {
        /* backend or port busy; retry next tick */
      }
    };
    const id = setInterval(() => void tick(), 1000);
    void tick();
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [status, writeLine]);

  // Release the port if the component unmounts while connected.
  useEffect(() => {
    return () => {
      void disconnect();
    };
  }, [disconnect]);

  const connected = status === 'connected';

  return (
    <>
      <Button
        onClick={() => setOpen((o) => !o)}
        className="fixed bottom-4 left-4 z-50 h-10 gap-2 rounded-lg border border-[#2b2b2b] bg-[#101010] px-3 text-sm font-medium text-white hover:bg-[#1c1c1c] md:bottom-6 md:left-6"
        aria-label={open ? 'Hide board output' : 'Show ESP board output'}
        aria-expanded={open}
      >
        <Cpu className="h-4 w-4" />
        ESP board
        {connected && (
          <span
            className="h-2 w-2 rounded-full bg-green-500"
            aria-label="connected"
          />
        )}
      </Button>

      {open && (
        <section
          className="fixed bottom-16 left-4 z-50 flex max-h-[70vh] w-[min(92vw,30rem)] flex-col rounded-[16px] border border-[#2b2b2b] bg-[#101010] text-left text-white shadow-[0_10px_24px_rgba(0,0,0,0.4)] md:bottom-20 md:left-6"
          aria-label="ESP board output"
        >
          <header className="flex items-center justify-between gap-2 border-b border-[#2b2b2b] px-4 py-3">
            <h2 className="text-sm font-medium">ESP board output (USB)</h2>
            <button
              onClick={() => setOpen(false)}
              className="rounded p-1 text-muted-foreground hover:text-white"
              aria-label="Close panel"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          {!supported ? (
            <p className="p-4 text-sm text-muted-foreground">
              This browser does not support Web Serial. Open the app in Chrome
              or Edge on <code>http://localhost:3000</code>.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 px-4 py-3">
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  Baud
                  <select
                    value={baud}
                    disabled={status === 'connecting' || connected}
                    onChange={(e) => setBaud(Number(e.target.value))}
                    className="rounded border border-[#2b2b2b] bg-black px-2 py-1 text-xs text-white"
                  >
                    {BAUD_RATES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </label>
                {connected ? (
                  <Button
                    onClick={() => void disconnect()}
                    className="h-8 gap-1 rounded-md border border-[#2b2b2b] bg-transparent px-3 text-xs text-white hover:bg-[#1c1c1c]"
                  >
                    <Unplug className="h-3 w-3" /> Disconnect
                  </Button>
                ) : (
                  <Button
                    onClick={() => void connect()}
                    disabled={status === 'connecting'}
                    className="h-8 gap-1 rounded-md border border-primary bg-primary px-3 text-xs text-black hover:bg-white"
                  >
                    <Usb className="h-3 w-3" />
                    {status === 'connecting' ? 'Opening...' : 'Connect board'}
                  </Button>
                )}
                <Button
                  onClick={() => setLines([])}
                  className="h-8 gap-1 rounded-md border border-[#2b2b2b] bg-transparent px-3 text-xs text-white hover:bg-[#1c1c1c]"
                >
                  <Trash2 className="h-3 w-3" /> Clear
                </Button>
                <span className="ml-auto text-xs text-muted-foreground">
                  {status === 'connected'
                    ? `Connected · ${bridged} screens sent`
                    : status === 'connecting'
                      ? 'Connecting'
                      : 'Not connected'}
                </span>
              </div>

              {error && (
                <p className="px-4 pb-2 text-xs text-destructive">{error}</p>
              )}

              <div
                className="min-h-[8rem] flex-1 overflow-y-auto border-t border-[#2b2b2b] px-4 py-3 font-mono text-xs"
                role="log"
                aria-live="polite"
              >
                {lines.length === 0 ? (
                  <p className="text-muted-foreground">
                    {connected
                      ? 'Waiting for the board to print something...'
                      : 'Click "Connect board", pick the board\'s COM port, and its output appears here.'}
                  </p>
                ) : (
                  lines.map((l) => (
                    <div key={l.id} className="mb-2">
                      <span className="text-muted-foreground">{l.at} </span>
                      {l.json ? (
                        <dl className="mt-1 rounded-md border border-[#2b2b2b] bg-black/40 p-2">
                          {Object.entries(l.json).map(([k, v]) => (
                            <div key={k} className="flex gap-2">
                              <dt className="text-muted-foreground">{k}</dt>
                              <dd className="break-all">
                                {typeof v === 'string' ? v : JSON.stringify(v)}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      ) : (
                        <span className="break-all">{l.raw}</span>
                      )}
                    </div>
                  ))
                )}
                <div ref={endRef} />
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}
