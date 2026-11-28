import { apiJson } from '../../api';

// The phone remembers the screen it paired with; the display keeps its own
// code per tab so a refresh doesn't break the pairing.
const PHONE_KEY = 'albumio.castScreen';
const SCREEN_KEY = 'albumio.screenCode';

export const pairedScreen = () => localStorage.getItem(PHONE_KEY);
export const pairScreen = (code) => localStorage.setItem(PHONE_KEY, code);
export const forgetScreen = () => localStorage.removeItem(PHONE_KEY);

export function screenCode() {
  let code = sessionStorage.getItem(SCREEN_KEY);
  if (!code) {
    code = crypto.randomUUID().replace(/-/g, '');
    sessionStorage.setItem(SCREEN_KEY, code);
  }
  return code;
}

export const pairLink = (code) => `${window.location.origin}/screen?code=${code}`;

/** Show a photo ({ url, title, next }) on the paired screen, or null to clear it. */
export const castPhoto = (code, photo) =>
  apiJson(`/api/cast/${code}`, { method: 'POST', json: { photo }, fallback: 'We couldn’t reach the screen.' });

/** Unpair: the screen goes back to showing its QR code. */
export const disconnectScreen = (code) =>
  apiJson(`/api/cast/${code}`, { method: 'DELETE', fallback: 'We couldn’t reach the screen.' });

export const readScreen = (code) => apiJson(`/api/cast/${code}`);
