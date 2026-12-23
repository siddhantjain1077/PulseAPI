const express = require("express");
const protect = require("../middleware/authMiddleware");
const { requireSession } = require("../middleware/authMiddleware");
const accessKeys = require("../services/accessKeys");
const db = require("../config/db");
const { HttpError, parseId } = require("../utils/http");

const router = express.Router();
router.use(protect, requireSession);

const ACCOUNT_COLUMNS = "id, name, email, created_at, email_alerts, public_status_enabled";

router.get("/", async (req, res) => {
  const { rows } = await db.query(`SELECT ${ACCOUNT_COLUMNS} FROM users WHERE id = $1`, [req.user.id]);
  if (!rows.length) throw new HttpError(404, "Account not found");
  // Whether the server can send email at all, so the UI does not promise alerts it cannot deliver.
  res.json({ ...rows[0], email_configured: Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS) });
});

router.patch("/", async (req, res) => {
  const { name, email_alerts: emailAlerts, public_status_enabled: publicStatus } = req.body;
  if (name !== undefined && (typeof name !== "string" || !name.trim() || name.trim().length > 100)) {
    throw new HttpError(400, "Name must be 1 to 100 characters.");
  }
  if ([emailAlerts, publicStatus].some((value) => value !== undefined && typeof value !== "boolean")) {
    throw new HttpError(400, "Settings must be on or off.");
  }
  const { rows } = await db.query(
    `UPDATE users SET name = COALESCE($1, name), email_alerts = COALESCE($2, email_alerts),
       public_status_enabled = COALESCE($3, public_status_enabled)
     WHERE id = $4 RETURNING ${ACCOUNT_COLUMNS}`,
    [name?.trim() ?? null, emailAlerts ?? null, publicStatus ?? null, req.user.id]
  );
  if (!rows.length) throw new HttpError(404, "Account not found");
  res.json(rows[0]);
});

router.get("/notifications", async (req, res) => {
  const { rows } = await db.query(
    `WITH events AS (
       SELECT 'incident-opened' AS kind, i.id AS target_id, i.title, i.error_message AS detail, i.started_at AS at
       FROM incidents i JOIN endpoints e ON e.id = i.endpoint_id WHERE e.user_id = $1
       UNION ALL
       SELECT 'incident-resolved', i.id, i.title, 'Resolved after ' || i.duration_minutes || ' min', i.resolved_at
       FROM incidents i JOIN endpoints e ON e.id = i.endpoint_id WHERE e.user_id = $1 AND i.resolved_at IS NOT NULL
       UNION ALL
       SELECT 'anomaly', a.endpoint_id, e.name, a.message, a.detected_at
       FROM anomaly_events a JOIN endpoints e ON e.id = a.endpoint_id
       WHERE e.user_id = $1 AND a.severity <> 'LOW'
     )
     SELECT events.*, (users.notifications_seen_at IS NULL OR events.at > users.notifications_seen_at) AS unread
     FROM events JOIN users ON users.id = $1
     WHERE events.at > NOW() - INTERVAL '14 days'
     ORDER BY events.at DESC LIMIT 30`,
    [req.user.id]
  );
  res.json({ notifications: rows, unread: rows.filter((row) => row.unread).length });
});

router.post("/notifications/seen", async (req, res) => {
  await db.query("UPDATE users SET notifications_seen_at = NOW() WHERE id = $1", [req.user.id]);
  res.status(204).end();
});

router.get("/keys", async (req, res) => {
  res.json(await accessKeys.listKeys(req.user.id));
});

router.post("/keys", async (req, res) => {
  res.status(201).json(await accessKeys.createKey(req.user.id, req.body));
});

router.post("/keys/:id/rotate", async (req, res) => {
  res.json(await accessKeys.rotateKey(req.user.id, parseId(req.params.id)));
});

router.delete("/keys/:id", async (req, res) => {
  await accessKeys.revokeKey(req.user.id, parseId(req.params.id));
  res.status(204).end();
});

module.exports = router;
