// One WebSocket per browser tab, open while someone is logged in. The server sends
// "changed" and every part of the page that is listening fetches fresh data.
// "presence" means only that someone came online or went offline.
const FALLBACK_MS = 10000; // used only while the connection is down
const SAFETY_MS = 60000; // catches things nobody "changed", like a due date passing

const listeners = new Set();
const presenceListeners = new Set();
let socket = null;
let timers = [];

const tellPresence = () => presenceListeners.forEach((listener) => listener());
const tellEveryone = () => {
  listeners.forEach((listener) => listener());
  tellPresence();
};

function listen(set, listener) {
  set.add(listener);
  return () => set.delete(listener);
}
export const onChange = (listener) => listen(listeners, listener);
export const onPresence = (listener) => listen(presenceListeners, listener);

// Starts the connection. Returns a function that closes it again (on log out).
export function connectLive() {
  let stopped = false;
  let retry;
  let attempts = 0;

  function open() {
    clearTimeout(retry);
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const current = new WebSocket(`${protocol}://${window.location.host}/api/live`);
    socket = current;
    current.onopen = () => {
      attempts = 0;
      if (document.visibilityState !== 'visible') current.send('hidden');
      tellEveryone(); // something may have changed while we were away
    };
    current.onmessage = (event) => (event.data === 'presence' ? tellPresence() : tellEveryone());
    current.onclose = () => {
      if (stopped || socket !== current) return;
      socket = null;
      // Try again after 1, 2, 4, 8 and then every 10 seconds.
      retry = setTimeout(open, Math.min(1000 * 2 ** attempts++, 10000));
    };
  }

  const connected = () => socket?.readyState === WebSocket.OPEN;
  // Someone is back on this tab: reconnect at once and fetch fresh data.
  const wake = () => {
    // Lets the server show whether the app is really on the screen.
    if (connected()) socket.send(document.visibilityState === 'visible' ? 'visible' : 'hidden');
    if (document.visibilityState !== 'visible') return;
    if (!socket) open();
    tellEveryone();
  };

  open();
  timers = [
    setInterval(() => !connected() && document.visibilityState === 'visible' && tellEveryone(), FALLBACK_MS),
    setInterval(() => document.visibilityState === 'visible' && tellEveryone(), SAFETY_MS),
  ];
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);

  return () => {
    stopped = true;
    clearTimeout(retry);
    timers.forEach(clearInterval);
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('online', wake);
    socket?.close();
    socket = null;
  };
}
