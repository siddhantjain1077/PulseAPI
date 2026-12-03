const cron = require("node-cron");
const db = require("../config/db");
const { sendDownAlertEmail } = require("./emailService");
const { decryptAuthConfig, probeEndpoint } = require("./endpointAuth");

const checkSingleEndpoint = async (endpoint) => {
  const startTime = Date.now();
  const previousStatus = endpoint.status;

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
    });
    const responseTime = Date.now() - startTime;
    const statusCode = result.statusCode;
    const isAuthFailure = statusCode === 401 || statusCode === 403;
    const isReachable = statusCode >= 200 && statusCode < 400;
    const status = isAuthFailure ? "AUTH_FAILED" : isReachable ? "UP" : "DOWN";
    const failureType = isAuthFailure
      ? "AUTHENTICATION"
      : isReachable
        ? null
        : result.result === "timeout"
          ? "TIMEOUT"
          : result.result === "network_error"
            ? "NETWORK"
            : result.result === "invalid_target"
              ? "TARGET_REJECTED"
              : "HTTP";
    const errorMessage = isAuthFailure
      ? result.message
      : isReachable
        ? null
        : result.message || "API request failed.";

    await saveApiLog(endpoint.id, status, responseTime, statusCode, errorMessage, failureType);
    await updateAuthenticationStatus(endpoint.id, endpoint.user_id, auth.type, status, result.result);
    await updateEndpointStatus(endpoint.id, status, responseTime);

    if (status === "UP" && ["DOWN", "AUTH_FAILED"].includes(previousStatus)) {
      await resolveIncident(endpoint.id);
    }

    if (status !== "UP") {
      await createIncident(endpoint.id, endpoint.name, errorMessage, failureType);
      if (!["DOWN", "AUTH_FAILED"].includes(previousStatus)) {
        await sendAlertToUser(endpoint, errorMessage);
      }
    }
  } catch (error) {
    const responseTime = Date.now() - startTime;
    const targetRejected = error.code === "INVALID_ENDPOINT_TARGET";
    const errorMessage = targetRejected
      ? error.message
      : "The monitoring check could not be completed safely.";
    await saveApiLog(endpoint.id, "DOWN", responseTime, null, errorMessage, targetRejected ? "TARGET_REJECTED" : "CONFIGURATION");
    await updateEndpointStatus(endpoint.id, "DOWN", responseTime);
    await createIncident(endpoint.id, endpoint.name, errorMessage, "CONFIGURATION");
    if (!["DOWN", "AUTH_FAILED"].includes(previousStatus)) {
      await sendAlertToUser(endpoint, errorMessage);
    }
    console.error(`Endpoint check ${endpoint.id} failed:`, error.code || "configuration error");
  }
};

const saveApiLog = async (endpointId, status, responseTime, statusCode, errorMessage, failureType) => {
  await db.query(
    `INSERT INTO api_logs
      (endpoint_id, status, response_time, status_code, error_message, failure_type)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [endpointId, status, responseTime, statusCode, errorMessage, failureType]
  );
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

const createIncident = async (endpointId, endpointName, errorMessage, failureType) => {
  const existing = await db.query(
    `SELECT id FROM incidents
     WHERE endpoint_id = $1 AND status = 'ONGOING'
     LIMIT 1`,
    [endpointId]
  );
  if (existing.rows.length) {
    await db.query(
      `UPDATE incidents
       SET title = $1, error_message = $2, failure_type = $3
       WHERE id = $4`,
      [
        failureType === "AUTHENTICATION"
          ? `${endpointName} authentication failed`
          : `${endpointName} is DOWN`,
        errorMessage,
        failureType,
        existing.rows[0].id,
      ]
    );
    return;
  }
  await db.query(
    `INSERT INTO incidents (endpoint_id, title, status, error_message, failure_type)
     VALUES ($1, $2, 'ONGOING', $3, $4)`,
    [
      endpointId,
      failureType === "AUTHENTICATION"
        ? `${endpointName} authentication failed`
        : `${endpointName} is DOWN`,
      errorMessage,
      failureType,
    ]
  );
};

const resolveIncident = async (endpointId) => {
  await db.query(
    `UPDATE incidents
     SET status = 'RESOLVED',
         resolved_at = NOW(),
         duration_minutes = FLOOR(EXTRACT(EPOCH FROM (NOW() - started_at)) / 60)::INTEGER
     WHERE endpoint_id = $1 AND status = 'ONGOING'`,
    [endpointId]
  );
};

const sendAlertToUser = async (endpoint, errorMessage) => {
  const result = await db.query("SELECT email FROM users WHERE id = $1", [endpoint.user_id]);
  if (!result.rows.length) return;
  await sendDownAlertEmail(result.rows[0].email, endpoint, errorMessage);
};

const checkAllEndpoints = async () => {
  try {
    const result = await db.query("SELECT * FROM endpoints");
    console.log(`Checking ${result.rows.length} endpoints...`);
    for (const endpoint of result.rows) {
      try {
        await checkSingleEndpoint(endpoint);
      } catch (error) {
        console.error(`Failed to check endpoint ${endpoint.id}:`, error.code || "monitoring error");
      }
    }
    console.log("Endpoint check completed");
  } catch (error) {
    console.error("Failed to fetch endpoints for checking:", error.code || "database error");
  }
};

const startApiChecker = () => {
  console.log("API checker started");
  cron.schedule("* * * * *", () => checkAllEndpoints());
  checkAllEndpoints();
};

module.exports = { startApiChecker, checkSingleEndpoint };
