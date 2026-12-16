# Code0 development experience

During final verification, I used Code0 Chat in VS Code to review three Pulse
workflows. I checked the findings against the source and tests. All 165 tests
passed, and the reviews required no application changes.

## 1. Monitor creation

> Trace monitor creation from the React form to MongoDB. Where are inputs, duplicate URLs and the 50-monitor limit handled?

Code0 traced validation through Express and identified the MongoDB unique URL
index and process-local creation queue. I checked the service, schema and
concurrent-create tests. Equivalent URLs returned one HTTP 409, and two
requests competing for the final slot left 50 monitors.
[Service](../backend/src/services/monitor.service.js#L23) ·
[Tests](../backend/tests/integration/monitor.api.test.js#L170)

## 2. Scheduler coordination

> Trace a scheduled check. Show where manual checks share the guard and what happens when a monitor is paused or deleted mid-check.

Code0 found the shared guard for scheduled and manual checks. I reviewed the
guard and tests for overlap, cancellation and deletion. Pausing cancels an
active probe. Deletion waits for an insert in progress before clearing history.
[Activity guard](../backend/src/services/monitorActivity.js#L37) ·
[Tests](../backend/tests/integration/check.api.test.js#L119)

## 3. Uptime and latency chart

> Trace the 24-hour uptime and latency chart. Show how manual checks and missing buckets are handled, and point me to the tests.

Code0 found that scheduled checks drive uptime and that manual checks can
update the latest status. I checked the aggregation, chart configuration and
backend and frontend tests. Missing latency values leave visible gaps.
[Aggregation](../backend/src/services/statistics.service.js#L91) ·
[Chart](../frontend/src/components/LatencyChart.jsx#L79) ·
[API tests](../backend/tests/integration/statistics.api.test.js#L65) ·
[Frontend tests](../frontend/tests/monitor-details.test.jsx#L108)
