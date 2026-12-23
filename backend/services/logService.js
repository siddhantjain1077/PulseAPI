const db = require("../config/db");
const { HttpError } = require("../utils/http");

const SEVERITY = `CASE l.status WHEN 'UP' THEN 'INFO' WHEN 'AUTH_FAILED' THEN 'WARNING' ELSE 'ERROR' END`;
const STATUS_BY_SEVERITY = { INFO: "UP", WARNING: "AUTH_FAILED", ERROR: "DOWN" };
const MAX_PAGE_SIZE = 100;

const parseDate = (value, label) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, `${label} is not a valid date.`);
  return date.toISOString();
};

const parsePositive = (value, label) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 2147483647) throw new HttpError(400, `${label} is not valid.`);
  return parsed;
};

const buildFilters = (userId, query) => {
  const values = [userId];
  const conditions = ["e.user_id = $1"];
  const add = (sql, value) => {
    values.push(value);
    conditions.push(sql.replaceAll("?", `$${values.length}`));
  };

  if (query.endpointId) add("l.endpoint_id = ?", parsePositive(query.endpointId, "Endpoint"));
  if (query.incidentId) add("l.incident_id = ?", parsePositive(query.incidentId, "Incident"));
  if (query.severity) {
    const status = Object.hasOwn(STATUS_BY_SEVERITY, query.severity) && STATUS_BY_SEVERITY[query.severity];
    if (!status) throw new HttpError(400, "Severity must be INFO, WARNING or ERROR.");
    add("l.status = ?", status);
  }
  if (query.statusCode) {
    const value = String(query.statusCode);
    if (/^[1-5]xx$/i.test(value)) add("l.status_code / 100 = ?::int", Number(value[0]));
    else if (/^[1-5]\d\d$/.test(value)) add("l.status_code = ?", Number(value));
    else if (value === "none") conditions.push("l.status_code IS NULL");
    else throw new HttpError(400, "HTTP status must look like 503, 5xx or none.");
  }
  // Columns hold UTC without a zone, so convert the instant before comparing.
  if (query.from) add("l.checked_at >= (?::timestamptz AT TIME ZONE 'UTC')", parseDate(query.from, "Start date"));
  if (query.to) add("l.checked_at <= (?::timestamptz AT TIME ZONE 'UTC')", parseDate(query.to, "End date"));
  if (query.q) {
    const text = String(query.q).trim().slice(0, 200).replace(/[\\%_]/g, "\\$&");
    if (text) add("(l.error_message ILIKE ? OR e.name ILIKE ? OR l.failure_type ILIKE ? OR l.status_code::text LIKE ?)", `%${text}%`);
  }
  return { values, where: conditions.join(" AND ") };
};

const COLUMNS = `l.id, l.endpoint_id, l.status, l.response_time, l.status_code, l.error_message,
  l.failure_type, l.checked_at, l.incident_id, ${SEVERITY} AS severity, e.name AS endpoint_name, e.method`;

/** Keyset pagination on id, so page 500 costs the same as page 1. */
const searchLogs = async (userId, query = {}) => {
  const limit = Math.min(query.limit ? parsePositive(query.limit, "Page size") : 50, MAX_PAGE_SIZE);
  const { values, where } = buildFilters(userId, query);
  let finalWhere = where;
  if (query.before) {
    values.push(parsePositive(query.before, "Cursor"));
    finalWhere += ` AND l.id < $${values.length}`;
  }
  values.push(limit + 1);
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM api_logs l JOIN endpoints e ON e.id = l.endpoint_id
     WHERE ${finalWhere} ORDER BY l.id DESC LIMIT $${values.length}`,
    values
  );
  const logs = rows.slice(0, limit);
  return { logs, nextCursor: rows.length > limit ? logs.at(-1).id : null };
};

/** Failures collapsed by endpoint, type, status and message. */
const groupErrors = async (userId, query = {}) => {
  const { values, where } = buildFilters(userId, { ...query, from: query.from || new Date(Date.now() - 7 * 864e5) });
  const { rows } = await db.query(
    `SELECT l.endpoint_id, e.name AS endpoint_name, l.failure_type, l.status_code, l.error_message,
            COUNT(*) AS count, MIN(l.checked_at) AS first_seen, MAX(l.checked_at) AS last_seen, MAX(l.id) AS latest_log_id,
            CASE WHEN BOOL_OR(l.status = 'DOWN') THEN 'ERROR' ELSE 'WARNING' END AS severity
     FROM api_logs l JOIN endpoints e ON e.id = l.endpoint_id
     WHERE ${where} AND l.status <> 'UP'
     GROUP BY l.endpoint_id, e.name, l.failure_type, l.status_code, l.error_message
     ORDER BY last_seen DESC LIMIT 100`,
    values
  );
  return rows.map((row) => ({ ...row, count: Number(row.count) }));
};

const getLog = async (userId, id) => {
  const { rows } = await db.query(
    `SELECT ${COLUMNS}, i.title AS incident_title, i.status AS incident_status
     FROM api_logs l JOIN endpoints e ON e.id = l.endpoint_id
     LEFT JOIN incidents i ON i.id = l.incident_id
     WHERE e.user_id = $1 AND l.id = $2`,
    [userId, id]
  );
  if (!rows.length) throw new HttpError(404, "Log not found");
  return rows[0];
};

module.exports = { searchLogs, groupErrors, getLog };
