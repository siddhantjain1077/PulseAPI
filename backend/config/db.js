const { Pool, types } = require("pg");
const path = require("path");
const fs = require("fs");

// Load local Neon environment variables.
// Render will provide DATABASE_URL through its environment settings.
const localEnvPath = path.resolve(__dirname, "../.env.local");

if (fs.existsSync(localEnvPath)) {
  require("dotenv").config({ path: localEnvPath });
} else {
  require("dotenv").config();
}

// Columns are TIMESTAMP without a zone and hold UTC. Parse them as UTC wherever the server runs.
types.setTypeParser(types.builtins.TIMESTAMP, (value) => new Date(`${value.replace(" ", "T")}Z`));

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is missing. Configure it in .env.local or your hosting environment."
  );
}

const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 30000,
  idleTimeoutMillis: 30000,
  keepAlive: true,
});

db.on("connect", () => {
  console.log("PostgreSQL connection established.");
});

db.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error.message);
});

// Verify database connectivity at startup.
(async () => {
  try {
    const result = await db.query("SELECT NOW() AS current_time");
    console.log("Neon PostgreSQL connected successfully:", result.rows[0].current_time);
  } catch (error) {
    console.error("Neon PostgreSQL connection failed:", error.message);
  }
})();

module.exports = db;
