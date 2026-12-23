const db = require("../../config/db");
const { addEvent } = require("../incidentService");
const { incidentContext } = require("./contextBuilder");
const { keepCited } = require("./responseValidator");
const aiService = require("./aiService");

// One failure is often a blip; three in a row is worth paying to analyse.
const AUTO_ANALYSIS_AFTER = 3;

const getLatestAnalysis = async (userId, incidentId) =>
  (await db.query(
    `SELECT id, result, model, created_at FROM ai_analyses
     WHERE user_id = $1 AND incident_id = $2 AND kind = 'incident' ORDER BY id DESC LIMIT 1`,
    [userId, incidentId]
  )).rows[0] || null;

const analyzeIncident = async (userId, incidentId) => {
  const context = await incidentContext(userId, incidentId);
  const { result, model } = await aiService.run({ userId, kind: "incident", context });
  result.evidence = keepCited(result.evidence, context.refs);
  // A conclusion with no verifiable evidence cannot be a confident one.
  if (!result.evidence.length) result.confidence = "LOW";
  if (context.incident.status !== "RESOLVED") result.resolution_summary = "";

  const { rows } = await db.query(
    `INSERT INTO ai_analyses (user_id, kind, incident_id, result, model)
     VALUES ($1, 'incident', $2, $3, $4) RETURNING id, result, model, created_at`,
    [userId, incidentId, JSON.stringify(result), model]
  );
  await addEvent(incidentId, "AI_ANALYZED", "AI analysis was generated.");
  return rows[0];
};

/** Listener for the checker. Runs in the background and never throws. */
const autoAnalyze = async ({ endpoint, incident }) => {
  try {
    if (process.env.AI_AUTO_ANALYZE === "false" || !aiService.isAvailable()) return;
    if (incident.failedChecks !== AUTO_ANALYSIS_AFTER) return;
    if (await getLatestAnalysis(endpoint.user_id, incident.id)) return;
    await analyzeIncident(endpoint.user_id, incident.id);
  } catch (error) {
    console.error(`Automatic analysis of incident ${incident.id} skipped:`, error.message);
  }
};

module.exports = { analyzeIncident, getLatestAnalysis, autoAnalyze, AUTO_ANALYSIS_AFTER };
