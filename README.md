# Pulse

Pulse is an API monitoring project for developers who need to see which endpoints
are available, how quickly they respond and how their health changes over time.

Pulse has a live React dashboard for monitor status, 24-hour uptime, latency
and check history. Use it to manage monitors and run manual checks. The
Express API keeps running scheduled checks while the browser is closed.

## Run locally

Use Node.js 24 or newer with npm and a
[MongoDB version supported by Mongoose 9](https://mongoosejs.com/docs/compatibility.html).
Pulse was tested on MongoDB 8.2.1. Start a local MongoDB instance on port
27017 or supply a connection string for a dedicated development database.
From the repository root, install dependencies and create the local settings
file if it does not already exist.

```sh
npm ci
cp -n backend/.env.example backend/.env
```

Run `npm run dev:backend` after checking the settings. In a second terminal, run
`npm run dev:frontend` and open the URL printed by Vite. The dashboard uses
the API through Vite's same-origin proxy. Stop each process with Ctrl+C.

The proxy defaults to `http://127.0.0.1:5000`. Set `PULSE_API_TARGET` in the
frontend command's environment if the backend runs on a different address.
For example, use `PULSE_API_TARGET=http://127.0.0.1:5001 npm run dev:frontend`
if the backend port is 5001.

Choose **Add monitor** to register an endpoint. Select a monitor's name to
open its 24-hour latency chart and the 20 most recent checks. Run a manual
check from that page to refresh its history. Use **Manage** on the dashboard
to edit, pause, resume or delete a monitor. Confirming deletion also removes
its check history.

### Backend settings

The backend scripts load `backend/.env` when present. Shell variables take
precedence. Keep credentials in local settings and leave the API on loopback
because it has no authentication.

The local API accepts requests addressed to the listener. Browser writes must
use the same origin. A local development proxy should preserve the browser's
`Host` header. Command-line clients can use the API directly.

| Variable      | Default     | Purpose                                                    |
| ------------- | ----------- | ---------------------------------------------------------- |
| `MONGODB_URI` | Required    | MongoDB URI, for example `mongodb://127.0.0.1:27017/pulse` |
| `HOST`        | `127.0.0.1` | IP address or `localhost` for the HTTP listener            |
| `PORT`        | `5000`      | HTTP port from 1 to 65535                                  |

## API

Run `curl -i http://127.0.0.1:5000/api/v1/health` to check readiness. The API
starts listening after MongoDB connects. A successful database ping returns
HTTP 200 with the following body.

```json
{ "data": { "status": "ok" } }
```

If MongoDB becomes unavailable, the API returns HTTP 503 with
`{ "error": { "code": "DATABASE_UNAVAILABLE", "message": "Database unavailable." } }`.
Readiness describes Pulse itself, independent of any monitored endpoints.

Unknown routes return 404. The JSON parser rejects malformed bodies (400),
bodies over 16 KiB (413) and unsupported encodings including compression (415).

### Monitors

| Method and path               | Response                                             |
| ----------------------------- | ---------------------------------------------------- |
| `POST /api/v1/monitors`       | 201 with the created monitor and a `Location` header |
| `GET /api/v1/monitors`        | 200 with a list of monitors, newest first            |
| `GET /api/v1/monitors/:id`    | 200 with a single monitor                            |
| `PATCH /api/v1/monitors/:id`  | 200 with the updated monitor                         |
| `DELETE /api/v1/monitors/:id` | 204 with an empty response                           |

Create a monitor with a name and an absolute HTTP or HTTPS URL.

```sh
curl -i http://127.0.0.1:5000/api/v1/monitors \
  -H 'Content-Type: application/json' \
  -d '{"name":"Product API","url":"https://api.example.com/health"}'
```

The optional `intervalSeconds` accepts 30, 60, 300 or 900 seconds and defaults
to 60. The optional `enabled` flag defaults to `true`. Successful responses wrap
records in `data`. Disabled monitors show `PAUSED`. Enabled monitors show
`PENDING` until the current URL has a retained result. Then the latest result,
including a manual check, sets the status to `UP` or `DOWN`. The response also
includes the last check time and the latest latency when that check succeeded.

Send a JSON object with the fields to change in a PATCH request. Send
`{"enabled":false}` to pause or `{"enabled":true}` to resume. A resume or URL
change makes an enabled monitor due immediately. An interval-only change
schedules the next check one new interval after the edit.

Invalid configuration or malformed IDs return 400. A valid ID with no matching
monitor returns 404. Database connection errors and timeouts return 503.

A duplicate normalized URL or a conflicting edit returns 409. Reload the
monitor before retrying a conflicting edit.

One backend process supports up to 50 monitors. At capacity, creation returns
409 with `MONITOR_LIMIT_REACHED`. Deleting a monitor frees a slot.

### Health checks

| Method and path                    | Response                                   |
| ---------------------------------- | ------------------------------------------ |
| `POST /api/v1/monitors/:id/checks` | 201 with a recorded manual observation     |
| `GET /api/v1/monitors/:id/checks`  | 200 with recent observations, newest first |
| `GET /api/v1/monitors/:id/stats`   | 200 with 24-hour summary and chart data    |

The manual request takes no configuration. A recorded timeout, blocked
destination or unhealthy HTTP response still returns 201 with status `DOWN`
and a sanitized `errorCode`. Paused, busy or cancelled checks return 409. When
all five check slots are busy or a manual check was recorded in the past ten
seconds for this monitor, the API returns 429.

History is limited to the current URL version and the last seven days. The
`limit` query parameter defaults to 20 and accepts 1 to 100.

The stats endpoint defaults to `range=24h`. Uptime is the percentage of
completed scheduled checks that succeeded for the current URL. When no
scheduled checks exist in that window, uptime is `null`. Failed and missing
samples yield gaps in the latency chart, which uses 15-minute UTC buckets.
Average latency uses successful scheduled checks only. Monitor lists and
details include the same 24-hour uptime, average latency and sample count.

The scheduler starts with the API and polls every five seconds when idle.
Enabled monitors are checked in due-time order using the same five slots as
manual checks. A restart resumes from the due times stored in MongoDB. An
overdue monitor gets one check and is then scheduled from the current time.
Run one backend process per database. The check guard is process-local.

## Development

| Command                 | Purpose                                  |
| ----------------------- | ---------------------------------------- |
| `npm test`              | Run all available workspace test suites  |
| `npm run test:backend`  | Run backend unit and integration tests   |
| `npm run test:frontend` | Run the dashboard tests in jsdom         |
| `npm run lint`          | Check JavaScript and JSX with ESLint     |
| `npm run format:check`  | Check formatting with Prettier           |
| `npm run format`        | Apply Prettier formatting                |
| `npm run build`         | Build the frontend into `frontend/dist/` |

The root npm workspace manages a single lockfile for `frontend/` (React and Vite)
and `backend/` (Express and Mongoose). Vitest runs the tests. Supertest sends
requests to Express using temporary ports. The default suite simulates database
readiness and runs without MongoDB or a development server. Probe tests use
controlled DNS answers and loopback HTTP fixtures.

The frontend tests use React Testing Library to check updates visible to
users, including initial loading, empty results and recovery after an API
error. They use controlled API responses.

To include the MongoDB persistence and API integration tests, set
`PULSE_TEST_MONGODB_URI` to a disposable MongoDB instance. Each suite creates and
drops its own randomly named database on that instance. Scheduler unit tests
use fake timers so the default test run does not wait for real check intervals.

```sh
PULSE_TEST_MONGODB_URI=mongodb://127.0.0.1:27017 npm test
```

## Project notes

- [Architecture and design decisions](docs/architecture.md)
- [Development log](docs/development-log.md)
- [Code0 experience](docs/code0-experience.md)
