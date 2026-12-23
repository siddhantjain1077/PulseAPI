/** Generated history for local development. Only dev/local.js loads this. */
const bcrypt = require("bcryptjs");

const ENDPOINTS = [
  { name: "Posts API", url: "https://jsonplaceholder.typicode.com/posts/1", category: "Content", base: 110 },
  { name: "Users API", url: "https://jsonplaceholder.typicode.com/users", category: "Content", base: 140, slowdown: true },
  { name: "GitHub status", url: "https://www.githubstatus.com/api/v2/status.json", category: "Third party", base: 210 },
  { name: "Example homepage", url: "https://example.com/", category: "Web", base: 75, outages: [[3000, 45], [900, 12]] },
  { name: "Orders API", url: "https://pulseapi-demo.invalid/orders", category: "Commerce", base: 180, outages: [[4200, 60], [40, 40]] },
];
const DAYS = 7;
const STEP_MINUTES = 5;

module.exports = async (db, account) => {
  if ((await db.query("SELECT id FROM users WHERE email = $1", [account.email])).rows.length) return;
  const user = (await db.query(
    "INSERT INTO users (name, email, password) VALUES ($1, $2, $3) RETURNING id",
    [account.name, account.email, await bcrypt.hash(account.password, 10)]
  )).rows[0];

  for (const spec of ENDPOINTS) {
    const { id } = (await db.query(
      "INSERT INTO endpoints (user_id, name, url, category, created_at) VALUES ($1, $2, $3, $4, NOW() - INTERVAL '7 days') RETURNING id",
      [user.id, spec.name, spec.url, spec.category]
    )).rows[0];

    const logs = [];
    for (let ago = DAYS * 1440; ago > 0; ago -= STEP_MINUTES) {
      const down = (spec.outages || []).some(([start, length]) => ago <= start && ago > start - length);
      const daily = 1 + 0.2 * Math.sin((ago / 1440) * 2 * Math.PI);
      const slow = spec.slowdown && ago < 300 ? 3.2 : 1;
      logs.push({
        ago, status: down ? "DOWN" : "UP", code: down ? 503 : 200, type: down ? "HTTP" : null,
        ms: Math.round(spec.base * daily * slow * (0.85 + Math.random() * 0.3)),
        error: down ? "The API responded with HTTP 503. Only a 2xx response counts as a successful test." : null,
      });
    }
    await db.query(
      `INSERT INTO api_logs (endpoint_id, status, response_time, status_code, error_message, failure_type, checked_at)
       SELECT $1, x.status, x.ms, x.code, x.error, x.type, NOW() - make_interval(mins => x.ago)
       FROM jsonb_to_recordset($2::jsonb) AS x(status text, ms int, code int, error text, type text, ago int)`,
      [id, JSON.stringify(logs)]
    );
    for (const [start, length] of spec.outages || []) {
      const resolved = start > length;
      const incident = (await db.query(
        `INSERT INTO incidents (endpoint_id, title, status, error_message, failure_type, status_code, severity, failed_checks,
           started_at, resolved_at, duration_minutes, last_failure_at, deduplicated, root_cause, resolution_notes)
         VALUES ($1, $2, $3, $4, 'HTTP', 503, 'HIGH', $5, NOW() - make_interval(mins => $6::int),
           CASE WHEN $7::int IS NULL THEN NULL ELSE NOW() - make_interval(mins => $7::int) END, $8,
           NOW() - make_interval(mins => $9::int), TRUE, $10, $11) RETURNING id`,
        [id, `${spec.name} is DOWN`, resolved ? "RESOLVED" : "ONGOING", "The API responded with HTTP 503. Only a 2xx response counts as a successful test.",
          Math.ceil(length / STEP_MINUTES), start, resolved ? start - length : null, resolved ? length : null, Math.max(start - length, 0),
          resolved ? "The load balancer had no healthy instances after a deploy." : null,
          resolved ? "Rolled back the deploy and raised the health-check grace period." : null]
      )).rows[0];
      await db.query(
        `UPDATE api_logs SET incident_id = $1 WHERE endpoint_id = $2 AND status = 'DOWN'
           AND checked_at BETWEEN NOW() - make_interval(mins => $3::int + 1) AND NOW() - make_interval(mins => $4::int - 1)`,
        [incident.id, id, start, start - length]
      );
    }
    const last = logs.at(-1);
    await db.query(
      `UPDATE endpoints SET status = $2, response_time = $3, last_checked_at = NOW() - INTERVAL '5 minutes',
         uptime_percentage = (SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'UP') / COUNT(*), 2) FROM api_logs WHERE endpoint_id = $1)
       WHERE id = $1`,
      [id, last.status, last.ms]
    );
  }
};
