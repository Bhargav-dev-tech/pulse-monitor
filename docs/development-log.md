# Development log

## Milestones

- **M1 · Foundation.** Set up npm workspaces, separated Express app creation
  from startup, and added MongoDB readiness and graceful shutdown. The 23
  tests and a local smoke run covered invalid startup settings, database outage
  and clean shutdown on SIGINT and SIGTERM.
- **M2 · Monitor management.** Added the schema, URL normalization, indexes
  and CRUD. All 76 tests passed with MongoDB. Tests covered concurrent
  duplicates, stale edits and schedule changes.
- **M3 · Health checks.** Added the bounded probe, manual and scheduled checks,
  cancellation and retention. All 135 tests passed with MongoDB. A persistence
  test caught the need to allow a null HTTP status on network failure. A local
  HTTPS smoke check verified hostname validation.
- **M4 · Statistics and resilience.** Added rolling uptime and latency,
  enforced the monitor cap, and bounded database waits. All 150 backend tests
  passed. During a database outage, readiness returned `503` in about a second
  and recovered when MongoDB resumed.
- **M5 · Dashboard.** Added monitor management, a latency chart and history.
  Firefox checks caught a focus restoration bug after deletion. The dialog
  now returns focus to **Add monitor** when the original button is gone.

## Final verification

- **M6 · Clean source run.** Verified commit `20f6906` on Node.js 26.13.1 and
  MongoDB 8.2.1. All 150 backend and 15 frontend tests passed, along with
  lint, formatting and the production build.
- **Firefox.** Created a monitor, recorded scheduled and manual checks, paused
  it, restarted Express and confirmed persistence. Deletion removed the monitor
  and its history. The test used a blocked loopback destination. A seeded dataset
  verified chart gaps, direct links and desktop and mobile layouts.
- **M7 · Submission.** Repeated the full suite, lint, formatting and build on
  Node.js 24.24.0. Captured the demo screenshots and documented three real
  Code0 reviews. I checked the source and tests for each review. The coding
  assistant separately cross-checked the findings and reran the suite with
  isolated MongoDB. [Code0 activity record](code0-experience.md)
