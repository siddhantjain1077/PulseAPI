/**
 * PostgreSQL compiled to WebAssembly, behind the small part of the pg Pool interface this
 * project uses. For tests and `npm run dev:local`; it never reads DATABASE_URL, so nothing
 * here can reach a real database.
 */
const { PGlite, types } = require("@electric-sql/pglite");

const createEmbeddedDb = (dataDir) => {
  // Started on first use: each engine reserves a large block of memory.
  let engine;
  const start = () => new PGlite(dataDir, {
    parsers: {
      [types.TIMESTAMP]: (value) => new Date(`${value.replace(" ", "T")}Z`),
      [types.NUMERIC]: (value) => value,
      [types.INT8]: (value) => value,
    },
  });
  // One connection: a checked-out client holds the queue until release, like a transaction would.
  let queue = Promise.resolve();
  const exclusive = () => {
    let release;
    const previous = queue;
    queue = new Promise((resolve) => { release = resolve; });
    return previous.then(() => release);
  };
  const execute = async (sql, values) => {
    engine ??= start();
    const result = await engine.query(sql, values);
    return { rows: result.rows, rowCount: result.affectedRows || result.rows.length };
  };

  return {
    async query(sql, values) {
      const release = await exclusive();
      try {
        return await execute(sql, values);
      } finally {
        release();
      }
    },
    async connect() {
      const release = await exclusive();
      return { query: execute, release };
    },
    end: async () => engine?.close(),
  };
};

/** Makes require("../config/db") return the embedded database. Call before loading app code. */
const installEmbeddedDb = (dataDir) => {
  const db = createEmbeddedDb(dataDir);
  const filename = require.resolve("../config/db");
  require.cache[filename] = { id: filename, filename, loaded: true, exports: db, children: [], paths: [] };
  return db;
};

module.exports = { createEmbeddedDb, installEmbeddedDb };
