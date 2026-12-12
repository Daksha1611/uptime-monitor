<div align="center">

# Uptime Monitor

**Know your site is down before your users tell you.**

A full-stack MERN application that watches your websites and APIs, records every check,
and opens an incident automatically when a service goes down.

[![Live demo](https://img.shields.io/badge/Live_demo-open-0f766e?style=for-the-badge)](https://daksha1611.github.io/uptime-monitor/)

**Live demo:** <https://daksha1611.github.io/uptime-monitor/>

![MongoDB](https://img.shields.io/badge/MongoDB-7-47A248?logo=mongodb&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-22-5FA04E?logo=nodedotjs&logoColor=white)
![Tests](https://img.shields.io/badge/tests-159_passing-15803d)

<img src="ScreenShots/dashboard.png" alt="Dashboard showing one monitor up and one down" width="900">

</div>

> The live demo runs on invented sample data in your browser, with no backend.

**Contents:** [Problem](#the-problem) · [Features](#features) · [Screenshots](#screenshots) ·
[Architecture](#architecture) · [API](#api) · [Setup](#setup-and-installation) · [Testing](#testing) ·
[Security](#security) · [Limitations](#known-limitations) · [Code0](#ai-development-experience-code0)

## The problem

Small teams and solo developers often find out their site is down from a user. Commercial uptime tools
exist, but the core idea is simple enough to run yourself: request each URL on a schedule, keep a
history, and raise an alarm only when a failure is real rather than a single dropped request.

## Features

- **Accounts**: register and log in with email and password (bcrypt-hashed, JWT sessions).
- **Monitors**: add, edit, pause/resume and delete HTTP(S) endpoints with a check interval
  (30 seconds to 1 hour).
- **Automatic checks**: a background scheduler requests each due monitor and stores the status code,
  response time and any error.
- **Incident detection**: a monitor is marked **down** after 3 consecutive failed checks, which avoids
  false alarms from one-off network blips. The incident closes automatically on recovery and records
  its duration.
- **Dashboard**: live status of all monitors, 24-hour uptime %, average response time, and a summary of
  how many are up, down, pending or paused. Refreshes every 15 seconds.
- **Monitor detail**: stats, a response-time chart that marks failed checks, incident history, the 50 most recent checks, and a "Check now" button.
- **Public status page**: share `/status/<slug>` (linked from the app header) so anyone can see monitor
  names, status and 24-hour uptime without logging in. URLs and errors are never shown.
- **Dark and light themes**: dark by default, with a header toggle that is remembered in the browser.
  Lists stack into cards on phones.
- **Validation and error handling** on both client and server, with errors shown next to the field
  they belong to.
- **SSRF protection**: monitors cannot target `localhost`, private networks or cloud metadata
  addresses (see [Security](#security)).

### User workflows

1. Sign up → add a monitor (name, URL, interval) → it is checked within seconds.
2. The service fails → after 3 failed checks the monitor turns **Down** and an incident opens.
3. The service recovers → the monitor turns **Up** and the incident is resolved with its duration.
4. Open a monitor to see its check history and incidents, run a manual check, edit, pause or delete it.

## Screenshots

| Response-time chart | Ongoing incident |
| :---: | :---: |
| <img src="ScreenShots/chart.png" alt="Monitor detail with response-time chart" width="420"> | <img src="ScreenShots/incident.png" alt="Down monitor with an ongoing incident" width="420"> |

| Public status page | Adding a monitor |
| :---: | :---: |
| <img src="ScreenShots/status.png" alt="Public status page" width="420"> | <img src="ScreenShots/new-monitor.png" alt="New monitor form" width="420"> |

*Screenshots show the light theme. The app opens in dark mode by default.*

## Technologies

| Layer    | Technology                                                                 |
| -------- | -------------------------------------------------------------------------- |
| Frontend | React 19, React Router 7, Vite                                             |
| Backend  | Node.js 22, Express 5                                                      |
| Database | MongoDB 7 with Mongoose 9                                                  |
| Auth     | JSON Web Tokens, bcryptjs                                                  |
| Validation | Zod (server), matching client-side checks                                |
| Security | Helmet, CORS, express-rate-limit, custom SSRF guard                        |
| Testing  | Vitest, Supertest, mongodb-memory-server, React Testing Library            |
| Tooling  | oxlint, Prettier config, EditorConfig, Docker Compose (local MongoDB)      |

## Architecture

```mermaid
flowchart LR
    UI["React client<br/>pages and components"] -- "/api (JSON + JWT)" --> API["Express API<br/>routes, validation, services"]
    API --> DB[("MongoDB<br/>users, monitors,<br/>checks, incidents")]
    SCH["Scheduler<br/>every 5s"] -- "claim due monitors" --> DB
    SCH --> CHK["Checker<br/>HTTP GET with timeout"]
    CHK --> SITE(["Your websites and APIs"])
    CHK --> INC["Incident logic<br/>update state, open or close"]
    INC --> DB
```

### Project structure

```
server/
  src/
    app.js              Express app (middleware, routes, error handling)
    server.js           Connects to MongoDB, starts the API and scheduler
    config.js           Environment configuration
    models/             User, Monitor, Check, Incident schemas
    routes/             auth.js, monitors.js, status.js (public)
    middleware/         auth (JWT), validate (Zod), errorHandler
    services/
      checker.js        Performs one HTTP check
      scheduler.js      Finds due monitors and runs checks
      incidents.js      Up/down state machine + incident records
      stats.js          24h uptime aggregation
      urlGuard.js       SSRF protection
      statusSlug.js     Gives each account its status page slug
  tests/                Unit + API integration tests
client/
  src/
    api.js              Fetch wrapper, token storage, error type
    context/            AuthContext
    hooks/usePolling.js Periodic refresh
    pages/              AuthPage, Dashboard, MonitorDetail, StatusPage (+ tests)
    components/         MonitorForm, StatusBadge, ResponseTimeChart, ThemeToggle, Layout, ...
    demo/               Mock API and sample data for the live demo
    utils/              Formatting and validation helpers
```

### Data model

- **User**: name, email (unique), passwordHash, statusSlug (unique, random). Accounts created before
  status pages get a slug the next time their owner opens or logs into the app.
- **Monitor**: owner, name, url, intervalSeconds, active, status (`pending` / `up` / `down`),
  consecutiveFailures, last check results, nextCheckAt.
- **Check**: monitor, ok, statusCode, responseTimeMs, error, createdAt. A TTL index deletes checks
  after 7 days so storage does not grow forever.
- **Incident**: monitor, startedAt, resolvedAt, cause.

### Key design decisions

- **Down after 3 consecutive failures.** One failed request is often a network blip. The state
  transition lives in a pure function (`nextMonitorState`) so it can be tested without a database.
- **Safe scheduling.** The scheduler claims a monitor with a conditional update on its `nextCheckAt`.
  If two ticks (or two server instances) race, only one wins, so a monitor is never checked twice. A
  tick is skipped if the previous one is still running.
- **2xx and 3xx count as up; redirects are not followed.** Following redirects could send the request
  to an internal address.
- **Stats computed in MongoDB.** Uptime and average response time use one aggregation query instead of
  loading every check into Node.
- **Owner-scoped queries.** Every monitor query filters by the logged-in user, and other users'
  monitors return 404, not 403, so their existence is not revealed.

## API

All monitor routes require `Authorization: Bearer <token>`. Errors use the shape
`{ "error": "message", "details": [{ "field": "url", "message": "..." }] }`.

| Method | Path                          | Description                               |
| ------ | ----------------------------- | ----------------------------------------- |
| POST   | `/api/auth/register`          | Create an account → `{ token, user }`     |
| POST   | `/api/auth/login`             | Log in → `{ token, user }`                |
| GET    | `/api/auth/me`                | Current user                              |
| GET    | `/api/monitors`               | List monitors with 24h stats              |
| POST   | `/api/monitors`               | Create a monitor                          |
| GET    | `/api/monitors/:id`           | One monitor with 24h stats                |
| PATCH  | `/api/monitors/:id`           | Update name, url, interval or active      |
| DELETE | `/api/monitors/:id`           | Delete a monitor and its history          |
| POST   | `/api/monitors/:id/check`     | Run a check now                           |
| GET    | `/api/monitors/:id/checks`    | Recent checks (`?limit=1..500`)           |
| GET    | `/api/monitors/:id/incidents` | Incident history                          |
| GET    | `/api/health`                 | API and database health                   |
| GET    | `/api/status/:slug`           | Public, no token: `{ monitors: [{ name, status, uptimePercent }] }` |

## Setup and installation

**Prerequisites:** Node.js 22.12+ and either Docker (for local MongoDB) or a MongoDB Atlas connection string.

```bash
git clone https://github.com/Daksha1611/uptime-monitor.git
cd uptime-monitor
npm run install:all                 # installs server and client dependencies
cp server/.env.example server/.env  # then edit values if needed
npm run db                          # starts MongoDB in Docker on port 27017
```

### Environment variables (`server/.env`)

| Variable                | Default                                     | Purpose                                         |
| ----------------------- | ------------------------------------------- | ----------------------------------------------- |
| `MONGO_URI`             | `mongodb://127.0.0.1:27017/uptime-monitor`  | MongoDB connection string                       |
| `JWT_SECRET`            | dev-only value (required in production)     | Signs login tokens                              |
| `PORT`                  | `5000`                                      | API port                                        |
| `CLIENT_ORIGIN`         | `http://localhost:5173`                     | Allowed CORS origin                             |
| `ALLOW_PRIVATE_TARGETS` | `false`                                     | `true` lets you monitor localhost during dev    |
| `SCHEDULER_TICK_MS`     | `5000`                                      | How often the scheduler looks for due monitors  |
| `CHECK_TIMEOUT_MS`      | `10000`                                     | Per-check timeout                               |

## Running the application

In two terminals:

```bash
npm run dev:server   # API on http://localhost:5000 (restarts on file changes)
npm run dev:client   # React app on http://localhost:5173
```

Open http://localhost:5173, create an account and add a monitor.

**Demoing an outage locally:** set `ALLOW_PRIVATE_TARGETS=true` in `server/.env`, run any small local
server (for example `npx http-server -p 5050`), add `http://localhost:5050` as a monitor, then stop that
server. Within three checks (use **Check now** to speed it up) the monitor turns Down and an incident
opens. Start the server again and the incident resolves.

## Demo mode

The client can run on invented sample data with no backend: no login, a "Demo: sample data" banner,
and changes that last until you reload.

```bash
cd client
VITE_DEMO=true npm run dev   # http://localhost:5173/uptime-monitor/
```

`.github/workflows/deploy-demo.yml` tests, builds and publishes it to GitHub Pages at
`/uptime-monitor/` on every push to `main` (or by hand from the Actions tab). Once, in the repository
settings, set **Pages → Source** to **GitHub Actions**.

## Testing

```bash
npm test        # server + client tests
npm run lint    # oxlint on server + client
```

159 automated tests cover the main workflows:

- **Server (72)**: auth (registration, login, duplicate email, token checks, identical errors for
  unknown email vs wrong password), monitor CRUD, input validation, ownership isolation between users,
  malformed JSON and IDs, 24h stats aggregation, the up/down state machine, the full
  down → incident → recovery cycle against MongoDB, the HTTP checker against a real local server
  (200, redirect, 500, timeout, connection refused), SSRF blocking, and the scheduler (only due and
  active monitors, no double checks when ticks race), overlapping check results, and the public status
  page (no URLs, errors or ids in the response; accounts without a slug).
- **Client (87)**: demo mode, theme toggle and text contrast in both themes, form validation, server field errors shown on the right input, dashboard rendering
  and empty state, unreachable-API message, monitor detail page, the not-found state, the response-time
  chart and the public status page.

API tests run against an in-memory MongoDB (`mongodb-memory-server`), so no database setup is needed.

The full workflow was also tested by hand against a real MongoDB instance: register → create monitor
→ scheduler marks it up → target returns 503 → after 3 failures the monitor is down with an open
incident → target recovers → incident resolved with its duration.

### Bugs found and fixed during testing

- **Every IPv4 address was blocked as "private".** Node's `net.BlockList` also matches IPv4 addresses
  against IPv6 rules, so the rule for IPv4-mapped IPv6 addresses (`::ffff:0:0/96`) matched all of them.
  Fixed by keeping separate IPv4 and IPv6 block lists.
- **The checker crashed on blocked or invalid URLs.** The early-exit path cleared a timer variable that
  had not been declared yet (temporal dead zone). Fixed by declaring it before any exit path.
- **URL errors appeared one step late.** A bad URL was only reported after other fields were fixed,
  because it was checked after schema validation. URL format now lives in the schema, so all field
  errors come back together.
- **Overlapping checks could lose a failure.** A manual check running during a scheduled one computed the
  next state from a stale copy of the monitor. The update now applies only if the monitor is unchanged,
  and retries otherwise.
- **A malformed status link caused a server error.** `/api/status/%ZZ` now returns "Bad request".

## Security

- Passwords are hashed with bcrypt. The password hash is never returned by the API.
- Auth endpoints are rate limited. Login gives the same error for an unknown email and a wrong password.
- **SSRF protection:** the server makes requests to user-supplied URLs, which could be abused to probe
  internal services. URLs are rejected if they resolve to loopback, private, link-local (including the
  cloud metadata address `169.254.169.254`), carrier-grade NAT, multicast or reserved ranges. The check
  runs both when a monitor is saved and again on the exact IP address at connection time, which also
  defeats DNS rebinding. Redirects are not followed.
- Helmet security headers, CORS restricted to the client origin, and a 10 kB request body limit.
- **Public status page:** anyone with the link can read it. The slug is random so it cannot be guessed,
  the response is built field by field (no URLs, errors or ids), and the endpoint is rate limited.
  Monitor names are shown as typed, so do not put private details in them.

## Known limitations

- **No notifications yet.** Incidents are shown in the app only; email, Slack or webhook alerts are
  the next step.
- **Single region.** Checks run from one server, so a network problem near the server can look like an
  outage. Real services confirm failures from several locations.
- **HTTP GET only.** No custom methods, headers, request bodies, keyword checks or SSL-expiry warnings.
- **Free hosting sleeps.** On hosts that suspend idle apps, the scheduler stops while the app sleeps.
- **Short history.** Raw checks are deleted after 7 days, and uptime figures cover only the last 24 hours.
- **A claimed check can be lost.** If the server stops mid-check, that check waits for the next interval.
- **A slow target delays the next scheduler pass** by up to the check timeout.
- **No database transactions.** A crash between saving a monitor and saving its incident can leave a
  monitor shown as down with no incident.
- **Tokens are stored in `localStorage`**, which is simple but readable by any script injected into the
  page. An httpOnly cookie would be safer.
- **20 monitors per user** to keep resource use bounded.
- **A status page cannot be switched off**, and its link cannot be changed.
- **Before deploying behind a proxy**, set Express's `trust proxy` to the number of proxies. Without it
  the rate limits see every visitor as one client, so one busy visitor can block everyone.
- **Status pages are not cached.** Each view recalculates 24-hour uptime from the stored checks.

## AI development experience (Code0)

I used the [Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0)
for the tasks below. The initial application was built before I started using it.

| # | Task | How Code0 helped | What I verified myself | Outcome |
| - | ---- | ---------------- | ---------------------- | ------- |
| 1 | Understanding the scheduler | Explained how monitors are claimed and listed limitations | Ran the test suite | Identified a race between manual and scheduled checks |
| 2 | Fixing that race | Planned a conditional update with retry and added tests | Approved the plan and ran the tests | Overlapping checks handled |
| 3 | Response-time chart | Built the chart and its tests | Checked it with working and failing monitors | Failed checks are marked separately |
| 4 | Public status page | Built the route, page and tests, and ran a security review | Saw no URLs or errors on the page | Public page with name, status and uptime |
| 5 | Demo mode | Built a mock API, sample data and a GitHub Pages workflow | Merged the pull request and opened the live demo | Demo deployed |
| 6 | Dark mode | Added dark and light themes with a toggle | Checked the app in the browser | Dark by default |
