import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCheckTime, formatLatency } from '../format/monitors.js';

const axisTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const TICK_INTERVAL_MS = 6 * 60 * 60 * 1000;

function timeTicks(points) {
  const first = points[0].time;
  const last = points.at(-1).time;
  const ticks = [];
  for (
    let time = Math.ceil(first / TICK_INTERVAL_MS) * TICK_INTERVAL_MS;
    time <= last;
    time += TICK_INTERVAL_MS
  ) {
    ticks.push(time);
  }
  return ticks.length > 0 ? ticks : [first, last];
}

export function LatencyChart({ series }) {
  const hasLatency = series.some((bucket) => bucket.averageLatencyMs !== null);
  const points = series.map((bucket) => ({ ...bucket, time: Date.parse(bucket.timestamp) }));

  return (
    <section className="endpoints" aria-labelledby="latency-chart-title">
      <div className="section-heading">
        <h2 id="latency-chart-title">Response time</h2>
        <span className="section-meta">Last 24 hours</span>
      </div>
      {hasLatency ? (
        <>
          <div className="latency-chart" role="figure" aria-labelledby="latency-chart-title">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <LineChart
                accessibilityLayer
                data={points}
                margin={{ top: 12, right: 16, bottom: 8, left: 0 }}
              >
                <CartesianGrid stroke="#e1e6ef" vertical={false} />
                <XAxis
                  dataKey="time"
                  type="number"
                  domain={['dataMin', 'dataMax']}
                  ticks={timeTicks(points)}
                  tickFormatter={(value) => axisTime.format(value)}
                  minTickGap={20}
                  tick={{ fill: '#526178', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  width={60}
                  domain={[0, (maximum) => Math.max(10, Math.ceil(maximum / 10) * 10)]}
                  tick={{ fill: '#526178', fontSize: 11 }}
                  tickFormatter={formatLatency}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  labelFormatter={formatCheckTime}
                  formatter={(value) => [formatLatency(value), 'Average latency']}
                />
                <Line
                  type="linear"
                  dataKey="averageLatencyMs"
                  name="Average latency"
                  stroke="#3f48a8"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#3f48a8', strokeWidth: 0 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="table-note chart-note">
            15-minute averages of successful scheduled checks. Gaps indicate missing latency.
          </p>
        </>
      ) : (
        <p className="table-state">No successful scheduled checks in the last 24 hours.</p>
      )}
    </section>
  );
}
