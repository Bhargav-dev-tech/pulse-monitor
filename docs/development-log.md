# Development log

## M1 · Workspace foundation

Introduced private npm workspaces for the frontend and backend, a React preview
and shared lint and formatting rules. A single lockfile keeps both workspaces
installable from the repository root.

Verified the production build, linting and local Vite responses for the HTML,
JSX and CSS.

## M1 · Express health endpoint

Separated Express setup from the listening server. Added a local health route,
bounded JSON parsing and consistent error responses. The endpoint reports API
availability only until the database connection is implemented.

Six Vitest and Supertest cases passed for health, unknown routes, malformed JSON,
oversized payloads, unsupported encoding and unexpected asynchronous errors.
Starting the server separately also returned HTTP 200 from the health route.

## M1 · MongoDB and server lifecycle

Added validated environment settings and made the health route depend on a
MongoDB ping. The server waits for the initial connection and drains HTTP
requests before disconnecting.

All 23 automated tests passed. A separate local smoke test used an isolated
MongoDB 8.2.1 instance. Readiness returned 200 while connected and 503 after
MongoDB stopped. Invalid configuration, a port conflict and unavailable MongoDB
each caused startup to exit with code 1. SIGINT and SIGTERM both exited cleanly.

## M2 · Monitor schema and validation

Added the monitor model, input validation and database indexes. The model
normalizes URLs before saving them and assigns the initial schedule and target
version. HTTP routes and schedule updates will use this model in later increments.

The default suite passed 54 tests. With an isolated MongoDB instance, all 57
passed. The persistence tests read back a stored monitor, verified the due-time
index and observed a duplicate-key error on one of two concurrent writes.

## M2 · Monitor creation and retrieval

Added create, list and detail routes. Startup waits for the monitor indexes so
the first writes are subject to the unique URL constraint.

All 66 tests passed with isolated MongoDB. Concurrent duplicate POST requests
returned one HTTP 201 and one HTTP 409. Startup, readiness after a database
outage and signal-driven shutdown were also verified separately.

## M2 · Monitor updates and deletion

Completed monitor management with partial updates, pause and resume, and
deletion. Verified that URL edits advance the target version and that an edit
based on a stale revision cannot overwrite another edit or restore a deleted
monitor.

The default suite passed 61 tests. All 76 passed with isolated MongoDB, including
the scheduling, duplicate URL and concurrent mutation cases.

## M3 · HTTP probe and destination validation

Added a bounded HTTP and HTTPS probe with DNS validation, a direct connection
to a validated IP and hostname verification. The probe measures time to
response headers and classifies HTTP, DNS, connection, TLS, timeout and blocked
destination outcomes.

The default suite passed 92 tests. All 107 passed with isolated MongoDB.
A separate loopback HTTPS smoke test confirmed that the original host reached
the server in both the HTTP header and TLS SNI. Node rejected a certificate for
a mismatched hostname.

## M3 · Manual checks and history

Added manual execution, persisted observations, history reads and retention
indexes. Checks in flight are cancelled before a target edit, pause or deletion.
If an observation insert is already in progress, deletion waits for it before
removing the monitor and its history.

The default suite passed 99 tests. All 126 passed with isolated MongoDB,
including concurrent manual checks, cancellation, deletion during an insert
and the history cutoff. A schema check uncovered that network failures needed
an explicit nullable HTTP status validator. A persistence test now covers it.

## M3 · Scheduled checks

Added a polling scheduler that shares the manual check guard. Schedule
advancement compares the due time and target before writing, so a stale
selection cannot replace a newer schedule.

The default suite passed 104 tests. All 135 passed with isolated MongoDB.
A separate server smoke test created a monitor, observed a scheduled result,
triggered a manual check and verified both results after restart. The paused
monitor was skipped and both servers shut down cleanly.

## M4 · Monitor status and statistics

Added observed status to monitor list and detail responses plus a rolling
24-hour statistics endpoint. Uptime counts scheduled samples for the current
URL version. Latency averages use successful scheduled checks and the chart
keeps gaps where no healthy latency was recorded.

The default suite passed 108 tests. All 144 passed with isolated MongoDB.
The statistics tests verified 0% versus missing uptime, chart gaps, weighted
latency, and exclusion of manual, expired and previous-target samples.
A running server also returned a summary based on a manual result while the
statistics counted only the scheduled result.

## M4 · Backend resilience review

Enforced the 50-monitor cap for concurrent creates and added host and
same-origin checks to the local API. Replaced the readiness ping's ignored
driver timeout option with cancellation. Added per-stage database timeouts
and let the scheduler and UI handle read retries.

The default suite passed 113 tests. All 150 passed with isolated MongoDB.
While the database process was paused, readiness returned 503 in 1.01 seconds
and the monitor list returned 503 in 5.01 seconds. Readiness recovered after
the process resumed. A loopback HTTPS check verified certificate hostname
matching, and npm audit reported zero known vulnerabilities.

## M5 · Live monitor dashboard

Replaced the preview with a responsive monitor table and status summary.
The dashboard reads the same-origin API, refreshes every 15 seconds and
keeps the last loaded results if a refresh fails.

Six frontend tests passed, along with all 150 backend tests against isolated
MongoDB. A temporary Firefox run verified the empty dashboard and a
four-monitor fixture at 1360 and 390 pixels. It also verified that rows
remain visible during an API outage and update after recovery. The monitor
table scrolls inside its panel on mobile.

## M5 · Monitor management controls

Added an accessible monitor editor for creating, editing, pausing, resuming,
running a manual check and deleting monitors. Writes use the existing
same-origin API. Successful writes replace stale table requests. The form
keeps its draft and displays validation errors if a write is rejected.

All 11 frontend tests and 150 backend tests passed with isolated MongoDB.
Firefox verified keyboard dismissal, focus restoration, field errors, all
monitor actions and history removal after confirmed deletion.

## M5 · Check history and latency chart

Added a directly linked monitor details page with a 24-hour Recharts latency
chart and up to 20 recent checks. The line preserves gaps for missing latency.
Manual results update the history while uptime continues to use scheduled
checks. The chart code loads when a details page is opened.

All 15 frontend tests and 150 backend tests passed with isolated MongoDB.
Firefox verified chart gaps, history, a manual check, direct link reload and
the empty state at desktop and mobile sizes. A regression check caught an
issue restoring focus after deletion. The dialog now explicitly returns
focus to Add monitor when its opener is removed.
