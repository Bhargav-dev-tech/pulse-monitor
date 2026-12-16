# Pulse architecture

The React preview and Express API currently run independently. The diagram
shows the planned single-instance application once monitoring is implemented.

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

## Design decisions

- Express initialization stays separate from startup so API tests can run
  without starting the scheduler.
- Both triggers share a per-monitor lock and a global concurrency limit. An
  in-memory lock only coordinates checks within one Node.js process.
- Every probe must validate the destination and connect to an approved address
  while preserving TLS hostname verification. Redirects stay disabled.
- Separate monitor and observation collections allow a seven-day TTL on
  observations. A URL change starts a new target version for statistics.
- Uptime measures the share of successful scheduled checks over the last 24
  hours. Manual observations appear in history and cannot inflate uptime.
