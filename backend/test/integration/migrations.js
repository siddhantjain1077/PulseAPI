const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { db, silence } = require("../helpers/harness");
const initDatabase = require("../../config/initDb");

describe("migrations", () => {
  test("upgrading a 1.x database keeps every row and is safe to repeat", async () => {
    silence();
    const baseline = fs.readFileSync(path.join(__dirname, "../../migrations/001_baseline.sql"), "utf8").replace(/^--.*$/gm, "");
    for (const statement of baseline.split(";").filter((part) => part.trim())) await db.query(statement);

    await db.query("INSERT INTO users (name, email, password) VALUES ('Old', 'old@example.test', 'hash')");
    await db.query("INSERT INTO endpoints (user_id, name, url, status) VALUES (1, 'Legacy', 'https://example.com/', 'DOWN')");
    await db.query("INSERT INTO endpoint_auth (endpoint_id, user_id, auth_type, encrypted_config) VALUES (1, 1, 'BEARER', 'v1:a:b:c')");
    await db.query("INSERT INTO api_logs (endpoint_id, status, response_time) VALUES (1, 'DOWN', 12)");
    // 1.x could open duplicates, so the upgrade has to tolerate them.
    await db.query("INSERT INTO incidents (endpoint_id, title) VALUES (1, 'one'), (1, 'two')");

    const tables = ["users", "endpoints", "endpoint_auth", "api_logs", "incidents"];
    const snapshot = async () => Object.fromEntries(await Promise.all(
      tables.map(async (table) => [table, (await db.query(`SELECT * FROM ${table} ORDER BY 1`)).rows])
    ));
    const before = await snapshot();
    await initDatabase();
    await initDatabase();
    const after = await snapshot();

    for (const table of tables) {
      assert.equal(after[table].length, before[table].length, table);
      before[table].forEach((row, index) => assert.deepEqual({ ...after[table][index], ...row }, after[table][index], table));
    }
    const endpoint = after.endpoints[0];
    assert.equal(endpoint.monitoring_enabled, true);
    assert.equal(endpoint.check_interval_seconds, 60);
    assert.equal(after.users[0].email_alerts, true);
    assert.equal((await db.query("SELECT * FROM schema_migrations")).rows.length, 3);
  });
});
