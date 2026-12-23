const db = require("../../config/db");
const { HttpError } = require("../../utils/http");
const { operationsContext } = require("./contextBuilder");
const { keepCited } = require("./responseValidator");
const aiService = require("./aiService");

const REUSE_MINUTES = 10;

const latest = async (userId, range, maxAgeMinutes = null) =>
  (await db.query(
    `SELECT id, result, model, created_at FROM ai_analyses
     WHERE user_id = $1 AND kind = 'operations' AND range_key = $2
       AND ($3::int IS NULL OR created_at > NOW() - make_interval(mins => $3::int))
     ORDER BY id DESC LIMIT 1`,
    [userId, range.key, maxAgeMinutes]
  )).rows[0] || null;

const getLatestSummary = (userId, range) => latest(userId, range);

const summarizeOperations = async (userId, range) => {
  const recent = await latest(userId, range, REUSE_MINUTES);
  if (recent) return recent;
  const context = await operationsContext(userId, range);
  if (!context.data.totals.checks) throw new HttpError(409, "There are no checks in this period to summarise yet.");
  const { result, model } = await aiService.run({ userId, kind: "operations", context });
  result.observations = keepCited(result.observations, context.refs);
  return (await db.query(
    `INSERT INTO ai_analyses (user_id, kind, range_key, result, model)
     VALUES ($1, 'operations', $2, $3, $4) RETURNING id, result, model, created_at`,
    [userId, range.key, JSON.stringify(result), model]
  )).rows[0];
};

module.exports = { summarizeOperations, getLatestSummary };
