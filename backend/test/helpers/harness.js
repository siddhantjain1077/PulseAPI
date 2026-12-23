process.env.CREDENTIAL_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
process.env.JWT_SECRET = "test-only-secret";
delete process.env.ANTHROPIC_API_KEY;
delete process.env.EMAIL_USER;

const axios = require("axios");
const db = require("../../dev/embeddedDb").installEmbeddedDb();

const silence = () => { console.log = () => {}; console.error = () => {}; };

/** Starts the real app on a free port, once. Responses come back as { status, body, headers }. */
let running;
const startApp = () => { running ??= launch(); return running; };
const stopApp = async () => { if (running) await (await running).stop(); };

const launch = async () => {
  silence();
  await require("../../config/initDb")();
  const app = require("../../app");
  // Each request gets its own client address so rate limits do not leak between tests.
  let address = 0;
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  const call = async (method, path, { token, body, ip } = {}) => {
    address += 1;
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method,
      headers: {
        "X-Forwarded-For": ip || `198.51.${Math.floor(address / 250)}.${(address % 250) + 1}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const isJson = response.headers.get("content-type")?.includes("json");
    return { status: response.status, headers: response.headers, body: isJson ? JSON.parse(text) : text };
  };
  const stop = async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await db.end();
  };
  let users = 0;
  const register = async () => {
    users += 1;
    const { body } = await call("POST", "/auth/register", {
      body: { name: `User ${users}`, email: `user${users}@example.test`, password: "correct-horse" },
    });
    return { token: body.token, id: body.user.id, email: body.user.email };
  };
  return { call, stop, register, db };
};

/** Replaces outbound requests. `reply` returns a status code or throws. */
const mockUpstream = (reply) => {
  const original = axios.defaults.adapter;
  const requests = [];
  axios.defaults.adapter = async (config) => {
    requests.push(config);
    return { status: await reply(config), data: {}, headers: {}, config, request: {} };
  };
  return { requests, restore: () => { axios.defaults.adapter = original; } };
};

const addLogs = async (endpointId, logs) => {
  for (const { status = "UP", ms = 100, code = 200, error = null, type = null, minutesAgo } of logs) {
    await db.query(
      `INSERT INTO api_logs (endpoint_id, status, response_time, status_code, error_message, failure_type, checked_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW() - make_interval(mins => $7::int))`,
      [endpointId, status, ms, code, error, type, minutesAgo]
    );
  }
};

const PUBLIC_URL = "https://93.184.216.34";

module.exports = { db, startApp, stopApp, mockUpstream, addLogs, silence, PUBLIC_URL };
