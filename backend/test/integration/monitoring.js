const { describe, test, before } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, mockUpstream, addLogs, PUBLIC_URL } = require("../helpers/harness");
const { checkSingleEndpoint, checkDueEndpoints } = require("../../services/apiChecker");

describe("monitoring", () => {
  let app;
  let user;
  before(async () => { app = await startApp(); user = await app.register(); });

  const createEndpoint = async (body = {}) =>
    (await app.call("POST", "/endpoints", { token: user.token, body: { name: "API", url: `${PUBLIC_URL}/health`, ...body } })).body.endpointId;
  const load = async (id) => (await app.db.query("SELECT * FROM endpoints WHERE id = $1", [id])).rows[0];
  const incidentsOf = async (id) => (await app.db.query("SELECT * FROM incidents WHERE endpoint_id = $1 ORDER BY id", [id])).rows;
  const pretendLastCheck = (id, seconds) =>
    app.db.query("UPDATE endpoints SET last_checked_at = NOW() - make_interval(secs => $2::int) WHERE id = $1", [id, seconds]);

  test("an outage is one incident with a timeline, closed by recovery", async (t) => {
    let status = 503;
    const upstream = mockUpstream(() => status);
    t.after(upstream.restore);
    const id = await createEndpoint();
    await checkSingleEndpoint(await load(id));
    await checkSingleEndpoint(await load(id));
    status = 401;
    await checkSingleEndpoint(await load(id));

    let incidents = await incidentsOf(id);
    assert.equal(incidents.length, 1);
    assert.equal(incidents[0].failed_checks, 3);
    assert.equal(incidents[0].failure_type, "AUTHENTICATION");

    status = 200;
    await checkSingleEndpoint(await load(id));
    incidents = await incidentsOf(id);
    assert.equal(incidents[0].status, "RESOLVED");
    assert.equal(incidents[0].duration_minutes, 0);

    const { body } = await app.call("GET", `/incidents/${incidents[0].id}`, { token: user.token });
    assert.deepEqual(body.timeline.map((event) => event.type), ["OPENED", "FAILURE_CHANGED", "RESOLVED"]);
    assert.equal(body.checks.length, 4);
    const linked = await app.call("GET", `/logs?incidentId=${incidents[0].id}`, { token: user.token });
    assert.equal(linked.body.logs.length, 3);
  });

  test("simultaneous checks share one request and one incident", async (t) => {
    const upstream = mockUpstream(() => 500);
    t.after(upstream.restore);
    const endpoint = await load(await createEndpoint());
    await Promise.all([checkSingleEndpoint(endpoint), checkSingleEndpoint(endpoint), checkSingleEndpoint(endpoint)]);
    assert.equal(upstream.requests.length, 1);
    assert.equal((await incidentsOf(endpoint.id)).length, 1);
  });

  test("the database refuses a second open incident", async () => {
    const id = await createEndpoint();
    const insert = () => app.db.query("INSERT INTO incidents (endpoint_id, title, deduplicated) VALUES ($1, 'x', TRUE)", [id]);
    await insert();
    await assert.rejects(insert(), /uq_incidents_one_open_per_endpoint/);
  });

  test("the scheduler skips paused endpoints and respects intervals", async (t) => {
    const upstream = mockUpstream(() => 200);
    t.after(upstream.restore);
    await app.db.query("UPDATE endpoints SET monitoring_enabled = FALSE");
    const paused = await createEndpoint({ url: `${PUBLIC_URL}/paused`, monitoring_enabled: false });
    const early = await createEndpoint({ url: `${PUBLIC_URL}/early`, check_interval_seconds: 300 });
    const due = await createEndpoint({ url: `${PUBLIC_URL}/due`, check_interval_seconds: 300 });
    const minute = await createEndpoint({ url: `${PUBLIC_URL}/minute` });
    await pretendLastCheck(paused, 9999);
    await pretendLastCheck(early, 120);
    await pretendLastCheck(due, 298);
    await pretendLastCheck(minute, 52);
    await checkDueEndpoints();
    assert.deepEqual(upstream.requests.map((request) => new URL(request.url).pathname).sort(), ["/due", "/minute"]);
  });

  test("timeout, headers and body reach the request", async (t) => {
    const upstream = mockUpstream(() => 200);
    t.after(upstream.restore);
    const id = await createEndpoint({ method: "POST", timeout_ms: 3000, request_headers: { "X-Region": "eu" }, request_body: '{"ping":1}' });
    await checkSingleEndpoint(await load(id));
    const [request] = upstream.requests;
    assert.equal(request.timeout, 3000);
    assert.equal(request.headers["X-Region"], "eu");
    assert.equal(request.data, '{"ping":1}');
  });

  test("anomalies open once, update while they last and then resolve", async (t) => {
    const upstream = mockUpstream(() => 200);
    t.after(upstream.restore);
    const id = await createEndpoint({ latency_threshold_ms: 500 });
    await addLogs(id, Array.from({ length: 5 }, (_, index) => ({ ms: 900, minutesAgo: index + 1 })));
    const { evaluateEndpoint } = require("../../services/anomalyDetector");
    const endpoint = await load(id);
    await evaluateEndpoint(endpoint);
    await evaluateEndpoint(endpoint);
    let list = (await app.call("GET", "/anomalies", { token: user.token })).body.filter((item) => item.endpoint_id === id);
    assert.equal(list.length, 1);
    assert.equal(list[0].occurrences, 2);
    await checkSingleEndpoint(endpoint);
    list = (await app.call("GET", "/anomalies?status=OPEN", { token: user.token })).body.filter((item) => item.endpoint_id === id);
    assert.equal(list.length, 0);
  });

  test("an endpoint whose credentials cannot be decrypted fails safely and does not break the list", async () => {
    const id = await createEndpoint({ auth: { type: "BEARER", value: "private-token" } });
    await app.db.query("UPDATE endpoint_auth SET encrypted_config = 'v1:AAAA:AAAA:AAAA' WHERE endpoint_id = $1", [id]);
    await checkSingleEndpoint(await load(id));
    assert.equal((await incidentsOf(id))[0].failure_type, "CONFIGURATION");
    const { status, body } = await app.call("GET", "/endpoints", { token: user.token });
    assert.equal(status, 200);
    assert.equal(body.find((endpoint) => endpoint.id === id).auth_test_status, "UNREADABLE");
  });
});
