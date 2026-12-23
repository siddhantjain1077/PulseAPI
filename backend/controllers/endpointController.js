const db = require("../config/db");
const { checkSingleEndpoint } = require("../services/apiChecker");
const {
  validateAuthConfig,
  validateRequestHeaders,
  mergeAuthConfig,
  encryptAuthConfig,
  decryptAuthConfig,
  probeEndpoint,
  getPublicAuthMetadata,
} = require("../services/endpointAuth");
const { redactUrl, restoreRedactedUrl, hasRedactedValue } = require("../utils/redact");

const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]);

const CHECK_INTERVALS = [60, 300, 600, 900, 1800, 3600];

/** Validates only the settings that were sent, and returns them keyed by column. */
const validateMonitoringSettings = (input = {}) => {
  const settings = {};
  if (input.monitoring_enabled !== undefined) {
    if (typeof input.monitoring_enabled !== "boolean") throw new Error("Monitoring must be on or off.");
    settings.monitoring_enabled = input.monitoring_enabled;
  }
  if (input.check_interval_seconds !== undefined) {
    if (!CHECK_INTERVALS.includes(input.check_interval_seconds)) throw new Error("Choose a check interval between 1 and 60 minutes from the list.");
    settings.check_interval_seconds = input.check_interval_seconds;
  }
  if (input.timeout_ms !== undefined) {
    if (!Number.isInteger(input.timeout_ms) || input.timeout_ms < 1000 || input.timeout_ms > 30000) throw new Error("Timeout must be between 1 and 30 seconds.");
    settings.timeout_ms = input.timeout_ms;
  }
  if (input.latency_threshold_ms !== undefined) {
    const value = input.latency_threshold_ms;
    if (value !== null && (!Number.isInteger(value) || value < 1 || value > 30000)) throw new Error("The slow-response limit must be between 1 and 30000 ms, or empty.");
    settings.latency_threshold_ms = value;
  }
  if (input.request_headers !== undefined) {
    settings.request_headers = JSON.stringify(validateRequestHeaders(input.request_headers));
  }
  if (input.request_body !== undefined) {
    const value = input.request_body;
    if (value !== null && (typeof value !== "string" || value.length > 10000)) throw new Error("The request body must be text of up to 10,000 characters.");
    settings.request_body = value || null;
  }
  return settings;
};

const applyMonitoringSettings = async (client, endpointId, settings) => {
  // Column names come from validateMonitoringSettings, never from the request.
  const columns = Object.keys(settings);
  if (!columns.length) return;
  await client.query(
    `UPDATE endpoints SET ${columns.map((column, index) => `${column} = $${index + 2}`).join(", ")} WHERE id = $1`,
    [endpointId, ...Object.values(settings)]
  );
};

const validateEndpoint = (endpoint) => {
  if (!endpoint || typeof endpoint !== "object" || Array.isArray(endpoint)) {
    throw new Error("Each endpoint must be an object.");
  }
  if (typeof endpoint.name !== "string" || !endpoint.name.trim() || endpoint.name.trim().length > 100) {
    throw new Error("Each endpoint needs a name of 1 to 100 characters.");
  }
  if (typeof endpoint.url !== "string" || !endpoint.url.trim() || endpoint.url.trim().length > 500) {
    throw new Error("Each endpoint needs a URL of 1 to 500 characters.");
  }
  let url;
  try {
    url = new URL(endpoint.url);
  } catch {
    throw new Error("Each endpoint URL must be a valid HTTP or HTTPS address.");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new Error("Endpoint URLs must use HTTP or HTTPS and must not contain embedded credentials or fragments.");
  }
  if (hasRedactedValue(endpoint.url)) {
    throw new Error("Replace [REDACTED] in the URL with the real value.");
  }
  const method = String(endpoint.method || "GET").toUpperCase();
  if (!METHODS.has(method)) throw new Error("Choose a supported HTTP method.");
  if (endpoint.category != null && (typeof endpoint.category !== "string" || endpoint.category.length > 100)) {
    throw new Error("Endpoint category must be 100 characters or fewer.");
  }
  return {
    name: endpoint.name.trim(),
    url: url.toString(),
    method,
    category: endpoint.category?.trim() || "General",
  };
};

