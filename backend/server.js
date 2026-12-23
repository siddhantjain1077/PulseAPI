const path = require("path");
const fs = require("fs");
const dotenv = require("dotenv");

// Load .env.local for local development.
// Render will use environment variables configured in its dashboard.
const localEnvPath = path.resolve(__dirname, ".env.local");
const defaultEnvPath = path.resolve(__dirname, ".env");

if (fs.existsSync(localEnvPath)) {
  dotenv.config({ path: localEnvPath });
} else {
  dotenv.config({ path: defaultEnvPath });
}

const app = require("./app");
const initDatabase = require("./config/initDb");
const { startApiChecker, onIncident } = require("./services/apiChecker");
const { autoAnalyze } = require("./services/ai/incidentAnalyzer");

for (const name of ["JWT_SECRET", "CREDENTIAL_ENCRYPTION_KEY"]) {
  if (!process.env[name]) console.error(`${name} is not set. Features that depend on it will fail.`);
}

const PORT = process.env.PORT || 5000;

app.listen(PORT, "0.0.0.0", async () => {
  console.log(`Server running on port ${PORT}`);

  try {
    await initDatabase();
    console.log("Database is up to date");
    onIncident(autoAnalyze);
    startApiChecker();
    console.log("API checker started");
  } catch (error) {
    console.error("Startup initialization failed:", {
      message: error.message,
      stack: error.stack,
    });
  }
});
