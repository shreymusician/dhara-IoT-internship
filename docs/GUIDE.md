# DHARA: full guide

[← Back to the README](../README.md)

A full-stack web app to manage interns, give assignments, review their work and track progress.

> **DHARA**, an initiative of Anita Humanitarian Foundation
> *Restoring Nature. Measuring Impact. Empowering People.*

---

## 1. What it can do

A public **landing page** leads visitors to **Apply Now** (sign up) or **Log in**.

### Three levels: Cohort Admin → Mentors → Interns

Everyone belongs to **one internship**, so interns are not split between mentors.

| What | Cohort Admin | Mentor | Intern |
|---|---|---|---|
| Invite and deactivate mentors | ✅ | - | - |
| See join requests | ✅ | ✅ | - |
| Approve or reject sign-ups | ✅ | ✅ | - |
| Send the Dhara Quiz and read every score | ✅ | ✅ | applicants take it |
| Add interns and set their batch | ✅ | - | - |
| Deactivate or reactivate interns | ✅ | ✅ | - |
| Delete an intern permanently (email and your password) | ✅ | ✅ | - |
| See the deletion history | ✅ | - | - |
| See interns and their progress | ✅ | ✅ | self |
| Create assignments and review work | ✅ | ✅ | submits own |
| Change an assignment | any | ones they created | - |
| Attendance | ✅ | ✅ | sees own |
| Announcements and resources | add, delete any | add, delete own | reads |
| CSV export | ✅ | ✅ | - |
| Intern login and logout times | ✅ | ✅ | told on My account |
| See who is online | ✅ | ✅ | told on My account |

The server enforces this table on every request. The database stores the Cohort Admin with the
role `admin`, so an existing admin account is the Cohort Admin automatically. There is no screen
for creating a second Cohort Admin.

### Adding a mentor (invitation link)

1. **Mentors → Generate invite link**, then **Copy link** and send it privately to one person.
2. They open it and fill in the form (photo, contact details, address, work, expertise, password).
3. Their mentor account is created at once and they are logged in.

The link is valid for **10 minutes**, works **once**, and is locked to the **first device and
browser** that opens it. If they open it inside a chat app's built-in browser and then switch to
another browser, it will be refused: cancel it and make a new one. Open the app with its network
or web address before creating a link; a `localhost` link only works on your own computer.
The secret is after `#` in the address and only its hash is stored.

**Personal details belong to the person:** nobody else can change them, whatever their role.
The same goes for passwords: only you can change yours, under My account, using your current one. There is no way yet to
recover a forgotten password.

**My account:** everyone can edit their own photo, name, email and password. Interns and mentors
can also edit their personal details. Changing the email needs the current password. Role, batch and
approval can only be changed by the Cohort Admin.

Topics: IoT Fundamentals, ESP32 Programming, Sensors and Actuators, Circuit Design,
Embedded C and Firmware, Wireless Communication, Dashboards.

**Built with:** React, Vite and React Router on the frontend (small CSS animations on decorations
only); Node.js, Express and Mongoose on the backend; MongoDB for data.

### How interns join

1. **Sign up (the normal way):** landing page → **Apply Now** → fill the form. The journey is
   **Request sent → Dhara Quiz → Mentor review → Officially an intern**. Staff open
   **Interns → Join requests**, press **Send Dhara Quiz**, read the results, then approve or reject.
2. **Added by the mentor:** **Interns → Add intern** gives a temporary password to share privately.

Email addresses are **not verified** yet, so approve only people you recognise.

### Login tracking 🕒

**Logins** in the menu lists each intern login: when it began, when they pressed **Log out**,
when the app was last used, and whether it is open now. An intern's page shows their latest ten.

- Many people close the app without logging out. Then there is no logout time, only the last
  activity, and the entry says **Not logged out** (or **Login expired**).
- **Time in app** is from login to logout or last activity. It does not measure working time.
- Only interns are tracked, and only from when this feature was added. Records are deleted after
  180 days. Tell interns about this tracking before they use the app, and get DHARA's approval.

