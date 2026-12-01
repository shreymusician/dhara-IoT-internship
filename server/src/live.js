// Live updates over a WebSocket.
// After anything changes, the server sends the short message "changed" to every
// open page. The pages then ask the normal API for fresh data, so the usual
// permission checks still decide what each person can see. No data travels here.
import cookieParser from 'cookie-parser';
import { WebSocket, WebSocketServer } from 'ws';
import { sessionOf } from './middleware/auth.js';
import { touch } from './utils/activity.js';

const PATH = '/api/live';
const HEARTBEAT_MS = 30000; // finds connections that silently died (phone asleep)
const GATHER_MS = 10; // several changes at once become one message
const readCookies = cookieParser();
const sockets = new Set();
// Messages waiting to go out: one for everybody, one for staff only.
const waiting = new Map();

function send(who, wanted) {
  if (waiting.has(who)) return;
  waiting.set(
    who,
    setTimeout(() => {
      waiting.delete(who);
      for (const socket of sockets) {
        if (wanted(socket) && socket.readyState === WebSocket.OPEN) socket.send('changed');
      }
    }, GATHER_MS),
  );
}

export const broadcastChange = () => send('everyone', () => true);
export const tellStaff = () => send('staff', (socket) => socket.staff);

// Is the app open right now for this login?
export const isOnline = (sid) => [...sockets].some((socket) => socket.sid === sid);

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
      live.handleUpgrade(req, connection, head, (socket) => {
        sockets.add(socket);
        socket.alive = true;
        socket.staff = session.user.role !== 'intern';
        socket.sid = session.payload.sid;
        if (socket.sid) {
          touch(socket.sid);
          tellStaff(); // an intern has opened the app
        }
        socket.on('pong', () => (socket.alive = true));
        socket.on('error', () => socket.terminate());
        socket.on('close', () => {
          sockets.delete(socket);
          if (socket.sid) {
            touch(socket.sid);
            tellStaff();
          }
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
