const express = require("express");
const protect = require("../middleware/authMiddleware");
const analytics = require("../services/analyticsService");
const logs = require("../services/logService");
const incidents = require("../services/incidentQueries");
const { getLatestAnalysis } = require("../services/ai/incidentAnalyzer");
const { exportReport, EXPORT_TYPES } = require("../services/reportExport");
const db = require("../config/db");
const { HttpError, parseId, parseRange } = require("../utils/http");

// Express 5 forwards rejected promises to the error handler, so no try/catch is needed here.
const router = express.Router();
const guarded = express.Router();
router.use(["/analytics", "/logs", "/incidents", "/anomalies", "/reports"], protect);
router.use(guarded);

guarded.get("/analytics/overview", async (req, res) => {
  res.json(await analytics.getOverview(req.user.id, parseRange(req.query.range)));
});

guarded.get("/analytics/endpoints/:id", async (req, res) => {
  const id = parseId(req.params.id);
  const { rows } = await db.query("SELECT id FROM endpoints WHERE id = $1 AND user_id = $2", [id, req.user.id]);
  if (!rows.length) throw new HttpError(404, "Endpoint not found");
  res.json(await analytics.getEndpointAnalytics(req.user.id, id, parseRange(req.query.range)));
});

guarded.get("/logs", async (req, res) => {
  res.json(await logs.searchLogs(req.user.id, req.query));
});

guarded.get("/logs/groups", async (req, res) => {
  res.json(await logs.groupErrors(req.user.id, req.query));
});

guarded.get("/logs/:id", async (req, res) => {
  res.json(await logs.getLog(req.user.id, parseId(req.params.id)));
});

guarded.get("/incidents/:id", async (req, res) => {
  const id = parseId(req.params.id);
  const detail = await incidents.getIncidentDetail(req.user.id, id);
  res.json({ ...detail, analysis: await getLatestAnalysis(req.user.id, id) });
});

guarded.patch("/incidents/:id", async (req, res) => {
  res.json(await incidents.updateIncident(req.user.id, parseId(req.params.id), req.body));
});

guarded.get("/anomalies", async (req, res) => {
  const { status } = req.query;
  if (status && !["OPEN", "RESOLVED"].includes(status)) throw new HttpError(400, "Status must be OPEN or RESOLVED.");
  res.json(await analytics.listAnomalies(req.user.id, { status: status || null }));
});

guarded.get("/reports", async (req, res) => {
  res.json(await analytics.getReport(req.user.id, parseRange(req.query.range)));
});

guarded.get("/reports/export", async (req, res) => {
  const { type } = req.query;
  if (!EXPORT_TYPES.includes(type)) throw new HttpError(400, `Export type must be one of: ${EXPORT_TYPES.join(", ")}.`);
  const range = parseRange(req.query.range);
  const csv = exportReport(await analytics.getReport(req.user.id, range), type);
  res.type("text/csv").attachment(`pulseapi-${type}-${range.key}.csv`).send(`\uFEFF${csv}`);
});

module.exports = router;