### Online status 🟢

Staff see a **green dot** and **Active now** beside people who have the app on their screen,
or **Active 5 min ago** otherwise: on the dashboard, Interns, Mentors and intern pages.
Switching to another app or tab counts as offline. A phone that loses its connection may
look online for up to a minute. Interns do not see anyone's status.

### DHARA AI (off by default) 🤖

A personal assistant for every account. It stays off unless `AI_ENABLED=true` in `server/.env`.
It lives in a floating **AI** button at the bottom-right of every page; clicking it opens a full-screen,
ChatGPT-style workspace (Chat, My points or Analytics, and Setup) on top of the current page. Esc closes it.
Under **DHARA AI → Setup** each person saves their own keys from OpenAI,
Google Gemini, OpenRouter, Groq, Cloudflare or NVIDIA NIM, tests them and accepts the AI notice.

**Automatic switching:** the best model of the first company in that order answers. If it is out
of quota, errors or is too slow, the next model is tried, then the next company. A model that
just failed is tried last for a while. On OpenRouter only `:free` models are used. An OpenAI
key is usually paid and is tried first; a person can pin any model to be first instead. The
order is in `server/src/ai/providers.js` and the model ranking (read from model names) in
`server/src/ai/ranking.js`.

Keys are
stored encrypted (`AI_ENCRYPTION_KEY`; while developing a key file `server/.ai-local-key` is
used, and losing it makes saved keys unreadable).

| Who | What DHARA AI does |
|-----|--------------------|
| Intern | Study coach: progress, resources, hints on assignments (it does not write them), skills |
| Mentor | Teaching assistant: learning schedules, topics, activities |
| Cohort Admin | Everything a mentor gets, plus a written analysis of interns and mentors |

**Credit points** come from fixed rules in `server/src/utils/points.js`, not from the AI. Interns
and mentors see their own; the Cohort Admin sees everyone's.

**Privacy:** names are replaced by codes before anything is sent; phone numbers, email addresses,
birth dates, photos and quiz questions are not sent. This filter cannot recognise every personal
detail someone types (a nickname, say). The chosen AI company receives the text under its own
terms. DHARA AI is paused for someone while they are taking the quiz.

It has been tested only with fake providers, never with a real key. The audit in
`DHARA_AI_PHASE1_FINAL_VERIFICATION.md` describes the earlier version. Get DHARA's approval
before switching it on for real people.

**The chat:** replies are formatted (headings, lists, tables, code blocks with a **Copy** button,
bold and links; nothing a model writes can run as a script). Press **Enter** to send and
**Shift+Enter** for a new line (on a phone Enter always adds a line). Chats are grouped by day, can be
searched, **renamed**, **saved as a text file** and deleted; a new chat is only created when you send
the first question. A reply that failed has a **Try again** button.

### The Dhara Quiz 📝

**Nobody writes the quiz.** The question pool lives in `server/src/quizPool/` (Technical, DHARA &
Environment, Aptitude: about 100+ four-option questions each, one right answer). To add questions,
append rows at the END of a file so existing ids stay the same.

**Send it** (Cohort Admin or mentor): **Dhara Quiz** in the menu shows the rules and every waiting
applicant. Press **Send quiz** for one person, or **Send quiz to all waiting**. A unique quiz is made
when the applicant presses Start: **25 questions**, 40% Technical (10), 40% DHARA & Environment (10),
20% Aptitude (5), picked at random, 1 mark each, **25 minutes**. Options are shuffled, and the
second attempt never repeats a question from the first.

**Take it** (applicant): the quiz appears on the status page once sent. There is no last date;
the timer starts with **Start**. Each applicant gets **2 attempts**.

**Pass mark: 40%** (10 of 25) on the best attempt.

**Monitoring:** leaving the tab or app, closing or reloading the page, and trying to copy, cut or
paste are violations. The **second violation submits the test**. Answers are saved while typing,
and the server keeps the timer, so closing the page does not stop the clock. A violation made while offline is kept on the device
and sent when the connection returns.