const getAuthRecord = async (client, endpointId, userId) => {
  const result = await client.query(
    `SELECT auth_type, encrypted_config, last_test_status, last_tested_at
     FROM endpoint_auth
     WHERE endpoint_id = $1 AND user_id = $2`,
    [endpointId, userId]
  );
  return result.rows[0] || null;
};

const saveAuthConfig = async (client, endpointId, userId, input, previousRecord = null) => {
  if (input === undefined) return;
  const previous = previousRecord?.encrypted_config
    ? decryptAuthConfig(previousRecord.encrypted_config)
    : null;
  const config = previous && previous.type === String(input?.type || "NONE").toUpperCase()
    ? mergeAuthConfig(previous, input)
    : validateAuthConfig(input);

  if (config.type === "NONE") {
    await client.query("DELETE FROM endpoint_auth WHERE endpoint_id = $1 AND user_id = $2", [endpointId, userId]);
    return;
  }

  await client.query(
    `INSERT INTO endpoint_auth
      (endpoint_id, user_id, auth_type, encrypted_config, last_test_status, last_tested_at, updated_at)
     VALUES ($1, $2, $3, $4, 'NOT_TESTED', NULL, NOW())
     ON CONFLICT (endpoint_id) DO UPDATE SET
       user_id = EXCLUDED.user_id,
       auth_type = EXCLUDED.auth_type,
       encrypted_config = EXCLUDED.encrypted_config,
       last_test_status = 'NOT_TESTED',
       last_tested_at = NULL,
       updated_at = NOW()`,
    [endpointId, userId, config.type, encryptAuthConfig(config)]
  );
};

/**
 * One credential that cannot be decrypted (for example after the encryption key changed)
 * must not take down the whole endpoint list.
 */
const readAuthForDisplay = (record) => {
  if (!record?.encrypted_config) return { type: "NONE" };
  try {
    return decryptAuthConfig(record.encrypted_config);
  } catch {
    console.error("Stored endpoint credentials could not be decrypted.");
    return { type: record.auth_type, unreadable: true };
  }
};

const publicAuthMetadata = (config, testStatus, testedAt) =>
  config.unreadable
    ? { auth_type: config.type, has_authentication: true, auth_test_status: "UNREADABLE", auth_tested_at: null }
    : getPublicAuthMetadata(config, testStatus, testedAt);

const endpointWithAuthMetadata = async (client, endpoint, userId) => {
  const authRecord = await getAuthRecord(client, endpoint.id, userId);
  const config = readAuthForDisplay(authRecord);
  return {
    ...endpoint,
    url: redactUrl(endpoint.url),
    ...publicAuthMetadata(
      config,
      authRecord?.last_test_status,
      authRecord?.last_tested_at
    ),
  };
};

