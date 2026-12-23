const express = require("express");
const router = express.Router();

const protect = require("../middleware/authMiddleware");
const { probeLimiter } = require("../middleware/rateLimits");

const {
  addEndpoint,
  getEndpoints,
  deleteEndpoint,
  bulkImportEndpoints,
  getPublicStatus,
  getIncidents,
  checkEndpointNow,
  getEndpointById,
  getEndpointLogs,
  updateEndpoint,
  testEndpointAuth,
} = require("../controllers/endpointController");

router.get("/public-status/:userId", getPublicStatus);

router.post("/test-auth", protect, probeLimiter, testEndpointAuth);

router.get("/incidents", protect, getIncidents);

router.post("/bulk-import", protect, bulkImportEndpoints);

router.post("/:id/check-now", protect, probeLimiter, checkEndpointNow);

router.get("/:id/logs", protect, getEndpointLogs);

router.get("/:id", protect, getEndpointById);

router.post("/", protect, addEndpoint);

router.get("/", protect, getEndpoints);

router.put("/:id", protect, updateEndpoint);

router.delete("/:id", protect, deleteEndpoint);

module.exports = router;