**Results are open to everyone involved.** Right after each attempt the applicant sees the score,
percentage, passed or not, the score in each part, and every question with the right answer. Staff see
the same on the quiz page and beside each join request, plus violations, and are notified when an
attempt finishes. Staff may approve without a finished quiz after a warning. (The flag
`SHOW_ANSWERS` in `server/src/utils/quiz.js` hides the answer review from applicants.)

**What monitoring cannot do:** a web page cannot lock a phone or computer. It cannot see a second
device, a person helping, or a screenshot, and some split-screen or floating-window setups may go
unnoticed. A call or notification that covers the page can count as a violation. Treat violations
as information for the reviewer, not as proof of cheating.

### Account status

Applicants can log in at any time. Until they are approved they see only a status page, which
updates by itself.

| Status | What they see | Access |
|---|---|---|
| Waiting for approval | "Your application is under review" | Status page only |
| Not approved | "Your application was not approved" (their details and photo are deleted) | Status page only; may apply again |
| Deactivated | "Your account is deactivated" | Status page only |
| Approved | Their dashboard | Full intern access |

**Shuffling:** each attempt gets its own order of questions (within a category) and options, and the
right answers move with them. Turn it off in the designer for options such as "All of the above".

### What the sign-up form collects

| Required | Optional |
|---|---|
| Full name, email, 10-digit phone number, gender (Male or Female), date of birth | Profile image |
| Pincode (fills city and state), city, state | Topics of interest |
| Current education status and its main follow-ups | How you heard about the internship |
| Password, consent | |

Follow-ups: **School** (name, class, board), **Pre-University** (college, year, stream),
**Degree** (institution, branch, semester), **Employed** (organisation, role, experience).
To change a dropdown or question, edit [`server/src/signupOptions.js`](../server/src/signupOptions.js).
A brand-new field also needs adding in `models/User.js`, `utils/signup.js` and the form.

### Light and dark look 🌗

After logging in, the **Dark mode** rocker switch (top bar on a computer, menu panel on a phone, and
the status page for applicants) switches the whole app between a light and a dark look. Everyone starts
in the light look, and the choice is remembered on that device.
The landing page, login and sign-up always stay light. Colours are in `client/src/dark.css`.

**Colours and buttons (signed-in screens).** Green is the brand colour, not the whole page: pages are warm cream with slate-blue text, and each part of the app has its own accent (Home green, People blue, Work amber, Updates plum, You slate; set by `data-section` on `<main>`). Stat tiles are coloured by meaning (`data-tone`). Buttons are chosen by role with a class: `btn-add`, `btn-save`, `btn-approve`, `btn-review`, `btn-send`, `btn-start`, `btn-edit`, `btn-download`, plus `warn`, `danger`, `destroy` and `ghost`. All of it lives in `client/src/signed-in.css` (and the dark versions in `dark.css`).

### Due-date reminders ⏰

An intern’s home page lists unfinished work that is due within 3 days. This is shown in the app only;
no email or message is sent. The sign-up form below is filled in three steps: About you, Education,
Password.

## 2. Run it on your computer

