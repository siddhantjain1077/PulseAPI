const cron = require("node-cron");
const db = require("../config/db");
const { sendDownAlertEmail } = require("./emailService");
const { decryptAuthConfig, probeEndpoint } = require("./endpointAuth");
const { recordFailure, resolveIncidents } = require("./incidentService");
const { evaluateEndpoint } = require("./anomalyDetector");

const CHECK_CONCURRENCY = 5;
const FAILED_STATUSES = ["DOWN", "AUTH_FAILED"];

// A manual check during a scheduled one joins it instead of racing it.
const inFlight = new Map();
let incidentListener = null;
let lastRun = null;

/** Called with ({ endpoint, incident }) after each failed check. Must not throw or block. */
const onIncident = (listener) => { incidentListener = listener; };

const checkSingleEndpoint = (endpoint) => {
  const key = String(endpoint.id);
  if (!inFlight.has(key)) {
    inFlight.set(key, runCheck(endpoint).finally(() => inFlight.delete(key)));
  }
  return inFlight.get(key);
};

const classify = (result) => {
  const { statusCode } = result;
  if (statusCode === 401 || statusCode === 403) {
    return { status: "AUTH_FAILED", failureType: "AUTHENTICATION", errorMessage: result.message };
  }
  if (statusCode >= 200 && statusCode < 400) {
    return { status: "UP", failureType: null, errorMessage: null };
  }
  const failureTypes = { timeout: "TIMEOUT", network_error: "NETWORK", invalid_target: "TARGET_REJECTED" };
  return {
    status: "DOWN",
    failureType: failureTypes[result.result] || "HTTP",
    errorMessage: result.message || "API request failed.",
  };
};

const runCheck = async (endpoint) => {
  const startTime = Date.now();
  const previousStatus = endpoint.status;
  let outcome;
  let statusCode = null;
  let responseTime;

  try {
    const authResult = await db.query(
      `SELECT encrypted_config
       FROM endpoint_auth
       WHERE endpoint_id = $1 AND user_id = $2`,
      [endpoint.id, endpoint.user_id]
    );
    const auth = authResult.rows[0]
      ? decryptAuthConfig(authResult.rows[0].encrypted_config)
      : { type: "NONE" };

    const result = await probeEndpoint({
      url: endpoint.url,
      method: endpoint.method || "GET",
      auth,
      headers: endpoint.request_headers || {},
      body: endpoint.request_body || undefined,
      timeoutMs: endpoint.timeout_ms || undefined,
    });
    responseTime = Date.now() - startTime;
    statusCode = result.statusCode;
    outcome = classify(result);
    await updateAuthenticationStatus(endpoint.id, endpoint.user_id, auth.type, outcome.status, result.result);
  } catch (error) {
    const targetRejected = error.code === "INVALID_ENDPOINT_TARGET";
    responseTime ??= Date.now() - startTime;
    outcome ??= {
      status: "DOWN",
      failureType: targetRejected ? "TARGET_REJECTED" : "CONFIGURATION",
      errorMessage: targetRejected ? error.message : "The monitoring check could not be completed safely.",
    };
    console.error(`Endpoint check ${endpoint.id} failed:`, error.code || "configuration error");
  }

  const { status, failureType, errorMessage } = outcome;
  const logId = await saveApiLog(endpoint.id, status, responseTime, statusCode, errorMessage, failureType);
  await updateEndpointStatus(endpoint.id, status, responseTime);

  if (status === "UP") {
    if (FAILED_STATUSES.includes(previousStatus)) await resolveIncidents(endpoint.id);
  } else {
    const incident = await recordFailure({
      endpointId: endpoint.id,
      endpointName: endpoint.name,
      errorMessage,
      failureType,
      statusCode,
      logId,
    });
    if (!FAILED_STATUSES.includes(previousStatus)) await sendAlertToUser(endpoint, errorMessage);
    if (incident && incidentListener) incidentListener({ endpoint, incident });
  }

  // Analysis is a bonus: it must never affect the check that was just recorded.
  try {
    await evaluateEndpoint(endpoint);
  } catch (error) {
    console.error(`Anomaly detection for endpoint ${endpoint.id} failed:`, error.code || error.message);
  }
};

