/** Gatekeeper for every AI call: availability, daily limits, usage records, validation, safe errors. */
const db = require("../../config/db");
const { HttpError } = require("../../utils/http");
const { getProvider, AiProviderError } = require("./aiProvider");
const { buildPrompt } = require("./promptBuilder");
const { validateAgainstSchema } = require("./responseValidator");
const { sanitize } = require("./contextBuilder");

const envLimit = (name, fallback) => {
  const value = Number(process.env[name]);
  return process.env[name] && Number.isInteger(value) && value >= 0 ? value : fallback;
};
const limits = () => ({
  user: envLimit("AI_USER_DAILY_LIMIT", 50),
  global: envLimit("AI_GLOBAL_DAILY_LIMIT", 500),
});

const SETTINGS = {
  incident: { effort: "medium", timeoutMs: 90000 },
  operations: { effort: "medium", timeoutMs: 90000 },
  assistant: { effort: "medium", timeoutMs: 60000 },
  log: { effort: "low", timeoutMs: 45000 },
};

const SAFE_ERRORS = {
  TIMEOUT: [504, "The AI service took too long to answer. Try again."],
  RATE_LIMITED: [503, "The AI service is busy. Try again in a minute."],
  AUTHENTICATION: [503, "The AI service is not configured correctly."],
  REFUSED: [502, "The AI service declined to answer this request."],
  INVALID_OUTPUT: [502, "The AI service returned an unusable answer. Try again."],
  UNAVAILABLE: [503, "The AI service is unavailable. Monitoring is not affected."],
};

const usedToday = async (userId) => {
  const { rows } = await db.query(
    `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE user_id = $1) AS own
     FROM ai_usage WHERE created_at > NOW() - INTERVAL '24 hours'`,
    [userId]
  );
  return { total: Number(rows[0].total), own: Number(rows[0].own) };
};

const isAvailable = () => Boolean(getProvider());

const run = async ({ userId, kind, context, question, history }) => {
  const provider = getProvider();
  if (!provider) throw new HttpError(503, "AI features are not configured on this server.", "AI_UNAVAILABLE");

  const used = await usedToday(userId);
  const { user, global } = limits();
  if (used.own >= user) throw new HttpError(429, `You have used all ${user} AI requests for the last 24 hours.`, "AI_LIMIT");
  if (used.total >= global) throw new HttpError(429, "The AI request limit for this server has been reached. Try again later.", "AI_LIMIT");

  // Recorded before the call, so requests in progress count towards the limits.
  const { rows } = await db.query(
    "INSERT INTO ai_usage (user_id, feature, provider, model, status) VALUES ($1, $2, $3, $4, 'PENDING') RETURNING id",
    [userId, kind, provider.name, provider.model]
  );
  const startedAt = Date.now();
  const finish = (status, { errorCode = null, usage = {}, model = provider.model } = {}) => db.query(
    `UPDATE ai_usage SET status = $1, error_code = $2, input_tokens = $3, output_tokens = $4, duration_ms = $5, model = $6
     WHERE id = $7`,
    [status, errorCode, usage.inputTokens || 0, usage.outputTokens || 0, Date.now() - startedAt, model, rows[0].id]
  );

  const prompt = buildPrompt(kind, context.data, { question: question && sanitize(question), history });
  let response;
  try {
    response = await provider.complete({ ...prompt, ...SETTINGS[kind] });
    const result = validateAgainstSchema(prompt.schema, response.data);
    await finish("SUCCESS", response);
    return { result, model: response.model };
  } catch (error) {
    const code = error instanceof AiProviderError || error.code === "INVALID_OUTPUT" ? error.code : "UNAVAILABLE";
    await finish("FAILED", { errorCode: code, usage: error.usage || response?.usage });
    console.error(`AI ${kind} request failed:`, code, error.message);
    const [status, message] = SAFE_ERRORS[code];
    throw new HttpError(status, message, `AI_${code}`);
  }
};

const getStatus = async (userId) => {
  const provider = getProvider();
  const used = await usedToday(userId);
  const { rows } = await db.query(
    `SELECT COUNT(*) AS requests, COALESCE(SUM(input_tokens), 0) AS input_tokens, COALESCE(SUM(output_tokens), 0) AS output_tokens,
            COUNT(*) FILTER (WHERE status = 'FAILED') AS failed
     FROM ai_usage WHERE user_id = $1 AND created_at > NOW() - INTERVAL '30 days'`,
    [userId]
  );
  return {
    available: Boolean(provider),
    model: provider?.model || null,
    dailyLimit: limits().user,
    usedToday: used.own,
    last30Days: {
      requests: Number(rows[0].requests),
      failed: Number(rows[0].failed),
      inputTokens: Number(rows[0].input_tokens),
      outputTokens: Number(rows[0].output_tokens),
    },
  };
};

module.exports = { run, isAvailable, getStatus };
