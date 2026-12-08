<div align="center">

<img src="docs/assets/banner.svg" alt="DHARA: IoT and Embedded Systems Internship Manager" width="100%">

<br>

![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22.9+-5FA04E?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?style=for-the-badge&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_9-47A248?style=for-the-badge&logo=mongodb&logoColor=white)

**Manage interns, assign work, review it and track progress, all in one place.**<br>
Built for DHARA, an initiative of Anita Humanitarian Foundation.

[Features](#-features) · [Quick start](#-quick-start) · [How it works](#-how-it-works) · [Full guide](docs/GUIDE.md)

</div>

## ✨ Features

<table>
<tr>
<td width="33%" valign="top"><h3>📚 Work</h3>Assignments with files, submissions, reviews and progress</td>
<td width="33%" valign="top"><h3>📝 Dhara Quiz</h3>Randomised, timed and monitored screening for applicants</td>
<td width="33%" valign="top"><h3>🗓️ Tracking</h3>Attendance, agenda, login history and CSV export</td>
</tr>
<tr>
<td valign="top"><h3>⚡ Live</h3>WebSocket updates, online status and notifications</td>
<td valign="top"><h3>🤖 DHARA AI</h3>Optional assistant with your own API keys (off by default)</td>
<td valign="top"><h3>📱 Anywhere</h3>Installable as an app, with light and dark themes</td>
</tr>
</table>

## 📸 Screenshots

Made-up demo data from the local practice database.

| | |
|---|---|
| ![Landing page](docs/screenshots/01-landing.png)<br>**Landing page** | ![Cohort Admin dashboard](docs/screenshots/02-admin-dashboard.png)<br>**Cohort Admin dashboard** |
| ![Interns and join requests](docs/screenshots/03-interns.png)<br>**Interns and join requests** | ![Reviewing a submission](docs/screenshots/04-review.png)<br>**Reviewing a submission** |
| ![Intern dashboard](docs/screenshots/05-intern-dashboard.png)<br>**Intern dashboard** | ![Dhara Quiz in progress](docs/screenshots/06-quiz.png)<br>**Dhara Quiz in progress** |
| ![Agenda & Meetings](docs/screenshots/07-agenda.png)<br>**Agenda & Meetings** | ![Dark mode](docs/screenshots/08-dark-mode.png)<br>**Dark mode** |
| ![On a phone (intern view)](docs/screenshots/09-mobile.png)<br>**On a phone (intern view)** |  |

## 👥 Who does what

| 👑 Cohort Admin | 🧭 Mentor | 🎓 Intern |
|---|---|---|
| Invites mentors, adds interns, sees everything | Approves applicants, creates and reviews work | Submits work, follows progress and resources |

### From applicant to intern

```mermaid
flowchart LR
    A([Apply]) --> B[📝 Dhara Quiz] --> C{Mentor review}
    C -- Approved --> D([🎓 Intern])
    C -- Not approved --> E([May apply again])
```

## 🚀 Quick start

Needs **Node.js 22.9+**.

```bash
git clone https://github.com/shreymusician/dhara-IoT-internship.git
cd dhara-IoT-internship
npm install
npm run dev
```

Open **http://localhost:5173**. No database setup is needed: a local practice MongoDB starts with demo data (the first run may download it). Demo logins are under `DEMO` in [`server/src/seed.js`](server/src/seed.js).

| Command | Does |
|---|---|
| `npm test` | Backend tests |
| `npm run build` | Build for hosting |
| `npm start` | Serve the app on port 4000 |
| `npm run backup` | Encrypted database backup |

## 🏗️ How it works

```mermaid
flowchart LR
    UI["🖥️ React + Vite"] -- REST API --> API["⚙️ Express"]
    API --> DB[("🍃 MongoDB")]
    API -. WebSocket: changed .-> UI
```

## 🔐 Security

bcrypt password hashes · httpOnly, SameSite=Strict cookies · role checks on every request · login rate limits · optional Cloudflare Turnstile

## 📖 More

| Topic | Where |
|---|---|
| Everything in detail | [Full guide](docs/GUIDE.md) |
| MongoDB Atlas and hosting | [Guide, sections 5 and 6](docs/GUIDE.md#5-use-mongodb-atlas-online-database) |
| Backup and restore | [Guide: backups](docs/GUIDE.md#backup-and-restore) |
| Settings | [`server/.env.example`](server/.env.example) |

<div align="center"><sub>🌱 Made for DHARA · Anita Humanitarian Foundation</sub></div>
