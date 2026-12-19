/**
 * Measures the internet connection itself, so "your connection may be slow" is only said when it
 * is true. A long wait alone proves nothing: some work simply takes the server a while.
 *
 * The check times a tiny request to this site's own static file (answered by the web host, never
 * by the Gradify server), so a busy server does not make the connection look slow.
 */
const PROBE_URL = '/favicon.png';
export const SLOW_ROUND_TRIP_MS = 1500; // a healthy connection answers this in well under a second
const GIVE_UP_MS = 6000;

/** Resolves 'offline', 'slow' or 'ok'. Never rejects. */
export async function checkConnection() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  const controller = new AbortController();
  const giveUp = setTimeout(() => controller.abort(), GIVE_UP_MS);
  const started = performance.now();
  try {
    await fetch(`${PROBE_URL}?check=${Date.now()}`, { method: 'HEAD', cache: 'no-store', credentials: 'omit', signal: controller.signal });
    return performance.now() - started > SLOW_ROUND_TRIP_MS ? 'slow' : 'ok';
  } catch {
    // No answer at all: the browser may know it has gone offline by now.
    return typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'slow';
  } finally {
    clearTimeout(giveUp);
  }
}
