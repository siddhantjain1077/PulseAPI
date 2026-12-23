const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const db = require("./db");

const MIGRATIONS_DIR = path.resolve(__dirname, "../migrations");
// Arbitrary constant: stops two instances migrating at once during a rolling deploy.
const LOCK_ID = 727310;

const checksum = (sql) =>
  crypto.createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex");

const loadMigrations = () =>
  fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => /^\d+_.+\.sql$/.test(file))
    .sort()
    .map((file) => ({ file, sql: fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8") }));

/**
 * Applies pending migrations in order, each in its own transaction.
 * A failed migration is rolled back and stops startup; nothing is ever dropped.
 */
const initDatabase = async () => {
  const client = await db.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_ID]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name VARCHAR(200) PRIMARY KEY,
      checksum CHAR(64) NOT NULL,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    const applied = new Map(
      (await client.query("SELECT name, checksum FROM schema_migrations")).rows
        .map((row) => [row.name, row.checksum])
    );

    for (const { file, sql } of loadMigrations()) {
      if (applied.has(file)) {
        if (applied.get(file) !== checksum(sql)) {
          console.warn(`Migration ${file} was edited after it was applied. Add a new migration instead.`);
        }
        continue;
      }
      await client.query("BEGIN");
      try {
        for (const statement of splitStatements(sql)) await client.query(statement);
        await client.query("INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)", [file, checksum(sql)]);
        await client.query("COMMIT");
        console.log(`Applied migration ${file}`);
      } catch (error) {
        await client.query("ROLLBACK");
        console.error(`Migration ${file} failed and was rolled back:`, error.message);
        throw error;
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK_ID]).catch(() => {});
    client.release();
  }
};

// Migrations are plain DDL: no function bodies, and no semicolons inside string literals.
const splitStatements = (sql) =>
  sql.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean);

module.exports = initDatabase;
