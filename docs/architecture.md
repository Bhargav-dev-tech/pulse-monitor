# Pulse architecture

The React dashboard loads monitor summaries from the Express API. The backend
performs scheduled and manual checks and calculates statistics.

```mermaid
flowchart LR
  UI[React dashboard] -->|REST| API[Express API]
  subgraph Node.js
    API -->|Manual check| Checks[Check service]
    Scheduler -->|Scheduled check| Checks
    Checks --> Policy[Destination validation]
    Policy --> Probe[HTTP probe]
  end
  API -->|Monitor configuration and statistics| DB[(MongoDB)]
  Scheduler -->|Due monitors| DB
  Checks -->|Observations| DB
  Probe -->|HTTP or HTTPS| Endpoint[Public endpoint]
```

## Current server lifecycle

1. Validate the listener settings and MongoDB URI prefix. The MongoDB driver
   handles detailed URI parsing. Startup errors omit driver messages because
   those can include connection details.
2. Wait for Mongoose to connect and initialize the model indexes before
   opening the HTTP listener. Server selection, connection setup, connection
   checkout and socket inactivity each have a five-second limit. Command
   buffering is disabled. The driver leaves read retries to callers such as
   the scheduler, which already backs off after a failure.
   [MongoDB Node.js driver timeout options](https://www.mongodb.com/docs/drivers/node/current/connect/connection-options/csot/)
3. Check the connection state and send a ping with a one-second timeout on
   each readiness request. This adds a database round trip but can detect an
   outage before the driver's connection state changes.
4. On SIGINT or SIGTERM, stop accepting requests and stop scheduling checks.
   Wait for active handlers and scheduled checks before disconnecting Mongoose.
   A ten-second deadline bounds shutdown.

## Monitor configuration

- Validate raw request fields before passing them to Mongoose, which can coerce
  values such as the string `"60"` into numbers. Only the name, URL, interval and
  enabled state are writable through the monitor input validator.
- Store the normalized URL using Node's URL parser. Use HTTP on port 80 or
  HTTPS on port 443. The URL can include a path. Credentials, query strings
  and fragments are rejected. DNS and connection checks belong to the probe.
- The unique URL index lets MongoDB reject duplicates even when two writes
  arrive together. The service maps a duplicate URL error to HTTP 409. The
  index on `{ enabled: 1, nextCheckAt: 1 }` supports querying enabled monitors
  in due-time order.
- The instance supports up to 50 monitors. Creation serializes the count and
  insert in one process so concurrent creates cannot both take the final slot.
- New enabled monitors are due immediately. Disabled monitors start with no
  due time. Pausing clears the due time. Resuming or changing an enabled
  monitor's URL makes it due immediately. Changing only the interval schedules
  the next check one new interval from the edit.
- A normalized URL change increments the target version. Mongoose tracks a
  separate internal revision for edits. When a save depends on an older revision,
  the database rejects it and the API returns 409. URL, target version and due
  time are written together in the same document.
- Deletion removes the monitor and its observations. If history cleanup fails,
  the deleted monitor has no history endpoint. Retrying the deletion retries
  cleanup, and the retention index also expires any remaining observations.

## HTTP probe

- Revalidate each URL and resolve both address families. Reject the destination
  if any returned address falls outside the public address policy. The policy
  uses `ipaddr.js` with additional special-purpose exclusions based on the
  [IANA IPv4 registry](https://www.iana.org/assignments/iana-ipv4-special-registry)
  and [IANA IPv6 registry](https://www.iana.org/assignments/iana-ipv6-special-registry).
- Dial one validated address directly, preferring the first IPv4 answer when
  present. Preserve the URL host for the HTTP Host header and certificate
  verification. HTTPS uses the DNS hostname for TLS SNI. Redirects, automatic
  address fallback and connection reuse are disabled.
  [OWASP SSRF prevention guidance](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- Use a single five-second deadline across DNS, connection setup and response
  headers. Limit response headers to 16 KiB and close the socket after reading
  the status. Latency measures that elapsed time. HTTP 2xx counts as up.
- Cancelled probes propagate cancellation so callers can discard that work.
  Other failures return classifications without raw DNS, socket or TLS details.
  Manual and scheduled checks persist observations through the same service.

## Check execution and history

- The execution guard reserves one of five slots before the first asynchronous
  operation and prevents two checks for the same monitor in this process.
  Manual checks are also limited to one recorded observation per monitor every
  ten seconds.
- Updates that submit a URL or enabled state and deletions block new checks,
  cancel any active probe and wait for its slot to be released. A result insert
  that has already started finishes before the mutation proceeds. This ordering
  keeps deletion from leaving results inserted after its cleanup.
- Observations carry the monitor ID and target version. History is queried for
  the current target version with an explicit seven-day cutoff. MongoDB's TTL
  index on `checkedAt` reclaims storage asynchronously.
  [MongoDB TTL indexes](https://www.mongodb.com/docs/manual/core/index-ttl/)

## Scheduler

- One asynchronous polling loop queries enabled monitors in due-time order.
  It skips busy monitors and selects at most the available number of slots.
  It waits for that batch to settle before polling again, so slow probes can
  delay dispatch. A failed database query backs off to a maximum delay of 30
  seconds and a successful poll restores the five-second delay.
- Each scheduled check re-reads its monitor under the shared guard. It advances
  the due time with an atomic update that matches the expected schedule and
  target. A concurrent reschedule can invalidate the update and skip the
  probe. Manual checks leave the scheduled due time alone.
  [MongoDB atomicity and concurrent writes](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/)
- The next due time is based on when the current check starts, which avoids
  replaying missed intervals on restart. If the observation write later fails,
  the due time stays advanced and the failure is logged without recording
  downtime. The scheduler uses process-local coordination and runs in one
  backend process.

## Status and statistics

- For enabled monitors, the latest retained check of either trigger sets the
  current status. A paused monitor still exposes its previous check time.
  Read the last check timestamp for freshness because the status reflects the
  last observation even when the scheduler is delayed.
- MongoDB joins each monitor to its latest observation and separately
  aggregates scheduled samples for the current target over a rolling 24 hours.
  The API reports the sample count and keeps uptime null until observations
  exist. Missed or cancelled checks contribute no sample.
  [MongoDB lookup](https://www.mongodb.com/docs/manual/reference/operator/aggregation/lookup/)
- Aggregate chart data in 15-minute UTC buckets. Global average latency uses
  the total latency across all successful samples divided by their count.
  Empty or failed-only buckets have null latency.
  [MongoDB date truncation](https://www.mongodb.com/docs/manual/reference/operator/aggregation/dateTrunc/)

## Testing and deployment boundaries

- Express initialization stays separate from startup so API tests can run
  without starting the scheduler.
- Both triggers share a per-monitor lock and a global concurrency limit. An
  in-memory lock only coordinates checks within one Node.js process.
- The management API is designed for local use. It checks that the Host header
  addresses the listener and accepts browser writes only from the same origin.
  The Vite proxy must preserve Host when forwarding those requests.
  [OWASP guidance on verifying request origins](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)

## Dashboard

- The browser requests the monitor summary list on the same origin. During
  development Vite forwards `/api` to Express while preserving the browser's
  Host header. [Vite development proxy](https://vite.dev/config/server-options#server-proxy)
- The dashboard refreshes every 15 seconds. One request can be active at a
  time, and cleanup aborts it. Refresh failures leave the last successful
  snapshot visible with an error message and its refresh time.
- The native monitor dialog submits only changed fields when editing. After a
  successful write, the dashboard applies the API's response and replaces any
  older list request. Manual checks refresh summaries even when the observation
  reports a down endpoint.
- Monitor details use a hash link that can be opened directly. The page loads
  the monitor, statistics and recent checks together, while the dashboard
  stops polling. Recharts loads with the details page and leaves gaps for
  buckets without successful latency measurements.
  [Recharts line options](https://recharts.github.io/en-US/api/Line/)
