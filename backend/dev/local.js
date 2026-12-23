/**
 * Runs the real backend on an embedded PostgreSQL, with no database to install.
 *   npm run dev:local              empty workspace, kept in backend/.localdb
 *   npm run dev:local -- --demo    adds a demo account with generated history
 *
 * It ignores DATABASE_URL, so it cannot read or change a hosted database.
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.resolve(__dirname, "../.localdb");
const SECRETS_FILE = path.join(DATA_DIR, "secrets.json");
const DEMO = { name: "Demo Developer", email: "demo@pulseapi.test", password: "demo-password" };

delete process.env.DATABASE_URL;
fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(SECRETS_FILE)) {
  fs.writeFileSync(SECRETS_FILE, JSON.stringify({
    JWT_SECRET: crypto.randomBytes(32).toString("hex"),
    CREDENTIAL_ENCRYPTION_KEY: crypto.randomBytes(32).toString("base64"),
  }));
}
Object.assign(process.env, JSON.parse(fs.readFileSync(SECRETS_FILE, "utf8")));

const db = require("./embeddedDb").installEmbeddedDb(path.join(DATA_DIR, "pg"));

const main = async () => {
  if (process.argv.includes("--demo")) {
    await require("../config/initDb")();
    await require("./demoData")(db, DEMO);
    console.log(`Demo account: ${DEMO.email} / ${DEMO.password}`);
  }
  require("../server");
};

main().catch((error) => {
  console.error("Local server failed to start:", error);
  process.exit(1);
});
