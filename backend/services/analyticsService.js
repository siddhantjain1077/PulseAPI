/**
 * Read models over recorded checks. Everything is computed from api_logs, incidents and
 * anomaly_events; the API, reports and AI context share these functions so they cannot disagree.
 *
 * Uptime counts UP and AUTH_FAILED as available, matching endpoints.uptime_percentage: the API
 * answered. Error rate counts every check that was not UP.
 */
const db = require("../config/db");
const { redactUrl } = require("../utils/redact");

const number = (value, digits = 2) => (value == null ? null : Number(Number(value).toFixed(digits)));
const percent = (part, total) => (Number(total) ? number((Number(part) / Number(total)) * 100) : null);

const STATS = `
  COUNT(*) AS checks,
  COUNT(*) FILTER (WHERE l.status IN ('UP', 'AUTH_FAILED')) AS available,
  COUNT(*) FILTER (WHERE l.status <> 'UP') AS failures,
  AVG(l.response_time) FILTER (WHERE l.status = 'UP') AS avg_ms,
  percentile_cont(0.95) WITHIN GROUP (ORDER BY l.response_time) FILTER (WHERE l.status = 'UP') AS p95_ms`;

const toStats = (row = {}) => ({
  checks: Number(row.checks || 0),
  failures: Number(row.failures || 0),
  uptime: percent(row.available, row.checks),
  errorRate: percent(row.failures, row.checks),
  avgResponseMs: number(row.avg_ms, 0),
  p95ResponseMs: number(row.p95_ms, 0),
});

const windowStats = async (userId, range, { endpointId = null, previous = false } = {}) => {
  const { rows } = await db.query(
    `SELECT ${STATS}
     FROM api_logs l JOIN endpoints e ON e.id = l.endpoint_id
     WHERE e.user_id = $1 AND ($2::int IS NULL OR e.id = $2)
       AND l.checked_at > NOW() - make_interval(hours => $3::int)
       AND l.checked_at <= NOW() - make_interval(hours => $4::int)`,
    [userId, endpointId, range.hours * (previous ? 2 : 1), previous ? range.hours : 0]
  );
  return toStats(rows[0]);
};

const series = async (userId, range, endpointId = null) => {
  const seconds = range.bucketMinutes * 60;
  const { rows } = await db.query(
    `SELECT FLOOR(EXTRACT(EPOCH FROM l.checked_at) / $4::int) AS bucket, ${STATS}
     FROM api_logs l JOIN endpoints e ON e.id = l.endpoint_id
     WHERE e.user_id = $1 AND ($2::int IS NULL OR e.id = $2)
       AND l.checked_at > NOW() - make_interval(hours => $3::int)
     GROUP BY bucket ORDER BY bucket`,
    [userId, endpointId, range.hours, seconds]
  );
  const byBucket = new Map(rows.map((row) => [Number(row.bucket), row]));
  const last = Math.floor(Date.now() / 1000 / seconds);
  const count = Math.ceil((range.hours * 60) / range.bucketMinutes);
  // Empty buckets stay in the series so gaps in monitoring show as gaps.
  return Array.from({ length: count }, (_, index) => {
    const bucket = last - count + 1 + index;
    return { time: new Date(bucket * seconds * 1000).toISOString(), ...toStats(byBucket.get(bucket)) };
  });
};

