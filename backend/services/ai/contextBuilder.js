/**
 * Selects the records an AI request may see. Every query is scoped to the user, every string
 * is redacted, and request headers, bodies and credentials are never read at all.
 */
const db = require("../../config/db");
const analytics = require("../analyticsService");
const { findSimilarIncidents } = require("../incidentService");
const { redactText, redactUrl } = require("../../utils/redact");
const { HttpError, parseRange } = require("../../utils/http");

const sanitize = (value) => {
  if (typeof value === "string") return redactText(value).slice(0, 2000);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(sanitize);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([, item]) => item != null).map(([key, item]) => [key, sanitize(item)]));
  }
  return value;
};

const collectRefs = (value, refs = new Set()) => {
  if (Array.isArray(value)) value.forEach((item) => collectRefs(item, refs));
  else if (value && typeof value === "object") {
    if (typeof value.ref === "string") refs.add(value.ref);
    Object.values(value).forEach((item) => collectRefs(item, refs));
  }
  return refs;
};

const finish = (data) => {
  const clean = sanitize(data);
  return { data: clean, refs: collectRefs(clean) };
};

const describeIncident = (incident) => ({
  ref: `incident:${incident.id}`,
  endpoint: incident.endpoint_name,
  title: incident.title,
  status: incident.status,
  severity: incident.severity,
  failure_type: incident.failure_type,
  http_status: incident.status_code,
  error: incident.error_message,
  started_at: incident.started_at,
  resolved_at: incident.resolved_at,
  duration_minutes: incident.duration_minutes,
  failed_checks: incident.failed_checks || null,
  root_cause: incident.root_cause,
  resolution_notes: incident.resolution_notes,
});

const describeLog = (log) => ({
  ref: `log:${log.id}`,
  at: log.checked_at,
  status: log.status,
  http_status: log.status_code,
  response_ms: log.response_time,
  failure_type: log.failure_type,
  error: log.error_message,
});

const describeAnomaly = (anomaly) => ({
  ref: `anomaly:${anomaly.id}`,
  endpoint: anomaly.endpoint_name,
  type: anomaly.type,
  severity: anomaly.severity,
  status: anomaly.status,
  message: anomaly.message,
  detected_at: anomaly.detected_at,
  last_seen_at: anomaly.last_seen_at,
});

const describeStats = (stats) => ({
  checks: stats.checks,
  uptime_percent: stats.uptime,
  error_rate_percent: stats.errorRate,
  avg_response_ms: stats.avgResponseMs,
  p95_response_ms: stats.p95ResponseMs,
});

const incidentContext = async (userId, incidentId) => {
  const { rows } = await db.query(
    `SELECT ${analytics.INCIDENT_COLUMNS}, e.url, e.method, e.category, e.check_interval_seconds, e.timeout_ms, a.auth_type
     FROM incidents i JOIN endpoints e ON e.id = i.endpoint_id
     LEFT JOIN endpoint_auth a ON a.endpoint_id = e.id
     WHERE i.id = $1 AND e.user_id = $2`,
    [incidentId, userId]
  );
  if (!rows.length) throw new HttpError(404, "Incident not found");
  const incident = rows[0];
  const week = parseRange("7d");
  const checksAround = (comparison, direction, limit) => db.query(
    `SELECT l.id, l.status, l.status_code, l.response_time, l.failure_type, l.error_message, l.checked_at
     FROM api_logs l JOIN incidents i ON i.id = $1
     WHERE l.endpoint_id = i.endpoint_id AND l.checked_at ${comparison} i.started_at
     ORDER BY l.checked_at ${direction} LIMIT ${limit}`,
    [incidentId]
  );
  const [before, during, stats, similar, anomalies] = await Promise.all([
    // The failing check is stored just before its incident, so the first list includes it.
    checksAround("<=", "DESC", 16),
    checksAround(">", "ASC", 15),
    analytics.windowStats(userId, week, { endpointId: incident.endpoint_id }),
    findSimilarIncidents(incidentId, userId, 5),
    analytics.listAnomalies(userId, { endpointId: incident.endpoint_id, hours: 168, limit: 5 }),
  ]);
  return {
    incident,
    ...finish({
      now: new Date(),
      endpoint: {
        ref: `endpoint:${incident.endpoint_id}`,
        name: incident.endpoint_name,
        url: redactUrl(incident.url),
        method: incident.method,
        category: incident.category,
        authentication: incident.auth_type || "NONE",
        check_interval_seconds: incident.check_interval_seconds,
        timeout_ms: incident.timeout_ms,
        last_7_days: describeStats(stats),
      },
      incident: describeIncident(incident),
      checks_up_to_start: before.rows.reverse().map(describeLog),
      checks_after_start: during.rows.map(describeLog),
      similar_incidents: similar.map(describeIncident),
      anomalies: anomalies.map(describeAnomaly),
    }),
  };
};

