// Builds the web server: security settings, the API routes, and error handling.
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { announceChanges } from './live.js';
import { activityRoutes } from './routes/activity.js';
import { announcementRoutes } from './routes/announcements.js';
import { assignmentRoutes } from './routes/assignments.js';
import { agendaRoutes } from './routes/agenda.js';
import { certificateRoutes } from './routes/certificates.js';
import { chatRoutes } from './routes/chat.js';
import { checkinRoutes } from './routes/checkin.js';
import { attendanceRoutes } from './routes/attendance.js';
import { insightRoutes } from './routes/insights.js';
import { inviteRoutes } from './routes/invites.js';
import { mentorRoutes } from './routes/mentors.js';
import { notificationRoutes } from './routes/notifications.js';
import { photoRoutes } from './routes/photos.js';
import { pincodeRoutes } from './routes/pincode.js';
import { presenceRoutes } from './routes/presence.js';
import { quizRoutes } from './routes/quiz.js';
import { resourceRoutes } from './routes/resources.js';
import { signupOptions } from './signupOptions.js';
import { humanCheckOn } from './utils/turnstile.js';

const CLOUDFLARE_CHECK = 'https://challenges.cloudflare.com';
import { authRoutes } from './routes/auth.js';
import { dashboardRoutes } from './routes/dashboard.js';
import { internRoutes } from './routes/interns.js';
import { submissionRoutes } from './routes/submissions.js';
import { aiRoutes } from './routes/ai.js';
import { TOPICS } from './topics.js';
import { HttpError } from './utils/http.js';

export function createApp() {
  const app = express();
  // Hosting services sit in front of the app; this lets us see the visitor's real address.
  if (config.isProduction) app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          upgradeInsecureRequests: config.isProduction ? [] : null,
          // Cloudflare's "are you a person?" box loads its script and a small frame.
          'script-src': ["'self'", CLOUDFLARE_CHECK],
          'frame-src': ["'self'", CLOUDFLARE_CHECK],
          'connect-src': ["'self'", CLOUDFLARE_CHECK],
        },
      },
    }),
  );
  // Personal data must not stay in a shared computer's cache or "back" button. (Files set
  // their own, equally private, caching.) The browser may not use the camera, microphone or location.
  app.use((req, res, next) => {
    res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    next();
  });
  // Sign-up and the account page may include a small photo, and a long quiz is
  // large too, so only they accept more data.
  app.use(['/api/auth/signup', '/api/auth/profile', '/api/invites/accept', '/api/quiz'], express.json({ limit: '300kb' }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  // Tells open pages to refresh after something is changed.
  app.use('/api', announceChanges);

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.get('/api/topics', (req, res) => res.json({ topics: TOPICS }));
  // Tells the sign-up and log-in pages whether to show the security check (the site key is public).
  app.get('/api/human-check', (req, res) => res.json({ siteKey: humanCheckOn() ? config.turnstile.siteKey : '' }));
  app.get('/api/signup-options', (req, res) => res.json(signupOptions));
  app.use('/api/auth', authRoutes);
  app.use('/api/photos', photoRoutes);
  app.use('/api/pincode', pincodeRoutes);
  app.use('/api/interns', internRoutes);
  app.use('/api/quiz', quizRoutes);
  app.use('/api/activity', activityRoutes);
  app.use('/api/presence', presenceRoutes);
  app.use('/api/mentors', mentorRoutes);
  app.use('/api/invites', inviteRoutes);
  app.use('/api/agenda', agendaRoutes);
  app.use('/api/certificates', certificateRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/assignments', assignmentRoutes);
  app.use('/api/submissions', submissionRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/insights', insightRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/announcements', announcementRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/resources', resourceRoutes);
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/checkin', checkinRoutes);
  app.use('/api', () => {
    throw new HttpError(404, 'Not found.');
  });

  // After "npm run build" this server also serves the React app.
  if (fs.existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist));
    app.get('/{*page}', (req, res) => res.sendFile(path.join(config.clientDist, 'index.html')));
  }

  // Every error ends up here and becomes a tidy JSON message.
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.code === 11000) return res.status(409).json({ error: 'That already exists.' });
    const status = error.status ?? 500;
    if (status >= 500) console.error(error);
    const show = status < 500 || error.expose === true;
    res.status(status).json({ error: show ? error.message : 'Something went wrong on the server.' });
  });

  return app;
}