You need [Node.js](https://nodejs.org) 22.9 or newer. All commands run inside `E:\dhara_iot_project`.

**Step 1: install the packages** (first time only)

```powershell
npm install
```

**Step 2: start the app**

```powershell
npm run dev
```

**Step 3:** open <http://localhost:5173> in your browser. Press `Ctrl+C` in the terminal to stop.

No database setup is needed for practice. The app starts a private **local MongoDB** and fills it
with **made-up** demo data. (If MongoDB 8.2.6 is not already on the computer, the first start
downloads it from MongoDB, which takes a few minutes and needs internet.)

### Practice logins

The made-up emails and passwords are in [`server/src/seed.js`](../server/src/seed.js), under `DEMO`.
They exist only in the local practice database.

### Try the full flow

1. On the landing page choose **Apply Now** and sign up with a made-up intern.
2. Log in as the demo mentor → **Interns** → **Approve** the request.
3. **Assignments** → **New assignment** → choose the new intern.
   Then log out, log in as the new intern, open the assignment and submit.
4. Log out. Log in as the mentor → **Reviews** → open it → **Approve** or **Ask for changes**.
5. Check the **Dashboard**: progress has moved. 🎉

### Other commands

| Command | What it does |
|---|---|
| `npm run dev:lan` | Like `npm run dev`, but other devices on the same network can open `http://<your-IP>:5173`. Traffic is not encrypted, so use trusted networks only |
| `npm test` | Runs 63 automatic checks of the backend (uses a throw-away database) |
| `npm run reset-demo` | Clears the local practice data. Stop the app first |
| `npm run build` | Builds the website for hosting |
| `npm start` | Runs the backend, which also serves the built website on port 4000 |
| `npm run backup` | Saves an encrypted copy of the database ([Backup and restore](#backup-and-restore)) |

### Save it as an app 📱

- **Android (Chrome):** menu ⋮ → **Add to Home screen** (or **Install app**).
- **iPhone (Safari):** Share → **Add to Home Screen**.
- **Laptop (Chrome or Edge):** the install button in the address bar.

A full "Install app" needs the site to be hosted with HTTPS (or opened on `localhost`).
Over `http://<your-IP>:5173` you get a home screen shortcut instead.
If an old icon still shows, remove the shortcut and add it again.

## 3. How it works (the architecture)

Think of a restaurant 🍽️

- **Frontend (React)** is the menu and dining table: what you see and click.
- **Backend (Node.js + Express)** is the waiter and kitchen: takes requests, checks permission, does the work.
- **Database (MongoDB)** is the pantry: where everything is stored.

```
 Browser (React, port 5173)
      │  asks:  GET /api/assignments   (with a login cookie)
      ▼
 Express server (port 4000)
      │  1. Who are you?          middleware/auth.js
      │  2. Are you allowed?      requireRole(...)
      │  3. Is the input valid?   utils/http.js
      │  4. Do the work           routes/*.js
      ▼
 MongoDB (local practice database, or MongoDB Atlas)
```

### Follow one click: "Submit"

1. [`pages/intern/Assignment.jsx`](../client/src/pages/intern/Assignment.jsx) reads the form.
2. [`api.js`](../client/src/api.js) sends `PUT /api/assignments/:id/submission`.
3. [`routes/assignments.js`](../server/src/routes/assignments.js) checks that you are that intern and the assignment is yours.
4. [`models/Submission.js`](../server/src/models/Submission.js) saves it in MongoDB.
5. The page reloads the data and shows **Waiting for review**.
6. The server sends "changed" to every open page, so your mentor sees it without refreshing.

### Live updates ⚡

Like a doorbell 🔔: the server keeps a **WebSocket** (a connection that stays open) with each
logged-in tab. When someone changes something, it rings every bell with one word, "changed".
Each page then asks the normal API for fresh data, so permission checks still apply and no
personal data travels over the WebSocket.

- Only logged-in pages from this website can connect (`server/src/live.js`).
- If the connection drops, the page reconnects by itself and checks every 10 seconds meanwhile.
- **My account** is not refreshed while you edit it.
- If a work is resubmitted while being reviewed, the reviewer must confirm they have read it.
- Speed mostly depends on the distance to the database. The server keeps connections open
  in advance; for the fastest updates, host it in the same region as the Atlas cluster.
- Changes typed straight into the database (for example in the Atlas website) are not announced.
  Pages pick those up within a minute.

### Folder map

```
dhara_iot_project/
├─ server/                  BACKEND
│  ├─ src/
│  │  ├─ index.js           starting point
│  │  ├─ app.js             security settings and route list
│  │  ├─ config.js          reads settings (.env)
│  │  ├─ live.js            WebSocket that announces changes
│  │  ├─ db.js              connects to the database
│  │  ├─ seed.js            demo data and first admin
│  │  ├─ topics.js          list of internship topics
│  │  ├─ models/            shape of the data (one file per collection)
│  │  ├─ routes/            one file per feature
│  │  ├─ middleware/        login and role checks
│  │  └─ utils/             input checks, passwords, progress maths
│  ├─ test/api.test.js      automatic checks
│  └─ .env.example          settings template
├─ client/                  FRONTEND
│  ├─ src/
│  │  ├─ App.jsx            which page shows for which address and role
│  │  ├─ auth.jsx           remembers who is logged in
│  │  ├─ api.js             talks to the backend
│  │  ├─ live.js            listens for changes
│  │  ├─ components/        reusable pieces (bars, badges, forms)
│  │  ├─ pages/             one file per screen (admin/, intern/, quiz/)
│  │  └─ styles.css         DHARA colours, layout and CSS animations
│  └─ public/
│     ├─ logo.png           official logo (unchanged copy), shown on the pages
│     ├─ ahf-logo.jpg       Anita Humanitarian Foundation logo, on the landing page
│     ├─ icons/             browser tab icons, and dhara-*.png (official logo) for the installed phone app
│     └─ manifest.webmanifest  name and icons used when the site is saved as an app
└─ package.json             commands for the whole project
```

### The data

| Collection | Holds | Linked to |
|---|---|---|
| `users` | Cohort Admin, mentors and interns, with sign-up details and a small photo | - |
| `deletionrecords` | names of permanently deleted interns, who deleted them, when (kept 1 year) | - |
| `quizattempts` | its own copy of the questions, answers, violations, times (deleted on rejection) | one applicant |
| `assignments` | title, topic, instructions, optional due date | many interns |
| `submissions` | answer, link, status, feedback, earlier attempts | one intern + one assignment |
| `sessions` | name, date, who was present, late or absent | many interns |
| `invites` | mentor invitation links (deleted automatically a day after expiry) | the admin who made it |
| `announcements` | title and message | - |
| `loginrecords` | intern login, logout and last active times (kept 180 days) | one intern |
| `resources` | title, topic, link, note, file (name, kind, type, size) | - |
| `resourcefiles` | resource, data (the file's bytes) | `resource` unique |
| `assignmentfiles` | assignment, name, kind, type, size, data | `assignment` |

**Status of work:** Not started → Waiting for review → Approved, or Needs changes → resubmit.
"Overdue" means the due date has passed and nothing was submitted.
**Progress %** = approved work ÷ assigned work.

### The API

| Method and address | Who | Does |
|---|---|---|
| `GET /api/signup-options` | everyone | dropdown choices |
| `GET /api/pincode/:code` | everyone | city and state for an Indian pincode |
| `POST /api/auth/signup` | everyone | ask to join |
| `GET /api/photos/:id` | admin, or the person | profile picture |
| `POST /api/auth/login`, `/logout`, `/password` | everyone | session and password |
| `GET /api/interns/requests` | admin | waiting sign-ups |
| `POST /api/interns/requests/:id/approve`, `/reject` | admin | approve, reject |
| `GET /api/auth/me` | logged in | who am I |
| `GET, PATCH /api/auth/profile` | everyone | view and edit your own account and details |
| `GET, PATCH /api/mentors` | Cohort Admin | list, deactivate |
| `POST /api/auth/password` | everyone | change your own password |
| `GET, POST, DELETE /api/invites` | Cohort Admin | list, create, cancel mentor links |
| `POST /api/invites/open`, `/accept` | invited person | claim a link, create the mentor account |
| `GET, POST /api/interns` | staff list, Cohort Admin adds | list, add |
| `GET, PATCH /api/interns/:id` | admin | view, set the batch |
| `GET /api/interns/deletions` | admin | who permanently deleted whom (names and date, kept one year) |
| `DELETE /api/interns/:id` | admin, mentor | permanent removal, needs `confirmEmail` and your `password` |
| `GET /api/assignments`, `/:id` | both | admin: all, intern: own |
| `POST /api/assignments`, `PATCH, DELETE /:id` | admin | manage |
| `PUT /api/assignments/:id/submission` | intern | submit or resubmit |
| `GET /api/submissions`, `/:id` | admin | review queue |
| `PATCH /api/submissions/:id/review` | admin | approve or ask for changes |
| `GET /api/dashboard` | both | progress numbers |
| `GET /api/activity` | staff | intern logins and logouts |
| `GET /api/presence` | staff | who is online and last active |
| `GET /api/quiz/overview`, `POST /send-all` | staff | rules, applicants, send to everyone waiting |
| `POST /api/quiz/send/:id`, `GET /results/:id`, `PATCH /attempts/:id/marks` | staff | send, results |
| `GET /api/quiz/mine`, `POST /mine/start`, `/violation`, `/submit`, `PUT /mine/answers` | waiting applicant | take the quiz |
| `GET /api/interns/export.csv` | admin | spreadsheet of progress and attendance |
| `GET /api/announcements`, `/resources`, `/attendance` | both | read (interns see only their own attendance) |
| `POST, DELETE /api/announcements`, `/resources` | admin | publish and remove |
| `POST /api/assignments/:id/files`, `GET`, `DELETE /api/assignments/:id/files/:fileId` | admin, mentor who created it / assigned interns | attach, open or download, remove an assignment file |
| `POST /api/resources/file`, `GET /api/resources/:id/file` | admin, mentor / everyone | upload a file (raw bytes, details in the `X-Resource` header) / open or download it (`?download=1`) |
| `POST, PUT, DELETE /api/attendance` | staff | schedule meetings (with link), correct attendance |
| `POST /api/attendance/:id/checkin-link` | staff | makes a check-in link that works for 5 minutes |
| `GET /api/attendance/:id/feedback` | staff | ratings and feedback for one meeting |
| `GET, POST /api/checkin/:token` | anyone with the link | an intern confirms email and password, rates the meeting, and is marked present |
| `GET, POST, PATCH, DELETE /api/agenda` | everyone | the personal calendar (private entries, deadlines and meetings) |
| `GET /api/certificates`, `POST /api/certificates/file`, `GET /api/certificates/:id/file`, `DELETE /api/certificates/:id` | list and file: everyone (interns only their own); upload and delete: staff | certificates that staff upload (pdf or picture) |
| `GET /api/chat`, `POST /api/chat/messages`, `POST /api/chat/files`, `GET /api/chat/files/:id` | everyone (approved members) | the group chat: read, write, attach a file |
| `POST /api/chat/polls`, `POST /api/chat/polls/:id/vote`, `POST /api/chat/polls/:id/close` | create and close: staff; vote: everyone | polls in the group chat |
| `PATCH /api/chat/messages/:id/pin`, `DELETE /api/chat/messages/:id`, `PUT /api/chat/lock` | staff (delete: also the author) | pin, delete and lock the group chat |

## 4. Safety built in 🔐

- Passwords are stored only as bcrypt hashes.
- The login lives in an `httpOnly`, `SameSite=Strict` cookie and lasts 8 hours, or 30 days when "Remember me" is ticked at login (leave it unticked on shared computers).
- The **backend** checks roles on every request; hiding a button is never the only protection.
- 10 wrong logins from one address pause logins for 15 minutes.
- Nobody gets into the internship pages without mentor approval; the server checks this on every request. Sign-ups cannot choose a role, are limited to 40 per hour
  per address and 200 waiting at once, and the form does not reveal which emails are registered.
- **"Are you a person?" check** (Cloudflare Turnstile) on the sign-up and log-in forms, so bots cannot
  flood them. It is free: in the Cloudflare dashboard open **Turnstile → Add widget**, add your site's
  domain, and put the two keys in `server/.env` as `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`.
  With no keys the check is off. The server verifies every token with Cloudflare, so a bot cannot just
  skip the box, and if Cloudflare cannot be reached nobody is let through unchecked. To try it locally,
  use Cloudflare's published always-pass test keys (listed in `server/.env.example`).
- Inputs are checked, and only `http`/`https` links are accepted.
- `.env` (your secrets) is listed in `.gitignore`.
- Phone number, date of birth and other personal details are shown only to mentors. Photos are
  shrunk in the browser, which also removes hidden data such as location.

City and state are filled from the pincode using the free India Post service
`api.postalpincode.in`. The server sends it only the pincode. If it is down, interns type the two
fields themselves.

**Privacy duties:** get DHARA's approval for the consent wording in `pages/Signup.jsx`, decide how
parents' consent is checked for applicants under 18, and agree how long details are kept. The CSV
export contains phone numbers, so store and share it carefully.

## 5. Use MongoDB Atlas (online database)

Do these steps yourself, because they involve your own account and password.

1. Create a free account and a free cluster at <https://www.mongodb.com/atlas>.
2. **Database Access:** add a database user with a strong password.
3. **Network Access:** add your current IP address.
4. **Connect → Drivers:** copy the connection string.
5. Make your settings file:

```powershell
Copy-Item server\.env.example server\.env
```

6. Open `server\.env` and fill in `MONGODB_URI` (add `/dhara_iot` before the `?`), `ADMIN_NAME`,
   `ADMIN_EMAIL` and `ADMIN_PASSWORD` (10+ characters).
7. Run `npm run dev`. Your admin account is created on the first start. Then delete the
   `ADMIN_PASSWORD` value from `.env`.

Atlas starts empty: demo accounts are never added to it. Special characters in the database
password (such as `@` or `#`) must be URL-encoded in the connection string.

**Changing your mentor details later:** log in and open **My account** to edit your name, email, photo
or password. Editing the `ADMIN_` lines in `.env` does not change an existing account.

## Backup and restore

The free Atlas cluster has no standard backups, so DHARA makes its own: one encrypted file
(AES-256) holding the whole database. By default files go to a `dhara_backups` folder next to the
project folder (`E:\dhara_backups`). Never put them in the project: this repository is public.

**Set up once:** add `BACKUP_PASSPHRASE` (12+ characters, your own) to `server\.env`; see
`server/.env.example` for `BACKUP_DIR` and `BACKUP_KEEP` (default 14). Keep a copy of the
passphrase away from this computer. **Without it no backup can be opened.**

**Back up now** (the database named by `MONGODB_URI`, or the practice database if that is empty):

```powershell
npm run backup
```

**Every day at 1 pm**, using Windows Task Scheduler (add `-At 21:00` for another time, `-Remove`
to stop). It runs while you are signed in to Windows; a missed run happens later. Check
`backup.log` in the backup folder now and then for `FAILED`.

```powershell
powershell -ExecutionPolicy Bypass -File server\scripts\schedule-backup.ps1
```

**Restore:** stop the app first. Replace `FILE` with the full path of a backup. Look inside it:

```powershell
node server\src\restore.js FILE --info
```

Restore into an empty database:

```powershell
node server\src\restore.js FILE
```

If the database holds data, nothing happens unless you name it (usually `dhara_iot`). **This
deletes the current data** and replaces it with the backup, after first saving the current data to a
`before-restore-...` file:

```powershell
node server\src\restore.js FILE --replace dhara_iot
```

Add `--local` after `restore.js FILE` (or `node server\src\backup.js --local`) to use the
practice database even when `.env` points to Atlas. It is a safe place to rehearse a restore.

Good to know:

- The practice database can only be backed up or restored while the app is stopped.
- Changes made while a backup is running may be only partly included.
- If a restore stops halfway, run it again with `--replace`, using the same backup file.
- Saved DHARA AI keys also need the same `AI_ENCRYPTION_KEY` (or `server/.ai-local-key`), which is
  not in the backup. `server/.env` is not in it either.
- The files stay on one computer. Copy one to another drive from time to time.
- `before-restore-...` files are never deleted automatically.
- Backups contain interns' personal data. Staff can permanently delete an intern (**Interns** → open
  the intern → **Delete permanently**; it asks for the intern's email and your password), but older
  backups still hold them. **Restoring an older backup brings deleted interns back**, so delete them
  again afterwards.

## 6. Put it online (hosting)

One Node service can run both frontend and backend. Services such as **Render** or **Railway**
work this way (check their current plans before you choose).

1. Push the project to a **private** GitHub repository (never commit `.env`).
2. Create a new web service from that repository.
3. Build command: `npm install --include=dev && npm run build` (the build tool is a "dev" package)
4. Start command: `npm start`
5. Add environment variables: `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`,
   and for the first start only `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
6. In Atlas **Network Access**, allow your host's outgoing IP addresses.
7. Open the HTTPS address the host gives you and log in.

The host must support **WebSockets**, and run **one instance** of the app: with several copies,
a change made on one would not be announced to pages connected to another.

Make a `JWT_SECRET` with:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Before real interns use it: get approval from DHARA, tell interns what data you store,
turn on database backups, and use real HTTPS only. Hosting has **not** been tested yet.

## 7. Next steps (ideas)

- Email verification for sign-ups
- File uploads for photos, code and PDFs
- Email notifications and "forgot password"
- Search and page-by-page lists for large batches
- A live sensor dashboard fed by an ESP32 📡
- Automatic tests for the frontend

## 8. Troubleshooting

| Problem | Try this |
|---|---|
| `EADDRINUSE` (port busy) | Another copy is running. Close that terminal |
| "Cannot reach the server" | Check the terminal for errors in the `api` lines |
| Local database will not start | Close other copies; if needed run `npm run reset-demo` (erases practice data) |
| Atlas connection fails | Check the IP allow-list, user, password and connection string |
| Forgot the demo password | See `server/src/seed.js` |

## Resource and assignment files

Cohort Admins and mentors can attach files to the learning resources, not only links: PDFs,
pictures (png, jpg, gif, webp), Word, Excel and PowerPoint files, text, csv and zip. Each file
may be up to **10 MB** and the library holds **300 MB** in total. Files are stored in MongoDB
(like profile photos), because the hosting disk is wiped on every deploy. Everyone signed in can
open them: pictures and PDFs open in the page, the rest download.

Assignments can carry files too (up to **8** each), for example a brief, a circuit picture or a datasheet.
The Cohort Admin or the mentor who created the assignment adds and removes them, on the assignment page or while creating it.
Every intern the assignment is given to can open them; other interns cannot. All files share the same 300 MB limit.

Safety: the type comes from the file's ending and its first bytes must match it, so a renamed
page cannot pass as a PDF. HTML, SVG and scripts are not allowed, and files are served with
`X-Content-Type-Options: nosniff`. To allow another type, add it to `server/src/utils/files.js`.

## Who sent it

Nothing a mentor or the Cohort Admin sends reaches an intern anonymously. Announcements, new-assignment and
review alerts, assignments, resources and review feedback all show a **sender line**: the person's picture,
name and role (Mentor or Cohort Admin). The line comes from `server/src/utils/sender.js` and the page piece
`client/src/components/Sender.jsx`; a new kind of staff message should use both. Alerts keep who caused them
in `Notification.from`, so pass `from: req.user._id` to `notify()`. Because of this, every approved member can
see the profile picture of an active mentor or the Cohort Admin (`routes/photos.js`); interns' pictures stay
visible only to the person and to staff. Alerts made before this feature, and system alerts, have no sender.

## If saving an AI key fails

On a hosted server (Render) DHARA AI needs `AI_ENABLED=true` **and** an `AI_ENCRYPTION_KEY` in the environment
settings. Without the key the Setup tab shows a "Server setup needed" notice and the Save button is off. Make a key
once with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`, add it in Render, and redeploy.
Never change it afterwards: keys people already saved could not be read any more (they would have to add them again).
Messages from the server that are meant for people (for example "Sign-ups are paused") are now shown as written;
only unexpected crashes still say "Something went wrong on the server", with the details in the server log.