const saveApiLog = async (endpointId, status, responseTime, statusCode, errorMessage, failureType) => {
  const { rows } = await db.query(
    `INSERT INTO api_logs
      (endpoint_id, status, response_time, status_code, error_message, failure_type)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [endpointId, status, responseTime, statusCode, errorMessage, failureType]
  );
  return rows[0]?.id ?? null;
};

const updateEndpointStatus = async (endpointId, status, responseTime) => {
  const uptimePercentage = await calculateUptime(endpointId);
  await db.query(
    `UPDATE endpoints
     SET status = $1, response_time = $2, uptime_percentage = $3, last_checked_at = NOW()
     WHERE id = $4`,
    [status, responseTime, uptimePercentage, endpointId]
  );
};

const updateAuthenticationStatus = async (endpointId, userId, authType, status, result) => {
  if (authType === "NONE") return;
  const testStatus = status === "UP"
    ? result === "success"
      ? "SUCCESS"
      : "REDIRECT"
    : status === "AUTH_FAILED"
      ? (result || "AUTHENTICATION_FAILED").toUpperCase()
      : result === "timeout" || result === "network_error"
        ? "UNAVAILABLE"
        : "HTTP_ERROR";
  await db.query(
    `UPDATE endpoint_auth
     SET last_test_status = $1, last_tested_at = NOW()
     WHERE endpoint_id = $2 AND user_id = $3`,
    [testStatus, endpointId, userId]
  );
};

const calculateUptime = async (endpointId) => {
  const result = await db.query(
    `SELECT
       COUNT(*) AS total_checks,
       COUNT(*) FILTER (WHERE status IN ('UP', 'AUTH_FAILED')) AS up_checks
     FROM api_logs
     WHERE endpoint_id = $1`,
    [endpointId]
  );
  const totalChecks = Number(result.rows[0].total_checks || 0);
  const upChecks = Number(result.rows[0].up_checks || 0);
  if (!totalChecks) return 100;
  return Number(((upChecks / totalChecks) * 100).toFixed(2));
};

const sendAlertToUser = async (endpoint, errorMessage) => {
  const result = await db.query("SELECT email FROM users WHERE id = $1 AND email_alerts", [endpoint.user_id]);
  if (!result.rows.length) return;
  await sendDownAlertEmail(result.rows[0].email, endpoint, errorMessage);
};

const checkDueEndpoints = async () => {
  try {
    // The 30-second allowance absorbs the time the previous check took, so a
    // one-minute interval is not skipped every other tick.
    const { rows } = await db.query(
      `SELECT * FROM endpoints
       WHERE monitoring_enabled
         AND (last_checked_at IS NULL
              OR last_checked_at <= NOW() - make_interval(secs => check_interval_seconds - 30))
       ORDER BY last_checked_at ASC NULLS FIRST`
    );
    const queue = [...rows];
    const worker = async () => {
      for (let endpoint = queue.shift(); endpoint; endpoint = queue.shift()) {
        try {
          await checkSingleEndpoint(endpoint);
        } catch (error) {
          console.error(`Failed to check endpoint ${endpoint.id}:`, error.code || "monitoring error");
        }
      }
    };
    await Promise.all(Array.from({ length: CHECK_CONCURRENCY }, worker));
    lastRun = new Date();
    if (rows.length) console.log(`Checked ${rows.length} endpoints`);
  } catch (error) {
    console.error("Failed to fetch endpoints for checking:", error.code || "database error");
  }
};

const startApiChecker = () => {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await checkDueEndpoints();
    } finally {
      running = false;
    }
  };
  cron.schedule("* * * * *", tick);
  tick();
};

const getLastRun = () => lastRun;

module.exports = { startApiChecker, checkSingleEndpoint, checkDueEndpoints, onIncident, getLastRun };
