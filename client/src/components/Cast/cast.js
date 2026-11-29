import { useSyncExternalStore } from 'react';
import { apiJson } from '../../api';

// The phone remembers the screen it paired with; the display keeps its own
// code per tab so a refresh doesn't break the pairing.
const PHONE_KEY = 'albumio.castScreen';
const SCREEN_KEY = 'albumio.screenCode';

// Who is connected, for the top bar: this device as the phone (a remembered
// screen) or as the display (its /screen page has a phone paired).
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());
let displayCode = null;

export const pairedScreen = () => localStorage.getItem(PHONE_KEY);
export const pairScreen = (code) => { localStorage.setItem(PHONE_KEY, code); notify(); };
export const forgetScreen = () => { localStorage.removeItem(PHONE_KEY); notify(); };
export const setDisplayPaired = (code) => { if (displayCode !== code) { displayCode = code; notify(); } };

const subscribe = (fn) => {
  listeners.add(fn);
  window.addEventListener('storage', fn); // another tab paired or forgot
  return () => { listeners.delete(fn); window.removeEventListener('storage', fn); };
};
// A string, so useSyncExternalStore sees a stable snapshot.
const snapshot = () => (displayCode ? `display:${displayCode}` : pairedScreen() ? `phone:${pairedScreen()}` : '');

/** { role: 'phone' | 'display', code } while this device is connected, else null. */
export function useCastConnection() {
  const snap = useSyncExternalStore(subscribe, snapshot);
  if (!snap) return null;
  const [role, code] = snap.split(':');
  return { role, code };
}

/** Sever the connection from whichever device this is. The display then shows a fresh QR code. */
export function disconnectScreens() {
  const conn = snapshot();
  if (!conn) return Promise.resolve();
  const [role, code] = conn.split(':');
  if (role === 'phone') forgetScreen();
  else setDisplayPaired(null);
  return disconnectScreen(code).catch(() => {}); // this device has let go either way
}

/** The display's next code, after a disconnect: the old one stays dead on the server. */
export function newScreenCode() {
  sessionStorage.removeItem(SCREEN_KEY);
  return screenCode();
}

// A 410 means the other device disconnected: forget that screen so the top bar says so.
const forgetIfDisconnected = (code) => (err) => {
  if (err.status === 410 && pairedScreen() === code) forgetScreen();
  throw err;
};

export function screenCode() {
  let code = sessionStorage.getItem(SCREEN_KEY);
  if (!code) {
    code = crypto.randomUUID().replace(/-/g, '');
    sessionStorage.setItem(SCREEN_KEY, code);
  }
  return code;
}

export const NO_SCREEN = 'No screen connected. On the screen, open Albumio and tap “Connect a screen”, then scan its code.';
export const NOT_WATCHING = 'The screen isn’t responding. On the screen, open “Connect a screen” and scan its code again.';

export const pairLink = (code) => `${window.location.origin}/screen?code=${code}`;

/** Show a photo ({ url, title, next }) on the paired screen, or null to clear it. */
export const castPhoto = (code, photo) =>
  apiJson(`/api/cast/${code}`, { method: 'POST', json: { photo }, fallback: 'We couldn’t reach the screen.' })
    .catch(forgetIfDisconnected(code));

/** Unpair: the screen goes back to showing its QR code. */
export const disconnectScreen = (code) =>
  apiJson(`/api/cast/${code}`, { method: 'DELETE', fallback: 'We couldn’t reach the screen.' });

export const readScreen = (code) => apiJson(`/api/cast/${code}`);

/** Phone side: is this screen still paired? Doesn't count as the screen checking in. */
// Only an explicit `paired: false` counts: an odd reply must never drop a working pairing.
export const isStillPaired = (code) => apiJson(`/api/cast/${code}?peek`).then((s) => s?.paired !== false);

/** Show a photo book ({ id, version, turned, photos }) on the paired screen. Needs the host's sign-in. */
export const castBook = (code, book) =>
  apiJson(`/api/cast/${code}`, { method: 'POST', auth: 'host', json: { book }, fallback: 'We couldn’t reach the screen.' })
    .catch(forgetIfDisconnected(code));

/** The screen's copy of the book being cast to it: { book, photos }. */
export const readCastBook = (code) => apiJson(`/api/cast/${code}/book`);
