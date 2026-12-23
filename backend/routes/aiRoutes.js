const express = require("express");
const protect = require("../middleware/authMiddleware");
const { requireSession } = require("../middleware/authMiddleware");
const { aiLimiter } = require("../middleware/rateLimits");
const aiService = require("../services/ai/aiService");
const assistant = require("../services/ai/assistant");
const { analyzeIncident } = require("../services/ai/incidentAnalyzer");
const { explainLog } = require("../services/ai/logAnalyzer");
const { summarizeOperations, getLatestSummary } = require("../services/ai/performanceAnalyzer");
const { parseId, parseRange } = require("../utils/http");

const router = express.Router();
router.use(protect, requireSession);

router.get("/status", async (req, res) => {
  res.json(await aiService.getStatus(req.user.id));
});

router.post("/chat", aiLimiter, async (req, res) => {
  res.json(await assistant.ask(req.user.id, req.body));
});

router.get("/conversations", async (req, res) => {
  res.json(await assistant.listConversations(req.user.id));
});

router.get("/conversations/:id", async (req, res) => {
  res.json(await assistant.getConversation(req.user.id, parseId(req.params.id)));
});

router.delete("/conversations/:id", async (req, res) => {
  await assistant.deleteConversation(req.user.id, parseId(req.params.id));
  res.status(204).end();
});

router.post("/incidents/:id/analyze", aiLimiter, async (req, res) => {
  res.json(await analyzeIncident(req.user.id, parseId(req.params.id)));
});

router.post("/logs/:id/explain", aiLimiter, async (req, res) => {
  res.json(await explainLog(req.user.id, parseId(req.params.id)));
});

router.get("/summary", async (req, res) => {
  res.json({ summary: await getLatestSummary(req.user.id, parseRange(req.query.range)) });
});

router.post("/summary", aiLimiter, async (req, res) => {
  res.json({ summary: await summarizeOperations(req.user.id, parseRange(req.body.range)) });
});

module.exports = router;
