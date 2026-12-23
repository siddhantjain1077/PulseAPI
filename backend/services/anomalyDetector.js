/**
 * Statistical anomaly detection over an endpoint's recent checks.
 * `detectAnomalies` is pure; `recordAnomalies` keeps one open event per endpoint and type.
 */
const db = require("../config/db");

const HISTORY_SIZE = 160;
const MIN_BASELINE = 20;
const SPIKE_Z = 3;
const SEVERE_Z = 6;
// Jitter on a fast endpoint is not an anomaly: ignore changes smaller than this.
const MIN_DELTA_MS = 100;
const SHIFT_WINDOW = 10;
const SHIFT_RATIO = 1.5;
const THRESHOLD_STREAK = 3;
const ERROR_WINDOW = 20;
const ERROR_RATE_ALERT = 0.2;

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const standardDeviation = (values, average = mean(values)) =>
  Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / values.length);

const round = (value) => Math.round(value * 100) / 100;

/**
 * @param checks newest first: { status, response_time }
 * @param options.latencyThresholdMs user-defined limit, or null
 */
const detectAnomalies = (checks, { latencyThresholdMs = null } = {}) => {
  const anomalies = [];
  // Failed checks measure the timeout or the error path, not the API, so they are left out of latency.
  const latencies = checks
    .filter((check) => check.status === "UP" && check.response_time != null)
    .map((check) => Number(check.response_time));
  const latestIsUp = checks[0]?.status === "UP";

  if (latestIsUp && latencyThresholdMs && latencies.length >= THRESHOLD_STREAK) {
    const recent = latencies.slice(0, THRESHOLD_STREAK);
    if (recent.every((value) => value > latencyThresholdMs)) {
      anomalies.push({
        type: "LATENCY_THRESHOLD",
        severity: Math.min(...recent) > latencyThresholdMs * 2 ? "HIGH" : "MEDIUM",
        observed: round(mean(recent)),
        baseline: latencyThresholdMs,
        message: `Last ${THRESHOLD_STREAK} checks averaged ${Math.round(mean(recent))} ms, above the ${latencyThresholdMs} ms limit.`,
      });
    }
  }

  if (latestIsUp && latencies.length >= MIN_BASELINE + 1) {
    const [current, ...rest] = latencies;
    const baseline = rest.slice(0, 60);
    const average = mean(baseline);
    // Floor the deviation so a perfectly steady endpoint does not alert on a tiny change.
    const deviation = Math.max(standardDeviation(baseline, average), average * 0.05, 1);
    const z = (current - average) / deviation;
    if (z >= SPIKE_Z && current - average >= MIN_DELTA_MS) {
      anomalies.push({
        type: "LATENCY_SPIKE",
        severity: z >= SEVERE_Z ? "MEDIUM" : "LOW",
        observed: current,
        baseline: round(average),
        message: `Response took ${current} ms, ${z.toFixed(1)} standard deviations above the ${Math.round(average)} ms average of the previous ${baseline.length} checks.`,
      });
    }
  }

  if (latencies.length >= SHIFT_WINDOW + MIN_BASELINE) {
    const recent = mean(latencies.slice(0, SHIFT_WINDOW));
    const baseline = mean(latencies.slice(SHIFT_WINDOW, SHIFT_WINDOW + 100));
    // The median guards against one large spike dragging the window's average up.
    const sorted = latencies.slice(0, SHIFT_WINDOW).sort((a, b) => a - b);
    const median = (sorted[SHIFT_WINDOW / 2 - 1] + sorted[SHIFT_WINDOW / 2]) / 2;
    if (Math.min(recent, median) >= baseline * SHIFT_RATIO && median - baseline >= MIN_DELTA_MS) {
      anomalies.push({
        type: "LATENCY_SHIFT",
        severity: recent >= baseline * 3 ? "HIGH" : "MEDIUM",
        observed: round(recent),
        baseline: round(baseline),
        message: `Average over the last ${SHIFT_WINDOW} successful checks is ${Math.round(recent)} ms, up from ${Math.round(baseline)} ms.`,
      });
    }
  }

  if (checks.length >= ERROR_WINDOW * 2) {
    const failureRate = (rows) => rows.filter((check) => check.status !== "UP").length / rows.length;
    const recent = failureRate(checks.slice(0, ERROR_WINDOW));
    const baseline = failureRate(checks.slice(ERROR_WINDOW));
    if (recent >= ERROR_RATE_ALERT && recent >= baseline * 2) {
      anomalies.push({
        type: "ERROR_RATE",
        severity: recent >= 0.5 ? "HIGH" : "MEDIUM",
        observed: round(recent * 100),
        baseline: round(baseline * 100),
        message: `${Math.round(recent * 100)}% of the last ${ERROR_WINDOW} checks failed, compared with ${Math.round(baseline * 100)}% before that.`,
      });
    }
  }

  return anomalies;
};

const recordAnomalies = async (endpointId, anomalies) => {
  for (const anomaly of anomalies) {
    await db.query(
      `INSERT INTO anomaly_events (endpoint_id, type, severity, observed_value, baseline_value, message)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (endpoint_id, type) WHERE status = 'OPEN' DO UPDATE SET
         severity = EXCLUDED.severity,
         observed_value = EXCLUDED.observed_value,
         message = EXCLUDED.message,
         occurrences = anomaly_events.occurrences + 1,
         last_seen_at = NOW()`,
      [endpointId, anomaly.type, anomaly.severity, anomaly.observed, anomaly.baseline, anomaly.message]
    );
  }
  await db.query(
    `UPDATE anomaly_events SET status = 'RESOLVED', resolved_at = NOW()
     WHERE endpoint_id = $1 AND status = 'OPEN' AND NOT (type = ANY($2::text[]))`,
    [endpointId, anomalies.map((anomaly) => anomaly.type)]
  );
};

const evaluateEndpoint = async (endpoint) => {
  const { rows } = await db.query(
    `SELECT status, response_time FROM api_logs
     WHERE endpoint_id = $1 ORDER BY checked_at DESC, id DESC LIMIT ${HISTORY_SIZE}`,
    [endpoint.id]
  );
  const anomalies = detectAnomalies(rows, { latencyThresholdMs: endpoint.latency_threshold_ms });
  await recordAnomalies(endpoint.id, anomalies);
  return anomalies;
};

module.exports = { detectAnomalies, recordAnomalies, evaluateEndpoint, mean, standardDeviation };