exports.addEndpoint = async (req, res) => {
  let endpoint;
  let config;
  let settings;
  try {
    endpoint = validateEndpoint(req.body);
    settings = validateMonitoringSettings(req.body);
    config = validateAuthConfig(req.body.auth);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `INSERT INTO endpoints (user_id, name, url, method, category)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [req.user.id, endpoint.name, endpoint.url, endpoint.method, endpoint.category]
    );
    await saveAuthConfig(client, result.rows[0].id, req.user.id, config);
    await applyMonitoringSettings(client, result.rows[0].id, settings);
    await client.query("COMMIT");
    return res.status(201).json({
      message: "Endpoint added successfully",
      endpointId: result.rows[0].id,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Add endpoint failed:", error.code || "database error");
    return res.status(500).json({ message: "Failed to add endpoint. Check the backend configuration and try again." });
  } finally {
    client.release();
  }
};

exports.updateEndpoint = async (req, res) => {
  const endpointId = req.params.id;
  const userId = req.user.id;
  const hasEndpointFields = ["name", "url", "method", "category"].some((key) => req.body[key] !== undefined);
  let settings;
  try {
    settings = validateMonitoringSettings(req.body);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
  if (!hasEndpointFields && req.body.auth === undefined && !Object.keys(settings).length) {
    return res.status(400).json({ message: "Provide at least one endpoint or authentication setting to update." });
  }

  let endpoint;
  try {
    if (typeof req.body.url === "string" && hasRedactedValue(req.body.url)) {
      // The browser only has the redacted URL. Restore the stored values it left untouched.
      const stored = await db.query("SELECT url FROM endpoints WHERE id = $1 AND user_id = $2", [endpointId, userId]);
      if (!stored.rows.length) return res.status(404).json({ message: "Endpoint not found" });
      req.body.url = restoreRedactedUrl(req.body.url, stored.rows[0].url);
    }
    endpoint = hasEndpointFields
      ? validateEndpoint({
        name: req.body.name === undefined ? "Endpoint" : req.body.name,
        url: req.body.url === undefined ? "https://placeholder.invalid/" : req.body.url,
        method: req.body.method === undefined ? "GET" : req.body.method,
        category: req.body.category === undefined ? "General" : req.body.category,
      })
      : null;
    if (req.body.auth !== undefined) validateAuthConfig({ ...req.body.auth, value: req.body.auth.value || "replacement-value", password: req.body.auth.password || "replacement-value", username: req.body.auth.username || "replacement-value", headers: req.body.auth.headers?.map((header) => ({ ...header, value: header.value || "replacement-value" })) });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(
      "SELECT * FROM endpoints WHERE id = $1 AND user_id = $2 FOR UPDATE",
      [endpointId, userId]
    );
    if (!existing.rows.length) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Endpoint not found" });
    }

    if (hasEndpointFields) {
      const current = existing.rows[0];
      await client.query(
        `UPDATE endpoints SET name = $1, url = $2, method = $3, category = $4
         WHERE id = $5 AND user_id = $6`,
        [
          req.body.name === undefined ? current.name : endpoint.name,
          req.body.url === undefined ? current.url : endpoint.url,
          req.body.method === undefined ? current.method : endpoint.method,
          req.body.category === undefined ? current.category : endpoint.category,
          endpointId,
          userId,
        ]
      );
    }

    await applyMonitoringSettings(client, endpointId, settings);

    if (req.body.auth !== undefined) {
      const previous = await getAuthRecord(client, endpointId, userId);
      await saveAuthConfig(client, endpointId, userId, req.body.auth, previous);
    }
    await client.query("COMMIT");
    return res.json({ message: "Endpoint updated successfully" });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "INVALID_AUTH_CONFIG" || error.code === "INVALID_ENDPOINT_TARGET") {
      return res.status(400).json({ message: error.message });
    }
    console.error("Update endpoint failed:", error.code || "database error");
    return res.status(500).json({ message: "Failed to update endpoint." });
  } finally {
    client.release();
  }
};

exports.testEndpointAuth = async (req, res) => {
  const { method, endpointId } = req.body;
  let { url } = req.body;
  const userId = req.user.id;
  let auth;

  try {
    if (endpointId) {
      const owned = await db.query(
        "SELECT id, url FROM endpoints WHERE id = $1 AND user_id = $2",
        [endpointId, userId]
      );
      if (!owned.rows.length) return res.status(404).json({ message: "Endpoint not found" });
      url = restoreRedactedUrl(url, owned.rows[0].url);
    }

    if (req.body.auth !== undefined) {
      const input = req.body.auth;
      const previousRecord = endpointId ? await getAuthRecord(db, endpointId, userId) : null;
      const previous = previousRecord?.encrypted_config
        ? decryptAuthConfig(previousRecord.encrypted_config)
        : null;
      auth = previous && previous.type === String(input?.type || "NONE").toUpperCase()
        ? mergeAuthConfig(previous, input)
        : validateAuthConfig(input);
    } else if (endpointId) {
      const previousRecord = await getAuthRecord(db, endpointId, userId);
      auth = previousRecord?.encrypted_config
        ? decryptAuthConfig(previousRecord.encrypted_config)
        : { type: "NONE" };
    } else {
      return res.status(400).json({ message: "Authentication settings are required." });
    }

    const result = await probeEndpoint({ url, method, auth });
    if (endpointId) {
      const previousRecord = await getAuthRecord(db, endpointId, userId);
      const saved = previousRecord?.encrypted_config
        ? decryptAuthConfig(previousRecord.encrypted_config)
        : { type: "NONE" };
      if (JSON.stringify(saved) === JSON.stringify(auth) && saved.type !== "NONE") {
        await db.query(
          `UPDATE endpoint_auth
           SET last_test_status = $1, last_tested_at = NOW()
           WHERE endpoint_id = $2 AND user_id = $3`,
          [result.success ? "SUCCESS" : result.result.toUpperCase(), endpointId, userId]
        );
      }
    }
    return res.json({
      ...result,
      advisory: result.success
        ? "A 2xx response confirms this request succeeded; it does not guarantee every permission or scope is valid."
        : undefined,
    });
  } catch (error) {
    if (error.code === "INVALID_AUTH_CONFIG" || error.code === "INVALID_ENDPOINT_TARGET") {
      return res.status(400).json({ message: error.message });
    }
    console.error("Authentication test failed:", error.code || "request error");
    return res.status(500).json({ message: "The authentication test could not be completed." });
  }
};

exports.checkEndpointNow = async (req, res) => {
  const endpointId = req.params.id;
  const userId = req.user.id;
  try {
    const result = await db.query(
      "SELECT * FROM endpoints WHERE id = $1 AND user_id = $2",
      [endpointId, userId]
    );
    if (!result.rows.length) return res.status(404).json({ message: "Endpoint not found" });

    await checkSingleEndpoint(result.rows[0]);
    const updated = await db.query(
      "SELECT * FROM endpoints WHERE id = $1 AND user_id = $2",
      [endpointId, userId]
    );
    const endpoint = await endpointWithAuthMetadata(db, updated.rows[0], userId);
    return res.json({ message: "Endpoint checked successfully", endpoint });
  } catch (error) {
    console.error("Manual endpoint check failed:", error.code || "request error");
    return res.status(500).json({ message: "Manual check failed." });
  }
};

exports.getEndpointById = async (req, res) => {
  try {
    const result = await db.query(
      "SELECT * FROM endpoints WHERE id = $1 AND user_id = $2",
      [req.params.id, req.user.id]
    );
    if (!result.rows.length) return res.status(404).json({ message: "Endpoint not found" });
    return res.json(await endpointWithAuthMetadata(db, result.rows[0], req.user.id));
  } catch (error) {
    console.error("Get endpoint failed:", error.code || "database error");
    return res.status(500).json({ message: "Failed to fetch endpoint." });
  }
};

exports.getEndpointLogs = async (req, res) => {
  try {
    const endpoint = await db.query(
      "SELECT id FROM endpoints WHERE id = $1 AND user_id = $2",
      [req.params.id, req.user.id]
    );
    if (!endpoint.rows.length) return res.status(404).json({ message: "Endpoint not found" });
    const logs = await db.query(
      `SELECT * FROM api_logs WHERE endpoint_id = $1 ORDER BY checked_at DESC LIMIT 100`,
      [req.params.id]
    );
    return res.json(logs.rows);
  } catch (error) {
    console.error("Get endpoint logs failed:", error.code || "database error");
    return res.status(500).json({ message: "Failed to fetch logs." });
  }
};

exports.getEndpoints = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT endpoints.*, endpoint_auth.auth_type, endpoint_auth.last_test_status,
              endpoint_auth.last_tested_at, endpoint_auth.encrypted_config
       FROM endpoints
       LEFT JOIN endpoint_auth
         ON endpoint_auth.endpoint_id = endpoints.id
        AND endpoint_auth.user_id = endpoints.user_id
       WHERE endpoints.user_id = $1
       ORDER BY endpoints.created_at DESC`,
      [req.user.id]
    );
    const endpoints = result.rows.map((row) => {
      const { encrypted_config: encryptedConfig, last_test_status: testStatus, last_tested_at: testedAt, auth_type: authType, ...endpoint } = row;
      const config = readAuthForDisplay({ encrypted_config: encryptedConfig, auth_type: authType });
      return {
        ...endpoint,
        url: redactUrl(endpoint.url),
        ...publicAuthMetadata(config, testStatus, testedAt),
      };
    });
    return res.json(endpoints);
  } catch (error) {
    console.error("Get endpoints failed:", error.code || "database error");
    return res.status(500).json({ message: "Failed to fetch endpoints." });
  }
};

