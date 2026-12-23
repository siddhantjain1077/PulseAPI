const db = require("../config/db");
const { HttpError } = require("../utils/http");
const { redactUrl, redactText } = require("../utils/redact");
const { INCIDENT_COLUMNS } = require("./analyticsService");
const { addEvent, findSimilarIncidents } = require("./incidentService");

const requireIncident = async (userId, id) => {
  const { rows } = await db.query(
    `SELECT ${INCIDENT_COLUMNS}, e.url AS endpoint_url, e.method, e.status AS endpoint_status
     FROM incidents i JOIN endpoints e ON e.id = i.endpoint_id
     WHERE i.id = $1 AND e.user_id = $2`,
    [id, userId]
  );
  if (!rows.length) throw new HttpError(404, "Incident not found");
  return { ...rows[0], endpoint_url: redactUrl(rows[0].endpoint_url) };
};

/** Incidents from before 2.0 have no stored events, so derive the two that are certain. */
const buildTimeline = (incident, events) => {
  const timeline = events.map(({ event_type: type, message, created_at: at }) => ({ type, message, at }));
  if (!timeline.some((event) => event.type === "OPENED")) {
    timeline.unshift({ type: "OPENED", message: incident.error_message || incident.title, at: incident.started_at });
  }
  if (incident.resolved_at && !timeline.some((event) => event.type === "RESOLVED")) {
    timeline.push({ type: "RESOLVED", message: "A check succeeded, so the incident was closed.", at: incident.resolved_at });
  }
  return timeline;
};

const getIncidentDetail = async (userId, id) => {
  const incident = await requireIncident(userId, id);
  const [events, checks, similar] = await Promise.all([
    db.query("SELECT event_type, message, created_at FROM incident_events WHERE incident_id = $1 ORDER BY created_at, id", [id]),
    // Ten checks either side of the start show what changed.
    db.query(
      `(SELECT l.id, l.status, l.status_code, l.response_time, l.error_message, l.checked_at FROM api_logs l
        WHERE l.endpoint_id = $1 AND l.checked_at <= (SELECT started_at FROM incidents WHERE id = $2)
        ORDER BY l.checked_at DESC LIMIT 11)
       UNION ALL
       (SELECT l.id, l.status, l.status_code, l.response_time, l.error_message, l.checked_at FROM api_logs l
        WHERE l.endpoint_id = $1 AND l.checked_at > (SELECT started_at FROM incidents WHERE id = $2)
        ORDER BY l.checked_at ASC LIMIT 30)
       ORDER BY checked_at`,
      [incident.endpoint_id, id]
    ),
    findSimilarIncidents(id, userId, 5),
  ]);
  return { incident, timeline: buildTimeline(incident, events.rows), checks: checks.rows, similar };
};

const TEXT_FIELDS = { root_cause: "Root cause", resolution_notes: "Resolution notes" };

/**
 * Investigation metadata only. Status cannot be set here: an incident closes when a check
 * succeeds, so closing one by hand can neither hide nor duplicate a live outage.
 */
const updateIncident = async (userId, id, input) => {
  const incident = await requireIncident(userId, id);
  if (input.status !== undefined) throw new HttpError(400, "Incidents close automatically when a check succeeds.");

  const values = {};
  for (const [field, label] of Object.entries(TEXT_FIELDS)) {
    if (input[field] === undefined) continue;
    if (input[field] !== null && (typeof input[field] !== "string" || input[field].length > 5000)) {
      throw new HttpError(400, `${label} must be text of up to 5,000 characters.`);
    }
    values[field] = redactText(input[field]?.trim()) || null;
  }
  const acknowledge = input.acknowledged === true && !incident.acknowledged_at;
  if (!Object.keys(values).length && input.acknowledged !== true) throw new HttpError(400, "Nothing to update.");

  await db.query(
    `UPDATE incidents SET root_cause = $1, resolution_notes = $2,
       acknowledged_at = CASE WHEN $3::boolean THEN NOW() ELSE acknowledged_at END
     WHERE id = $4`,
    [
      "root_cause" in values ? values.root_cause : incident.root_cause,
      "resolution_notes" in values ? values.resolution_notes : incident.resolution_notes,
      acknowledge,
      id,
    ]
  );
  if (acknowledge) await addEvent(id, "ACKNOWLEDGED", "Someone is looking into this incident.");
  if (Object.entries(values).some(([field, value]) => value !== incident[field])) {
    await addEvent(id, "NOTE_UPDATED", "Investigation notes were updated.");
  }
  return requireIncident(userId, id);
};

module.exports = { getIncidentDetail, updateIncident };
