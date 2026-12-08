// Live updates over a WebSocket.
// After anything changes, the server sends the short message "changed" to every
// open page. The pages then ask the normal API for fresh data, so the usual
// permission checks still decide what each person can see. No data travels here.
import cookieParser from 'cookie-parser';
import { WebSocket, WebSocketServer } from 'ws';
import { sessionOf } from './middleware/auth.js';
import { touch } from './utils/activity.js';
import { seen } from './utils/presence.js';

const PATH = '/api/live';
const HEARTBEAT_MS = 30000; // finds connections that silently died (phone asleep)
const GATHER_MS = 10; // several changes at once become one message
const MAX_PER_USER = 10; // open pages per person; stops one account from holding thousands of connections
const PRESENCE_MS = 500; // people switching apps quickly become one message
const readCookies = cookieParser();
const sockets = new Set();
// Messages waiting to go out: for everybody, for staff, or about who is online.
const waiting = new Map();

function send(kind, wanted, message = 'changed', delay = GATHER_MS) {
  if (waiting.has(kind)) return;
  waiting.set(
    kind,
    setTimeout(() => {
      waiting.delete(kind);
      for (const socket of sockets) {
        if (wanted(socket) && socket.readyState === WebSocket.OPEN) socket.send(message);
      }
    }, delay),
  );
}

export const broadcastChange = () => send('everyone', () => true);
export const tellStaff = () => send('staff', (socket) => socket.staff);
// Staff pages then ask only for who is online (and the login list).
const tellPresence = () => send('presence', (socket) => socket.staff, 'presence', PRESENCE_MS);

// "Online" means the app is on the screen, not just open in a hidden tab.
const anyVisible = (matches) => [...sockets].some((socket) => socket.visible && matches(socket));
export const isOnline = (sid) => anyVisible((socket) => socket.sid === sid);
export const isUserOnline = (id) => anyVisible((socket) => socket.userId === id);

// Applies a change to one connection and tells staff if it matters to them.
function update(socket, change) {
  const { userId, sid } = socket;
  const before = [isUserOnline(userId), sid && isOnline(sid)].join();
  change();
  touch(sid);
  const online = isUserOnline(userId);
  seen(userId, !online);
  if ([online, sid && isOnline(sid)].join() !== before) tellPresence();
}

// Express middleware: every successful request that changes something is announced.
export function announceChanges(req, res, next) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    res.on('finish', () => {
      // Logging in or out changes nothing that other people can see, and nor do
      // the answers a quiz saves while someone is typing.
      const quiet = /\/auth\/log(in|out)\b|\/quiz\/mine\/answers\b/i.test(req.originalUrl);
      if (res.statusCode < 400 && !quiet) broadcastChange();
    });
  }
  next();
}

// Browsers say which website is connecting. Only our own pages are allowed.
function sameWebsite(req) {
  try {
    return new URL(req.headers.origin).host === req.headers.host;
  } catch {
    return false;
  }
}

// Only people who are logged in may listen.
async function loggedIn(req) {
  await new Promise((resolve) => readCookies(req, {}, resolve));
  return sessionOf(req);
}

export function attachLive(server) {
  const live = new WebSocketServer({ noServer: true, maxPayload: 1024 });

  server.on('upgrade', async (req, connection, head) => {
    connection.on('error', () => connection.destroy());
    const refuse = (status) => connection.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    try {
      if (req.url !== PATH) return refuse('404 Not Found');
      if (!sameWebsite(req)) return refuse('403 Forbidden');
      const session = await loggedIn(req);
      if (!session) return refuse('401 Unauthorized');
      if ([...sockets].filter((s) => s.userId === session.user.id).length >= MAX_PER_USER) return refuse('429 Too Many Requests');
      live.handleUpgrade(req, connection, head, (socket) => {
        socket.alive = true;
        socket.staff = session.user.role !== 'intern';
        socket.userId = session.user.id;
        socket.sid = session.payload.sid;
        update(socket, () => {
          socket.visible = true;
          sockets.add(socket);
        });
        socket.on('pong', () => (socket.alive = true));
        // The page says when it is hidden (another app or tab) and when it is back.
        socket.on('message', (data) => {
          const word = String(data);
          if (word === 'hidden' || word === 'visible') update(socket, () => (socket.visible = word === 'visible'));
        });
        socket.on('error', () => socket.terminate());
        socket.on('close', () => {
          if (sockets.has(socket)) update(socket, () => sockets.delete(socket));
        });
      });
    } catch (error) {
      console.error(error);
      refuse('500 Internal Server Error');
    }
  });

  const heartbeat = setInterval(() => {
    for (const socket of sockets) {
      if (!socket.alive) socket.terminate();
      else {
        socket.alive = false;
        socket.ping();
      }
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  // Used when the server stops.
  return () => {
    clearInterval(heartbeat);
    for (const socket of sockets) socket.terminate();
    sockets.clear();
  };
}