const logContext = async (userId, log) => {
  const { rows } = await db.query(
    `SELECT id, status, status_code, response_time, failure_type, error_message, checked_at
     FROM api_logs WHERE endpoint_id = $1 AND id < $2 ORDER BY id DESC LIMIT 8`,
    [log.endpoint_id, log.id]
  );
  return finish({
    endpoint: { ref: `endpoint:${log.endpoint_id}`, name: log.endpoint_name, method: log.method },
    check: describeLog(log),
    previous_checks: rows.reverse().map(describeLog),
  });
};

const describeEndpoint = (endpoint) => ({
  ref: `endpoint:${endpoint.id}`,
  name: endpoint.name,
  url: endpoint.url,
  method: endpoint.method,
  category: endpoint.category,
  status: endpoint.status,
  monitoring: endpoint.monitoringEnabled ? "active" : "paused",
});

const operationsContext = async (userId, range) => {
  const report = await analytics.getReport(userId, range);
  const problems = analytics.rankProblems(report.endpoints, report.anomalies);
  const rest = report.endpoints.filter((endpoint) => !problems.some((item) => item.id === endpoint.id));
  return finish({
    now: new Date(),
    period: range.key,
    totals: { ref: "period:current", ...describeStats(report.current) },
    previous_period: { ref: "period:previous", ...describeStats(report.previous) },
    endpoint_count: report.endpoints.length,
    endpoints: [...problems, ...rest].slice(0, 25).map((endpoint) => ({ ...describeEndpoint(endpoint), ...describeStats(endpoint), incidents: endpoint.incidents })),
    incident_totals: report.incidentCounts,
    incidents: report.incidents.slice(0, 15).map(describeIncident),
    anomalies: report.anomalies.slice(0, 15).map(describeAnomaly),
    errors: report.errors.slice(0, 10),
  });
};

/**
 * Workspace snapshot for a question, plus detail for whatever the question is about: the page
 * the user is on, and any endpoint they name.
 */
const assistantContext = async (userId, question, { incidentId, endpointId } = {}) => {
  const day = parseRange("24h");
  const week = parseRange("7d");
  const month = parseRange("30d");
  const [today, weekly, incidents, anomalies, errors] = await Promise.all([
    analytics.endpointStats(userId, day),
    analytics.endpointStats(userId, week),
    analytics.incidentsInRange(userId, month, { limit: 20 }),
    analytics.listAnomalies(userId, { hours: 168, limit: 15 }),
    analytics.errorBreakdown(userId, week),
  ]);

  const asked = question.toLowerCase();
  const focused = today.filter((endpoint) =>
    endpoint.id === endpointId || (endpoint.name.length > 2 && asked.includes(endpoint.name.toLowerCase()))).slice(0, 3);
  const problems = analytics.rankProblems(today, anomalies);
  const ordered = [...new Set([...focused, ...problems.map((item) => today.find((e) => e.id === item.id)), ...today])].slice(0, 40);
  const weeklyById = new Map(weekly.map((endpoint) => [endpoint.id, endpoint]));

  const recentChecks = await Promise.all(focused.map(async (endpoint) => ({
    ref: `endpoint:${endpoint.id}`,
    name: endpoint.name,
    // Failures explain more than successes, so prefer them.
    failed_checks: (await db.query(
      `SELECT id, status, status_code, response_time, failure_type, error_message, checked_at
       FROM api_logs WHERE endpoint_id = $1 AND status <> 'UP' ORDER BY checked_at DESC LIMIT 10`, [endpoint.id]
    )).rows.map(describeLog),
    latest_checks: (await db.query(
      `SELECT id, status, status_code, response_time, checked_at
       FROM api_logs WHERE endpoint_id = $1 ORDER BY checked_at DESC LIMIT 10`, [endpoint.id]
    )).rows.map(describeLog),
  })));

  const focusIncident = incidentId ? (await incidentContext(userId, incidentId)).data : undefined;
  return finish({
    now: new Date(),
    endpoint_count: today.length,
    endpoints: ordered.map((endpoint) => ({
      ...describeEndpoint(endpoint),
      last_24_hours: describeStats(endpoint),
      last_7_days: describeStats(weeklyById.get(endpoint.id)),
    })),
    incidents_last_30_days: incidents.map(describeIncident),
    anomalies_last_7_days: anomalies.map(describeAnomaly),
    errors_last_7_days: errors.slice(0, 10),
    endpoint_detail: recentChecks,
    incident_being_viewed: focusIncident,
  });
};

module.exports = { incidentContext, logContext, operationsContext, assistantContext, sanitize };
