const db = require("../../config/db");
const { HttpError, parseId } = require("../../utils/http");
const { assistantContext } = require("./contextBuilder");
const { keepCited } = require("./responseValidator");
const aiService = require("./aiService");

const MAX_QUESTION = 1000;
const HISTORY_MESSAGES = 6;

const optionalId = (value) => (value == null ? undefined : parseId(value));

const requireConversation = async (userId, id) => {
  const { rows } = await db.query("SELECT id, title, created_at, updated_at FROM ai_conversations WHERE id = $1 AND user_id = $2", [id, userId]);
  if (!rows.length) throw new HttpError(404, "Conversation not found");
  return rows[0];
};

const ask = async (userId, input = {}) => {
  const question = typeof input.question === "string" ? input.question.trim() : "";
  if (!question || question.length > MAX_QUESTION) throw new HttpError(400, `Ask a question of up to ${MAX_QUESTION} characters.`);
  let conversationId = optionalId(input.conversationId);
  let history = [];
  if (conversationId) {
    await requireConversation(userId, conversationId);
    const { rows } = await db.query(
      `SELECT role, content FROM ai_messages WHERE conversation_id = $1 ORDER BY id DESC LIMIT ${HISTORY_MESSAGES}`, [conversationId]
    );
    history = rows.reverse().filter(({ content }) => content).map(({ role, content }) => ({ role, content }));
  }

  const context = await assistantContext(userId, question, {
    incidentId: optionalId(input.incidentId),
    endpointId: optionalId(input.endpointId),
  });
  const { result, model } = await aiService.run({ userId, kind: "assistant", context, question, history });
  result.observations = keepCited(result.observations, context.refs);

  // Saved only after a successful answer, so a failure leaves no half-finished conversation.
  if (!conversationId) {
    conversationId = (await db.query(
      "INSERT INTO ai_conversations (user_id, title) VALUES ($1, $2) RETURNING id", [userId, question.slice(0, 120)]
    )).rows[0].id;
  }
  const { answer, ...details } = result;
  const { rows } = await db.query(
    `INSERT INTO ai_messages (conversation_id, role, content, details)
     VALUES ($1, 'user', $2, NULL), ($1, 'assistant', $3, $4)
     RETURNING id, role, content, details, created_at`,
    [conversationId, question, answer, JSON.stringify({ ...details, model })]
  );
  await db.query("UPDATE ai_conversations SET updated_at = NOW() WHERE id = $1", [conversationId]);
  return { conversationId, messages: rows };
};

const listConversations = async (userId) =>
  (await db.query("SELECT id, title, updated_at FROM ai_conversations WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 50", [userId])).rows;

const getConversation = async (userId, id) => ({
  ...(await requireConversation(userId, id)),
  messages: (await db.query("SELECT id, role, content, details, created_at FROM ai_messages WHERE conversation_id = $1 ORDER BY id", [id])).rows,
});

const deleteConversation = async (userId, id) => {
  await requireConversation(userId, id);
  await db.query("DELETE FROM ai_conversations WHERE id = $1 AND user_id = $2", [id, userId]);
};

module.exports = { ask, listConversations, getConversation, deleteConversation };
