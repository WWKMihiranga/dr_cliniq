import 'server-only';
import pg from 'pg';

type Listener = () => void;
const store = globalThis as typeof globalThis & { __live?: { listeners: Map<string, Set<Listener>>; starting: boolean } };
store.__live ??= { listeners: new Map(), starting: false };
const live = store.__live;

/** One database connection per server hears every queue change and wakes the screens watching that session. */
function listen() {
  if (live.starting) return;
  live.starting = true;
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, keepAlive: true });
  const again = () => {
    live.starting = false;
    client.removeAllListeners();
    client.on('error', () => {});
    client.end().catch(() => {});
    if (live.listeners.size) setTimeout(listen, 2000);
  };
  client.on('notification', (m) => {
    for (const wake of live.listeners.get(m.payload ?? '') ?? []) wake();
  });
  client.once('error', again);
  client.once('end', again);
  client
    .connect()
    .then(() => client.query('LISTEN queue_changed'))
    .then(() => {
      // Anything missed while disconnected is caught by one refresh.
      for (const set of live.listeners.values()) for (const wake of set) wake();
    })
    .catch(again);
}

/** Server-sent events that only say "look again". No patient data travels here. */
export function streamSession(sessionId: string, signal: AbortSignal): Response {
  const encoder = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };
      const wake = () => send('event: changed\ndata: 1\n\n');
      const set = live.listeners.get(sessionId) ?? new Set<Listener>();
      live.listeners.set(sessionId, set);
      set.add(wake);
      const beat = setInterval(() => send(': ok\n\n'), 20_000);
      // Closing now and then makes the browser reconnect, which checks access again.
      const limit = setTimeout(() => stop(), 10 * 60_000);
      let stopped = false;
      stop = () => {
        // Abort, cancel and the time limit can all call this, sometimes after the browser has already reconnected.
        // Running once, and removing only our own group, keeps a newer screen for the same session listening.
        if (stopped) return;
        stopped = true;
        clearInterval(beat);
        clearTimeout(limit);
        set.delete(wake);
        if (!set.size && live.listeners.get(sessionId) === set) live.listeners.delete(sessionId);
        try {
          controller.close();
        } catch {}
      };
      signal.addEventListener('abort', () => stop(), { once: true });
      listen();
      send('retry: 3000\n\n');
    },
    cancel: () => stop(),
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' },
  });
}
