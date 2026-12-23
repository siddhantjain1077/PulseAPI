const db = require("../config/db");

const incidentTitle = (endpointName, failureType) =>
  failureType === "AUTHENTICATION"
    ? `${endpointName} authentication failed`
    : `${endpointName} is DOWN`;

const incidentSeverity = (failureType, failedChecks = 1) => {
  if (["AUTHENTICATION", "CONFIGURATION", "TARGET_REJECTED"].includes(failureType)) return "MEDIUM";
  return failedChecks >= 10 ? "CRITICAL" : "HIGH";
};

const describeFailure = (failureType) => String(failureType || "unknown").replaceAll("_", " ").toLowerCase();

const addEvent = (incidentId, type, message) =>
  db.query(
    "INSERT INTO incident_events (incident_id, event_type, message) VALUES ($1, $2, $3)",
    [incidentId, type, message]
  );

const linkLog = async (logId, incidentId) => {
  if (logId) await db.query("UPDATE api_logs SET incident_id = $1 WHERE id = $2", [incidentId, logId]);
};

/**
 * Opens an incident, or adds this failure to the one already open.
 * Returns { id, failedChecks } or null if it could not be identified.
 */
const recordFailure = async ({ endpointId, endpointName, errorMessage, failureType, statusCode = null, logId = null }) => {
  const title = incidentTitle(endpointName, failureType);
  const findOpen = () => db.query(
    `SELECT id FROM incidents
     WHERE endpoint_id = $1 AND status = 'ONGOING'
     ORDER BY id LIMIT 1`,
    [endpointId]
  );

  let open = (await findOpen()).rows[0];
  if (!open) {
    const inserted = await db.query(
      `INSERT INTO incidents
         (endpoint_id, title, status, error_message, failure_type, status_code, severity,
          failed_checks, last_failure_at, deduplicated)
       VALUES ($1, $2, 'ONGOING', $3, $4, $5, $6, 1, NOW(), TRUE)
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [endpointId, title, errorMessage, failureType, statusCode, incidentSeverity(failureType)]
    );
    if (inserted.rows.length) {
      const { id } = inserted.rows[0];
      await addEvent(id, "OPENED", errorMessage || title);
      await linkLog(logId, id);
      return { id, failedChecks: 1 };
    }
    // Another check opened it between the two statements.
    open = (await findOpen()).rows[0];
    if (!open) return null;
  }

  const before = await db.query("SELECT failure_type, failed_checks FROM incidents WHERE id = $1", [open.id]);
  const previousType = before.rows[0]?.failure_type;
  const failedChecks = Number(before.rows[0]?.failed_checks || 0) + 1;
  await db.query(
    `UPDATE incidents
     SET title = $1, error_message = $2, failure_type = $3, status_code = $4,
         severity = $5, failed_checks = $6, last_failure_at = NOW()
     WHERE id = $7`,
    [title, errorMessage, failureType, statusCode, incidentSeverity(failureType, failedChecks), failedChecks, open.id]
  );
  if (previousType !== failureType) {
    await addEvent(open.id, "FAILURE_CHANGED",
      `Failure changed from ${describeFailure(previousType)} to ${describeFailure(failureType)}. ${errorMessage || ""}`.trim());
  }
  await linkLog(logId, open.id);
  return { id: open.id, failedChecks };
};

const resolveIncidents = async (endpointId) => {
  const { rows } = await db.query(
    `UPDATE incidents
     SET status = 'RESOLVED',
         resolved_at = NOW(),
         duration_minutes = FLOOR(EXTRACT(EPOCH FROM (NOW() - started_at)) / 60)::INTEGER
     WHERE endpoint_id = $1 AND status = 'ONGOING'
     RETURNING id`,
    [endpointId]
  );
  for (const { id } of rows) await addEvent(id, "RESOLVED", "A check succeeded, so the incident was closed.");
};

const SIMILAR_SQL = `
  SELECT past.id, past.title, past.status, past.failure_type, past.status_code, past.error_message,
         past.started_at, past.resolved_at, past.duration_minutes, past.root_cause, past.resolution_notes,
         past.endpoint_id, endpoints.name AS endpoint_name,
         (CASE WHEN past.endpoint_id = current.endpoint_id THEN 3 ELSE 0 END
          + CASE WHEN past.failure_type = current.failure_type THEN 2 ELSE 0 END
          + CASE WHEN past.status_code = current.status_code THEN 2 ELSE 0 END
          + CASE WHEN past.error_message = current.error_message THEN 1 ELSE 0 END
          + CASE WHEN past.resolution_notes IS NOT NULL OR past.root_cause IS NOT NULL THEN 1 ELSE 0 END) AS score
  FROM incidents past
  JOIN endpoints ON endpoints.id = past.endpoint_id
  JOIN incidents current ON current.id = $1
  WHERE endpoints.user_id = $2
    AND past.id <> current.id
    AND past.started_at <= current.started_at
    AND past.failure_type = current.failure_type
  ORDER BY score DESC, past.started_at DESC
  LIMIT $3`;

/** Earlier incidents with the same kind of failure, best match first. */
const findSimilarIncidents = async (incidentId, userId, limit = 5) =>
  (await db.query(SIMILAR_SQL, [incidentId, userId, limit])).rows;

module.exports = { recordFailure, resolveIncidents, addEvent, findSimilarIncidents, incidentSeverity };
