const test = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");

process.env.CREDENTIAL_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");

const calls = [];
const savedAuth = require("../services/endpointAuth");
const encryptedConfig = savedAuth.encryptAuthConfig({
  type: "API_KEY_HEADER",
  headerName: "x-api-key",
  value: "private-monitoring-key",
});

const fakeDb = {
  async query(sql, values = []) {
    calls.push({ sql, values });
    if (sql.includes("SELECT encrypted_config")) {
      return { rows: [{ encrypted_config: encryptedConfig }] };
    }
    if (sql.includes("COUNT(*) AS total_checks")) {
      return { rows: [{ total_checks: "1", up_checks: "1" }] };
    }
    if (sql.includes("SELECT id FROM incidents")) return { rows: [] };
    if (sql.includes("SELECT email FROM users")) return { rows: [] };
    return { rows: [], rowCount: 1 };
  },
};

const databasePath = require.resolve("../config/db");
require.cache[databasePath] = {
  id: databasePath,
  filename: databasePath,
  loaded: true,
  exports: fakeDb,
  children: [],
  paths: [],
};

const { checkSingleEndpoint } = require("../services/apiChecker");
const endpoint = {
  id: 21,
  user_id: 7,
  name: "Test API",
  url: "https://93.184.216.34/health",
  method: "GET",
  status: "UNKNOWN",
};

test("manual and scheduled checker path applies saved auth and logs success without storing credentials", async () => {
  calls.length = 0;
  const originalAdapter = axios.defaults.adapter;
  let observedConfig;
  axios.defaults.adapter = async (config) => {
    observedConfig = config;
    return { status: 200, data: {}, headers: {}, config, request: {} };
  };

  try {
    await checkSingleEndpoint(endpoint);
  } finally {
    axios.defaults.adapter = originalAdapter;
  }

  assert.equal(observedConfig.headers["x-api-key"], "private-monitoring-key");
  const log = calls.find(({ sql }) => sql.includes("INSERT INTO api_logs"));
  assert.equal(log.values[1], "UP");
  assert.equal(JSON.stringify(log.values).includes("private-monitoring-key"), false);
  assert.equal(calls.some(({ sql }) => sql.includes("UPDATE endpoints")), true);
});

test("checker records 401/403 as authentication failures, not ordinary availability loss", async () => {
  calls.length = 0;
  const originalAdapter = axios.defaults.adapter;
  axios.defaults.adapter = async (config) => ({
    status: 403,
    data: {},
    headers: {},
    config,
    request: {},
  });

  try {
    await checkSingleEndpoint(endpoint);
  } finally {
    axios.defaults.adapter = originalAdapter;
  }

  const log = calls.find(({ sql }) => sql.includes("INSERT INTO api_logs"));
  assert.equal(log.values[1], "AUTH_FAILED");
  assert.equal(log.values[4].includes("403 Forbidden"), true);
  assert.equal(log.values[5], "AUTHENTICATION");
  const uptimeQuery = calls.find(({ sql }) => sql.includes("COUNT(*) AS total_checks"));
  assert.match(uptimeQuery.sql, /status IN \('UP', 'AUTH_FAILED'\)/);
});