exports.deleteEndpoint = async (req, res) => {
  try {
    const result = await db.query(
      "DELETE FROM endpoints WHERE id = $1 AND user_id = $2",
      [req.params.id, req.user.id]
    );
    if (!result.rowCount) return res.status(404).json({ message: "Endpoint not found" });
    return res.json({ message: "Endpoint deleted successfully" });
  } catch (error) {
    console.error("Delete endpoint failed:", error.code || "database error");
    return res.status(500).json({ message: "Failed to delete endpoint." });
  }
};

exports.bulkImportEndpoints = async (req, res) => {
  const { endpoints } = req.body;
  if (!Array.isArray(endpoints) || endpoints.length === 0 || endpoints.length > 100) {
    return res.status(400).json({ message: "Provide between 1 and 100 endpoints." });
  }

  let validated;
  try {
    validated = endpoints.map((item) => ({
      ...validateEndpoint(item),
      auth: validateAuthConfig(item.auth),
      settings: validateMonitoringSettings(item),
    }));
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    for (const endpoint of validated) {
      const result = await client.query(
        `INSERT INTO endpoints (user_id, name, url, method, category)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [req.user.id, endpoint.name, endpoint.url, endpoint.method, endpoint.category]
      );
      await saveAuthConfig(client, result.rows[0].id, req.user.id, endpoint.auth);
      await applyMonitoringSettings(client, result.rows[0].id, endpoint.settings);
    }
    await client.query("COMMIT");
    return res.status(201).json({ message: `${validated.length} endpoints imported successfully` });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Bulk import failed:", error.code || "database error");
    return res.status(500).json({ message: "Bulk import failed." });
  } finally {
    client.release();
  }
};

exports.getPublicStatus = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT endpoints.id, endpoints.name, method, category, status, response_time,
              uptime_percentage, last_checked_at
       FROM endpoints JOIN users ON users.id = endpoints.user_id
       WHERE endpoints.user_id = $1 AND users.public_status_enabled
       ORDER BY category ASC, endpoints.name ASC`,
      [req.params.userId]
    );
    // Monitored URLs are deliberately left out: this route is public and its ids are guessable.
    const endpoints = result.rows;
    const total = endpoints.length;
    const down = endpoints.filter((item) => ["DOWN", "AUTH_FAILED"].includes(item.status)).length;
    const up = endpoints.filter((item) => item.status === "UP").length;
    let overallStatus = "All Systems Operational";
    if (!total) overallStatus = "No APIs Available";
    else if (down) overallStatus = "Some Systems Are Down";
    return res.json({ overallStatus, total, up, down, endpoints });
  } catch (error) {
    console.error("Public status request failed:", error.code || "database error");
    return res.status(500).json({ message: "Failed to fetch public status." });
  }
};

exports.getIncidents = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT incidents.*, endpoints.name AS endpoint_name, endpoints.url AS endpoint_url
       FROM incidents
       JOIN endpoints ON incidents.endpoint_id = endpoints.id
       WHERE endpoints.user_id = $1
       ORDER BY incidents.started_at DESC`,
      [req.user.id]
    );
    return res.json(result.rows.map((incident) => ({
      ...incident,
      endpoint_url: redactUrl(incident.endpoint_url),
    })));
  } catch (error) {
    console.error("Get incidents failed:", error.code || "database error");
    return res.status(500).json({ message: "Failed to fetch incidents." });
  }
};
