const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/authRoutes");
const endpointRoutes = require("./routes/endpointRoutes");
const insightRoutes = require("./routes/insightRoutes");
const accountRoutes = require("./routes/accountRoutes");
const aiRoutes = require("./routes/aiRoutes");
const { apiLimiter } = require("./middleware/rateLimits");
const { getLastRun } = require("./services/apiChecker");
const db = require("./config/db");

const app = express();

app.disable("x-powered-by");
// Render puts one proxy in front of the service. Trusting exactly one hop makes req.ip the
// real client for rate limiting without letting clients forge it.
app.set("trust proxy", 1);

/* =========================================================
   CORS CONFIGURATION
========================================================= */

const exactAllowedOrigins = new Set(
  [
    "http://localhost:5173",
    "http://localhost:4173",

    // Stable Vercel production domain
    "https://pulse-api-six.vercel.app",

    // Railway environment variable
    process.env.FRONTEND_URL,
  ]
    .filter(Boolean)
    .map((origin) => origin.replace(/\/$/, ""))
);

function isAllowedVercelPreview(origin) {
  try {
    const parsedUrl = new URL(origin);
    const hostname = parsedUrl.hostname;

    if (parsedUrl.protocol !== "https:") {
      return false;
    }

    // Example:
    // pulse-7qje02nu7-siddhants-projects-3a33f486.vercel.app
    const teamPreviewPattern =
      /^pulse-[a-z0-9-]+-siddhants-projects-3a33f486\.vercel\.app$/i;

    // Allows aliases such as:
    // pulse-api-six.vercel.app
    // pulse-api-abc123.vercel.app
    const projectAliasPattern =
      /^pulse-api-[a-z0-9-]+\.vercel\.app$/i;

    return (
      teamPreviewPattern.test(hostname) ||
      projectAliasPattern.test(hostname)
    );
  } catch {
    return false;
  }
}

const corsOptions = {
  origin(origin, callback) {
    // Requests from PowerShell, Postman, cron jobs and servers
    // may not contain an Origin header.
    if (!origin) {
      return callback(null, true);
    }

    const normalizedOrigin = origin.replace(/\/$/, "");

    const isAllowed =
      exactAllowedOrigins.has(normalizedOrigin) ||
      isAllowedVercelPreview(normalizedOrigin);

    if (isAllowed) {
      return callback(null, true);
    }

    console.error("CORS blocked:", normalizedOrigin);

    // Do not crash the server for a blocked origin.
    return callback(null, false);
  },

  methods: [
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
  ],

  allowedHeaders: [
    "Content-Type",
    "Authorization",
  ],

  credentials: true,
  optionsSuccessStatus: 204,
};

/* =========================================================
   MIDDLEWARE
========================================================= */

app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000",
  });
  next();
});

// CORS must be placed before every route.
app.use(cors(corsOptions));

app.use(
  express.json({
    limit: "2mb",
  })
);

app.use(
  express.urlencoded({
    extended: true,
    limit: "2mb",
  })
);

// Express 5 leaves req.body undefined when a request has none.
app.use((req, res, next) => {
  req.body ??= {};
  next();
});

/* =========================================================
   HEALTH ROUTES
========================================================= */

app.get("/", (req, res) => {
  res.status(200).json({
    message: "PulseAPI Backend is running",
  });
});

app.get("/api/health", (req, res) => {
  res.status(200).json({
    status: "UP",
    service: "PulseAPI Backend",
    timestamp: new Date().toISOString(),
  });
});

// Reports whether the service can do its job, unlike /api/health which only reports that it is up.
app.get("/api/health/ready", async (req, res) => {
  const lastCheckRun = getLastRun();
  try {
    await db.query("SELECT 1");
    res.json({ status: "READY", database: "UP", lastCheckRun });
  } catch {
    res.status(503).json({ status: "NOT_READY", database: "DOWN", lastCheckRun });
  }
});

/* =========================================================
   API ROUTES
========================================================= */

app.use("/api", apiLimiter);
app.use("/api/auth", authRoutes);
app.use("/api/endpoints", endpointRoutes);

app.use("/api/ai", aiRoutes);
app.use("/api/account", accountRoutes);
app.use("/api", insightRoutes);

/* =========================================================
   404 HANDLER
========================================================= */

app.use((req, res) => {
  res.status(404).json({
    message: "Route not found",
    method: req.method,
    path: req.originalUrl,
  });
});

/* =========================================================
   GLOBAL ERROR HANDLER
========================================================= */

// eslint-disable-next-line no-unused-vars -- Express identifies error handlers by their four arguments
app.use((error, req, res, next) => {
  if (error.expose && error.status) {
    return res.status(error.status).json({
      message: error.type === "entity.parse.failed" ? "The request body is not valid JSON" : error.message,
      code: typeof error.code === "string" ? error.code : undefined,
    });
  }

  console.error("Unhandled server error:", {
    message: error.message,
    stack: error.stack,
  });

  return res.status(error.status || 500).json({
    message: "Internal server error",
    error:
      process.env.NODE_ENV === "development"
        ? error.message
        : undefined,
  });
});

module.exports = app;
