const { describe, test, before } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, addLogs, PUBLIC_URL } = require("../helpers/harness");

describe("api", () => {
  let app;
  let alice;
  let bob;
  let endpointId;
  before(async () => {
    app = await startApp();
    alice = await app.register();
    bob = await app.register();
    endpointId = (await app.call("POST", "/endpoints", {
      token: alice.token,
      body: { name: "Payments", url: `${PUBLIC_URL}/pay?api_key=real-secret&page=1`, auth: { type: "BEARER", value: "bearer-secret" } },
    })).body.endpointId;
  });

  const get = (path, token = alice.token) => app.call("GET", path, { token });

  test("registration and login validate input and hide internals", async () => {
    const post = (path, body) => app.call("POST", path, { body });
    assert.equal((await post("/auth/register", { name: "A", email: "a@example.test", password: "short" })).status, 400);
    assert.equal((await post("/auth/register", { name: "A", email: { $ne: 1 }, password: "long-enough" })).status, 400);
    assert.equal((await post("/auth/register", { name: "A", email: alice.email, password: "long-enough" })).status, 409);
    assert.equal((await post("/auth/login", { email: alice.email, password: "correct-horse" })).status, 200);
    assert.equal((await post("/auth/login", { email: alice.email, password: "wrong" })).status, 401);
    assert.equal((await post("/auth/login")).status, 400);
  });

  test("repeated logins from one address are limited", async () => {
    const statuses = [];
    for (let index = 0; index < 22; index += 1) {
      statuses.push((await app.call("POST", "/auth/login", { ip: "203.0.113.9", body: { email: "x@example.test", password: "nope" } })).status);
    }
    assert.equal(statuses[0], 401);
    assert.equal(statuses.at(-1), 429);
  });

  test("every private route needs a token", async () => {
    for (const path of ["/endpoints", "/analytics/overview", "/logs", "/logs/groups", "/incidents/1", "/anomalies", "/reports", "/reports/export?type=endpoints", "/account", "/account/keys", "/ai/status", "/ai/conversations"]) {
      assert.equal((await app.call("GET", path)).status, 401, path);
    }
  });

  test("secrets never appear in endpoint responses", async () => {
    for (const path of ["/endpoints", `/endpoints/${endpointId}`, "/analytics/overview", "/reports", "/reports/export?type=endpoints"]) {
      const text = JSON.stringify((await get(path)).body);
      assert.doesNotMatch(text, /real-secret|bearer-secret|encrypted_config/, path);
    }
  });

  test("saving the edit form keeps a secret in the URL", async () => {
    const { body } = await get(`/endpoints/${endpointId}`);
    assert.match(decodeURIComponent(body.url), /\[REDACTED\]/);
    const saved = await app.call("PUT", `/endpoints/${endpointId}`, { token: alice.token, body: { name: "Payments", url: body.url, method: "GET", category: "Billing" } });
    assert.equal(saved.status, 200);
    const { rows } = await app.db.query("SELECT url, category FROM endpoints WHERE id = $1", [endpointId]);
    assert.match(rows[0].url, /api_key=real-secret/);
    assert.equal(rows[0].category, "Billing");
    const created = await app.call("POST", "/endpoints", { token: alice.token, body: { name: "Copy", url: body.url } });
    assert.equal(created.status, 400);
  });

  test("monitoring settings can change alone and are validated", async () => {
    const put = (body) => app.call("PUT", `/endpoints/${endpointId}`, { token: alice.token, body });
    assert.equal((await put({ monitoring_enabled: false })).status, 200);
    const { body } = await get(`/endpoints/${endpointId}`);
    assert.equal(body.monitoring_enabled, false);
    assert.equal(body.name, "Payments");
    for (const invalid of [{ check_interval_seconds: 5 }, { timeout_ms: 1 }, { latency_threshold_ms: -1 }, { request_headers: { "X-Api-Key": "abc" } }, { monitoring_enabled: "yes" }, {}]) {
      assert.equal((await put(invalid)).status, 400, JSON.stringify(invalid));
    }
  });

  test("another user's records are not found", async () => {
    const { rows } = await app.db.query("INSERT INTO incidents (endpoint_id, title) VALUES ($1, 'Private') RETURNING id", [endpointId]);
    await addLogs(endpointId, [{ minutesAgo: 1 }]);
    const log = (await get("/logs")).body.logs[0];
    for (const path of [`/endpoints/${endpointId}`, `/endpoints/${endpointId}/logs`, `/analytics/endpoints/${endpointId}`, `/incidents/${rows[0].id}`, `/logs/${log.id}`]) {
      assert.equal((await get(path, bob.token)).status, 404, path);
    }
    assert.equal((await app.call("PATCH", `/incidents/${rows[0].id}`, { token: bob.token, body: { acknowledged: true } })).status, 404);
    assert.equal((await app.call("DELETE", `/endpoints/${endpointId}`, { token: bob.token })).status, 404);
    assert.deepEqual((await get("/logs", bob.token)).body.logs, []);
    assert.deepEqual((await get("/endpoints/incidents", bob.token)).body, []);
    await app.db.query("DELETE FROM incidents WHERE id = $1", [rows[0].id]);
  });

  test("analytics and reports add up", async () => {
    const user = await app.register();
    const { endpointId: id } = (await app.call("POST", "/endpoints", { token: user.token, body: { name: "Math", url: `${PUBLIC_URL}/` } })).body;
    await addLogs(id, [
      { ms: 100, minutesAgo: 5 }, { ms: 300, minutesAgo: 10 },
      { status: "DOWN", ms: 9000, code: 503, error: "boom", type: "HTTP", minutesAgo: 15 },
      { status: "AUTH_FAILED", ms: 50, code: 401, error: "denied", type: "AUTHENTICATION", minutesAgo: 20 },
      { ms: 700, minutesAgo: 60 * 30 },
    ]);
    const { body } = await get("/analytics/overview?range=24h", user.token);
    assert.deepEqual(
      [body.current.checks, body.current.failures, body.current.uptime, body.current.errorRate, body.current.avgResponseMs],
      [4, 2, 75, 50, 200]
    );
    assert.equal(body.previous.checks, 1);
    assert.equal(body.series.length, 48);
    assert.equal(body.series.reduce((sum, bucket) => sum + bucket.checks, 0), 4);
    assert.equal(body.endpoints[0].recent.length, 5);
    assert.ok(Math.abs(new Date(body.endpoints[0].recent.at(-1).at) - Date.now()) < 6 * 60000);
    assert.equal(body.problems[0].name, "Math");
    assert.equal((await get("/reports?range=7d", user.token)).body.current.checks, 5);
    assert.equal((await get("/analytics/overview?range=99y", user.token)).status, 400);
  });

  test("a new workspace gets empty data, not errors or invented numbers", async () => {
    const user = await app.register();
    const { status, body } = await get("/analytics/overview", user.token);
    assert.equal(status, 200);
    assert.equal(body.current.uptime, null);
    assert.equal(body.current.avgResponseMs, null);
  });

  test("logs can be filtered, paged and grouped", async () => {
    const user = await app.register();
    const { endpointId: id } = (await app.call("POST", "/endpoints", { token: user.token, body: { name: "Logs", url: `${PUBLIC_URL}/` } })).body;
    await addLogs(id, [
      ...Array.from({ length: 5 }, (_, index) => ({ minutesAgo: 30 - index })),
      ...Array.from({ length: 3 }, (_, index) => ({ status: "DOWN", code: 503, error: "100% broken", type: "HTTP", minutesAgo: 10 - index })),
      { status: "DOWN", code: null, error: "timed out", type: "TIMEOUT", minutesAgo: 1 },
    ]);
    const count = async (query) => (await get(`/logs?${query}`, user.token)).body.logs.length;
    assert.equal(await count("severity=ERROR"), 4);
    assert.equal(await count("statusCode=5xx"), 3);
    assert.equal(await count("statusCode=200"), 5);
    assert.equal(await count("statusCode=none"), 1);
    assert.equal(await count(`q=${encodeURIComponent("100%")}`), 3);
    assert.equal(await count(`q=${encodeURIComponent("' OR 1=1 --")}`), 0);
    assert.equal(await count(`from=${new Date(Date.now() - 12 * 60000).toISOString()}`), 4);
    assert.equal(await count(`to=${new Date(Date.now() - 12 * 60000).toISOString()}`), 5);

    const seen = [];
    let cursor = "";
    do {
      const { body } = await get(`/logs?limit=4${cursor && `&before=${cursor}`}`, user.token);
      seen.push(...body.logs.map((log) => log.id));
      cursor = body.nextCursor;
    } while (cursor);
    assert.equal(new Set(seen).size, 9);

    const groups = (await get("/logs/groups", user.token)).body;
    assert.deepEqual(groups.map((group) => group.count), [1, 3]);
    for (const bad of ["severity=constructor", "statusCode=abc", "from=never", "before=-1", "endpointId=x"]) {
      assert.equal((await get(`/logs?${bad}`, user.token)).status, 400, bad);
    }
  });

  test("incidents keep notes but cannot be closed by hand", async () => {
    const { rows } = await app.db.query("INSERT INTO incidents (endpoint_id, title, error_message) VALUES ($1, 'Down', 'HTTP 503') RETURNING id", [endpointId]);
    const patch = (body) => app.call("PATCH", `/incidents/${rows[0].id}`, { token: alice.token, body });
    assert.equal((await patch({ status: "RESOLVED" })).status, 400);
    assert.equal((await patch({})).status, 400);
    const saved = await patch({ acknowledged: true, resolution_notes: "Rotated password=hunter2secret", root_cause: "Expired key" });
    assert.equal(saved.body.status, "ONGOING");
    assert.ok(saved.body.acknowledged_at);
    assert.doesNotMatch(saved.body.resolution_notes, /hunter2/);
    assert.equal((await patch({ resolution_notes: null })).body.root_cause, "Expired key");
    const { body } = await get(`/incidents/${rows[0].id}`);
    assert.deepEqual(body.timeline.map((event) => event.type), ["OPENED", "ACKNOWLEDGED", "NOTE_UPDATED", "NOTE_UPDATED"]);
  });

  test("access keys are shown once, read-only, rotatable and revocable", async () => {
    const created = await app.call("POST", "/account/keys", { token: alice.token, body: { name: "CI", expiresInDays: 30 } });
    assert.equal(created.status, 201);
    const { key, id } = created.body;
    assert.equal((await get("/endpoints", key)).status, 200);
    assert.equal((await app.call("DELETE", `/endpoints/${endpointId}`, { token: key })).status, 403);
    assert.equal((await get("/account/keys", key)).status, 403);
    assert.equal((await get("/ai/status", key)).status, 403);
    const stored = JSON.stringify((await app.db.query("SELECT * FROM access_keys")).rows) + JSON.stringify((await get("/account/keys")).body);
    assert.ok(!stored.includes(key));
    assert.equal((await app.call("POST", `/account/keys/${id}/rotate`, { token: bob.token })).status, 404);

    const rotated = (await app.call("POST", `/account/keys/${id}/rotate`, { token: alice.token })).body.key;
    assert.equal((await get("/endpoints", key)).status, 401);
    assert.equal((await get("/endpoints", rotated)).status, 200);
    assert.equal((await app.call("DELETE", `/account/keys/${id}`, { token: alice.token })).status, 204);
    assert.equal((await get("/endpoints", rotated)).status, 401);

    const expiring = (await app.call("POST", "/account/keys", { token: alice.token, body: { name: "Old", expiresInDays: 1 } })).body;
    await app.db.query("UPDATE access_keys SET expires_at = NOW() - INTERVAL '1 hour' WHERE id = $1", [expiring.id]);
    assert.equal((await get("/endpoints", expiring.key)).status, 401);
  });

  test("the public status page hides URLs and can be switched off", async () => {
    const path = `/endpoints/public-status/${alice.id}`;
    const open = await app.call("GET", path);
    assert.equal(open.body.total, 1);
    assert.equal("url" in open.body.endpoints[0], false);
    await app.call("PATCH", "/account", { token: alice.token, body: { public_status_enabled: false } });
    assert.equal((await app.call("GET", path)).body.total, 0);
  });

  test("notifications list incidents and can be marked as seen", async () => {
    assert.ok((await get("/account/notifications")).body.unread > 0);
    await app.call("POST", "/account/notifications/seen", { token: alice.token });
    assert.equal((await get("/account/notifications")).body.unread, 0);
  });

  test("CSV exports neutralise spreadsheet formulas", async () => {
    const user = await app.register();
    await app.call("POST", "/endpoints", { token: user.token, body: { name: '=HYPERLINK("x"),1', url: `${PUBLIC_URL}/` } });
    const { status, body } = await get("/reports/export?type=endpoints", user.token);
    assert.equal(status, 200);
    assert.ok(body.includes(`"'=HYPERLINK(""x""),1"`));
    assert.equal((await get("/reports/export?type=users", user.token)).status, 400);
  });

  test("health routes and malformed JSON", async () => {
    assert.equal((await app.call("GET", "/health")).body.status, "UP");
    assert.equal((await app.call("GET", "/health/ready")).body.database, "UP");
    assert.equal((await app.call("GET", "/nothing", { token: alice.token })).status, 404);
  });
});
