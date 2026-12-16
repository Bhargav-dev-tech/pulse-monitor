# Pulse architecture

The dashboard calls Express on the same origin. One backend process owns the
API, scheduler and check guard. MongoDB stores monitor configuration and
observations. [System diagram](../README.md#architecture)

## Server and dashboard

Express app creation is separate from startup so API tests can run without the
scheduler. Startup connects to MongoDB and initializes indexes before listening.
Readiness pings MongoDB with a one-second deadline. Shutdown stops new requests
and scheduler work, then drains active work before disconnecting, subject to a
ten-second deadline.

The local API validates the request host and browser write origin. Vite preserves
the Host header when proxying `/api`. The dashboard refreshes every 15 seconds
and keeps the last successful snapshot visible if a refresh fails. A direct
monitor link loads its details, stats and recent checks together.

## Monitors and scheduling

- The API validates fields before Mongoose can coerce them. A unique index
  enforces normalized URL uniqueness. A process-local queue serializes counting
  and inserting monitors at the 50-monitor limit.
- The scheduler reads enabled monitors in due-time order using an index on
  `enabled` and `nextCheckAt`. It skips busy monitors, waits for each batch to
  settle, and backs off on database errors. Slow probes can delay the next poll.
- Scheduled and manual checks share a per-monitor guard and five concurrent
  slots. Manual checks have a ten-second cooldown. Scheduled checks advance
  the due time atomically before probing, so a stale poll cannot overwrite a
  newer schedule. Restarting runs one overdue check per monitor.
- Pausing clears the due time. Resuming or changing an enabled monitor's URL
  makes it due immediately. Pausing, changing the URL or deleting a monitor
  cancels an active probe and waits for any result insert already started.
  Deletion then clears the monitor and its history.

## HTTP probe

The probe accepts HTTP and HTTPS on their default ports. It resolves IPv4 and
IPv6, rejects private and special-purpose destinations, and connects directly
to one validated address. HTTPS still verifies the original hostname. Redirects
and address fallback are disabled.

One five-second deadline covers DNS through response headers. The header limit
is 16 KiB, and HTTP 2xx counts as up. Latency measures time to response headers.
Results expose failure categories such as timeout or TLS error and omit raw
network error details.

## History and statistics

A URL change increments the target version so previous endpoints' results stay
out of the current view. Queries apply a seven-day cutoff, and a MongoDB TTL
index reclaims storage asynchronously.

The latest manual or scheduled observation sets the status for an enabled
monitor. Uptime uses completed scheduled checks for the current target over
24 hours. The sample count shows how many checks contributed, and uptime is
null when there are none. Average latency uses successful scheduled checks.
The chart groups them into 15-minute buckets and leaves gaps for empty or
failed-only buckets.

## Deployment limits

The check guard and monitor cap coordinate work within one process. The API
is intended for local use and has no authentication. Public deployment would
need access controls and network egress policy.