const endpointStats = async (userId, range) => {
  const { rows } = await db.query(
    `SELECT e.id, e.name, e.url, e.method, e.category, e.status AS current_status, e.monitoring_enabled,
            e.last_checked_at, e.response_time AS latest_ms, s.*, recent.checks AS recent_checks,
            (SELECT COUNT(*) FROM incidents i WHERE i.endpoint_id = e.id
               AND (i.started_at > NOW() - make_interval(hours => $2::int) OR i.status = 'ONGOING')) AS incidents
     FROM endpoints e
     LEFT JOIN LATERAL (
       SELECT ${STATS} FROM api_logs l
       WHERE l.endpoint_id = e.id AND l.checked_at > NOW() - make_interval(hours => $2::int)
     ) s ON TRUE
     LEFT JOIN LATERAL (
       SELECT json_agg(json_build_object('status', r.status, 'ms', r.response_time, 'at', r.checked_at) ORDER BY r.checked_at) AS checks
       FROM (SELECT status, response_time, checked_at FROM api_logs
             WHERE endpoint_id = e.id ORDER BY checked_at DESC LIMIT 30) r
     ) recent ON TRUE
     WHERE e.user_id = $1
     ORDER BY e.name`,
    [userId, range.hours]
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    url: redactUrl(row.url),
    method: row.method,
    category: row.category || "General",
    status: row.current_status,
    monitoringEnabled: row.monitoring_enabled,
    lastCheckedAt: row.last_checked_at,
    latestResponseMs: row.latest_ms,
    incidents: Number(row.incidents),
    ...toStats(row),
    // json_build_object renders a zone-less timestamp; the column is UTC.
    recent: (row.recent_checks || []).map((check) => ({ ...check, at: `${check.at}Z` })),
  }));
};

const INCIDENT_COLUMNS = `
  i.id, i.endpoint_id, i.title, i.status, i.severity, i.failure_type, i.status_code, i.error_message,
  i.started_at, i.resolved_at, i.duration_minutes, i.failed_checks, i.last_failure_at, i.acknowledged_at,
  i.root_cause, i.resolution_notes, e.name AS endpoint_name`;

const incidentsInRange = async (userId, range, { endpointId = null, limit = 50 } = {}) =>
  (await db.query(
    `SELECT ${INCIDENT_COLUMNS}
     FROM incidents i JOIN endpoints e ON e.id = i.endpoint_id
     WHERE e.user_id = $1 AND ($2::int IS NULL OR e.id = $2)
       AND (i.started_at > NOW() - make_interval(hours => $3::int) OR i.status = 'ONGOING')
     ORDER BY (i.status = 'ONGOING') DESC, i.started_at DESC LIMIT $4`,
    [userId, endpointId, range.hours, limit]
  )).rows;

const countIncidents = async (userId, range) => {
  const { rows } = await db.query(
    `SELECT COUNT(*) FILTER (WHERE i.status = 'ONGOING') AS ongoing,
            COUNT(*) AS total,
            AVG(EXTRACT(EPOCH FROM (i.resolved_at - i.started_at)) / 60) FILTER (WHERE i.status = 'RESOLVED') AS mttr
     FROM incidents i JOIN endpoints e ON e.id = i.endpoint_id
     WHERE e.user_id = $1
       AND (i.started_at > NOW() - make_interval(hours => $2::int) OR i.status = 'ONGOING')`,
    [userId, range.hours]
  );
  return { ongoing: Number(rows[0].ongoing), total: Number(rows[0].total), meanMinutesToResolve: number(rows[0].mttr, 1) };
};

const listAnomalies = async (userId, { endpointId = null, status = null, hours = 720, limit = 50 } = {}) =>
  (await db.query(
    `SELECT a.*, e.name AS endpoint_name
     FROM anomaly_events a JOIN endpoints e ON e.id = a.endpoint_id
     WHERE e.user_id = $1 AND ($2::int IS NULL OR e.id = $2) AND ($3::text IS NULL OR a.status = $3)
       AND (a.last_seen_at > NOW() - make_interval(hours => $4::int) OR a.status = 'OPEN')
     ORDER BY (a.status = 'OPEN') DESC, a.last_seen_at DESC LIMIT $5`,
    [userId, endpointId, status, hours, limit]
  )).rows.map((row) => ({
    ...row,
    observed_value: Number(row.observed_value),
    baseline_value: row.baseline_value == null ? null : Number(row.baseline_value),
  }));

const errorBreakdown = async (userId, range, endpointId = null) =>
  (await db.query(
    `SELECT l.failure_type, l.status_code, COUNT(*) AS count, COUNT(DISTINCT l.endpoint_id) AS endpoints,
            MAX(l.checked_at) AS last_seen
     FROM api_logs l JOIN endpoints e ON e.id = l.endpoint_id
     WHERE e.user_id = $1 AND ($2::int IS NULL OR e.id = $2) AND l.status <> 'UP'
       AND l.checked_at > NOW() - make_interval(hours => $3::int)
     GROUP BY l.failure_type, l.status_code ORDER BY count DESC LIMIT 20`,
    [userId, endpointId, range.hours]
  )).rows.map((row) => ({ ...row, count: Number(row.count), endpoints: Number(row.endpoints) }));

