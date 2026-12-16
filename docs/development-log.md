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
