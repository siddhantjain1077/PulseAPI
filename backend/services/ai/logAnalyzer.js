const db = require("../../config/db");
const { getLog } = require("../logService");
const { logContext } = require("./contextBuilder");
const aiService = require("./aiService");

/** A recorded check never changes, so its explanation is generated once and reused. */
const explainLog = async (userId, logId) => {
  const log = await getLog(userId, logId);
  const existing = await db.query(
    "SELECT id, result, model, created_at FROM ai_analyses WHERE user_id = $1 AND log_id = $2 AND kind = 'log' LIMIT 1",
    [userId, logId]
  );
  if (existing.rows.length) return existing.rows[0];

  const context = await logContext(userId, log);
  const { result, model } = await aiService.run({ userId, kind: "log", context });
  return (await db.query(
    `INSERT INTO ai_analyses (user_id, kind, log_id, result, model)
     VALUES ($1, 'log', $2, $3, $4) RETURNING id, result, model, created_at`,
    [userId, logId, JSON.stringify(result), model]
  )).rows[0];
};

module.exports = { explainLog };
