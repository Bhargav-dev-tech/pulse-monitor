# Pulse · API uptime monitoring

Pulse monitors public HTTP endpoints and shows their latest status, 24-hour
uptime, latency and recent failures. You can create, edit, pause, resume and
delete monitors or run a manual check. Scheduled checks continue while the
dashboard is closed.

![Pulse dashboard showing monitor status, uptime and latency](docs/screenshots/dashboard.png)

Screenshots use seeded demo observations.
[Desktop monitor details](docs/screenshots/monitor-details.png) ·
[Mobile monitor details](docs/screenshots/monitor-details-mobile.png)

## Run with Docker Compose

Install Docker with Compose, then run from the repository root.

```sh
docker compose up --build
```

Open [http://localhost:5173](http://localhost:5173). Compose starts MongoDB,
the API and the Vite dashboard. MongoDB data persists in a named volume. Stop
the services with `docker compose down`. To also delete stored monitor data,
run `docker compose down -v`.

## Run locally

Use Node.js 24 or newer, npm and MongoDB. Start MongoDB on
`127.0.0.1:27017` or set `MONGODB_URI` for a development database.

```sh
npm ci
cp -n backend/.env.example backend/.env
npm run dev:backend
```

From a second terminal, run `npm run dev:frontend` and open the URL printed by
Vite, usually [http://localhost:5173](http://localhost:5173). If the backend
reports a missing URI, check `backend/.env`. Check database readiness at
`http://127.0.0.1:5000/api/v1/health`.

| Variable           | Default or example                                | Purpose                                                               |
| ------------------ | ------------------------------------------------- | --------------------------------------------------------------------- |
| `MONGODB_URI`      | `mongodb://127.0.0.1:27017/pulse` in the template | Required database URI                                                 |
| `HOST`             | `127.0.0.1`                                       | Backend bind address                                                  |
| `PORT`             | `5000`                                            | Backend HTTP port                                                     |
| `PULSE_API_TARGET` | `http://127.0.0.1:5000`                           | Optional Vite proxy target, set in the frontend command's environment |

Choose **Add monitor** with a public endpoint you control or have permission
to monitor. Select its name to open the chart and history. Choose **Run check**
for a manual result or **Manage** to edit, pause, resume or delete the monitor.

## Architecture

```mermaid
flowchart LR
  Dashboard[React dashboard] -->|REST| API[Express API]
  API -->|Manual check| Checks[Check service]
  Scheduler -->|Scheduled check| Checks
  API --> DB[(MongoDB)]
  Scheduler -->|Due monitors| DB
  Checks -->|Observations| DB
  Checks -->|Validated HTTP probe| Endpoint[Public endpoint]
```

- `backend/` contains Express, the scheduler and MongoDB models via Mongoose.
- `frontend/` contains the React dashboard, built with Vite and Recharts.
- `docs/` contains the architecture notes, milestone log, Code0 reviews and screenshots.

Run one backend instance per database. The local API binds to loopback by
default and has no authentication. Uptime estimates availability from completed
scheduled checks, so missed checks reduce the sample count. A MongoDB TTL index
expires check results after seven days. [Architecture and trade-offs](docs/architecture.md)

## API

Routes use the `/api/v1` prefix. JSON responses wrap results in `data` or
errors in `{ "error": { "code": "...", "message": "..." } }`.

| Method             | Path                            | Result                                           |
| ------------------ | ------------------------------- | ------------------------------------------------ |
| GET                | `/health`                       | `200` when MongoDB responds, otherwise `503`     |
| GET                | `/monitors`                     | Monitor summaries                                |
| POST               | `/monitors`                     | Created monitor, `201` and `Location`            |
| GET, PATCH, DELETE | `/monitors/:id`                 | Monitor details, update or delete with `204`     |
| GET, POST          | `/monitors/:id/checks`          | Recent results or a new manual result with `201` |
| GET                | `/monitors/:id/stats?range=24h` | Uptime and 15-minute latency buckets             |

Create a monitor with `name` and `url`. Optional fields are `intervalSeconds`
(30, 60, 300 or 900, defaults to 60) and `enabled` (defaults to true).
PATCH accepts changed fields. History defaults to 20 results and accepts a
`limit` from 1 to 100. Invalid input returns `400`, missing resources return
`404`, conflicts return `409`, and busy check slots or the manual cooldown
return `429`.

## Tests and development

```sh
npm test
npm run lint
npm run format:check
npm run build
```

Tests use Vitest, Supertest and React Testing Library. Lint and formatting
use ESLint and Prettier. For the full suite, set `PULSE_TEST_MONGODB_URI`
to a disposable MongoDB instance, such as
`PULSE_TEST_MONGODB_URI=mongodb://127.0.0.1:27017 npm test`.

All 165 tests passed with MongoDB 8.2.1 on Node.js 24 and 26. Firefox verified
the main monitor workflow. [Development log](docs/development-log.md)

I used Code0 to trace monitor creation, scheduler coordination and the latency
chart, then checked the findings against the source and tests.
[Three Code0 reviews](docs/code0-experience.md)