/** Worst first. Endpoints with nothing wrong are left out. */
const rankProblems = (endpoints, anomalies) => {
  const openAnomalies = new Map();
  for (const anomaly of anomalies.filter((item) => item.status === "OPEN")) {
    openAnomalies.set(anomaly.endpoint_id, (openAnomalies.get(anomaly.endpoint_id) || 0) + 1);
  }
  return endpoints
    .map((endpoint) => ({ ...endpoint, openAnomalies: openAnomalies.get(endpoint.id) || 0 }))
    .filter((endpoint) => endpoint.failures > 0 || endpoint.openAnomalies > 0 || ["DOWN", "AUTH_FAILED"].includes(endpoint.status))
    .sort((a, b) =>
      (b.errorRate || 0) - (a.errorRate || 0) ||
      b.openAnomalies - a.openAnomalies ||
      (b.p95ResponseMs || 0) - (a.p95ResponseMs || 0));
};

const getOverview = async (userId, range) => {
  const [current, previous, timeline, endpoints, incidents, recentIncidents, anomalies] = await Promise.all([
    windowStats(userId, range),
    windowStats(userId, range, { previous: true }),
    series(userId, range),
    endpointStats(userId, range),
    countIncidents(userId, range),
    incidentsInRange(userId, range, { limit: 6 }),
    listAnomalies(userId, { hours: range.hours, limit: 20 }),
  ]);
  const countStatus = (status) => endpoints.filter((endpoint) => endpoint.status === status).length;
  const health = { up: countStatus("UP"), down: countStatus("DOWN"), authFailed: countStatus("AUTH_FAILED") };
  return {
    range: range.key,
    totals: {
      endpoints: endpoints.length,
      ...health,
      unknown: endpoints.length - health.up - health.down - health.authFailed,
      paused: endpoints.filter((endpoint) => !endpoint.monitoringEnabled).length,
    },
    current,
    previous,
    incidents,
    series: timeline,
    endpoints,
    problems: rankProblems(endpoints, anomalies).slice(0, 5),
    recentIncidents,
    anomalies,
  };
};

const getEndpointAnalytics = async (userId, endpointId, range) => {
  const [current, previous, timeline, incidents, anomalies, errors] = await Promise.all([
    windowStats(userId, range, { endpointId }),
    windowStats(userId, range, { endpointId, previous: true }),
    series(userId, range, endpointId),
    incidentsInRange(userId, range, { endpointId, limit: 20 }),
    listAnomalies(userId, { endpointId, hours: range.hours, limit: 20 }),
    errorBreakdown(userId, range, endpointId),
  ]);
  return { range: range.key, current, previous, series: timeline, incidents, anomalies, errors };
};

const getReport = async (userId, range) => {
  const [current, previous, timeline, endpoints, incidentCounts, incidents, errors, anomalies] = await Promise.all([
    windowStats(userId, range),
    windowStats(userId, range, { previous: true }),
    series(userId, range),
    endpointStats(userId, range),
    countIncidents(userId, range),
    incidentsInRange(userId, range, { limit: 200 }),
    errorBreakdown(userId, range),
    listAnomalies(userId, { hours: range.hours, limit: 100 }),
  ]);
  return {
    range: range.key,
    generatedAt: new Date().toISOString(),
    current,
    previous,
    series: timeline,
    endpoints: endpoints.map(({ recent, ...endpoint }) => endpoint),
    incidentCounts,
    incidents,
    errors,
    anomalies,
  };
};

module.exports = {
  getOverview, getEndpointAnalytics, getReport, endpointStats, windowStats,
  incidentsInRange, listAnomalies, errorBreakdown, rankProblems, INCIDENT_COLUMNS,
};
