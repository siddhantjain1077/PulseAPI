
const db = require("./db");

const initDatabase = async () => {
  const queries = [
    `CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      email VARCHAR(150) UNIQUE NOT NULL,
      password VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,

    `CREATE TABLE IF NOT EXISTS endpoints (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      name VARCHAR(100) NOT NULL,
      url VARCHAR(500) NOT NULL,
      method VARCHAR(10) DEFAULT 'GET',
      category VARCHAR(100) DEFAULT 'General',
      status VARCHAR(20) DEFAULT 'UNKNOWN',
      response_time INTEGER DEFAULT 0,
      uptime_percentage NUMERIC(5,2) DEFAULT 100.00,
      last_checked_at TIMESTAMP NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,

    `CREATE TABLE IF NOT EXISTS api_logs (
      id SERIAL PRIMARY KEY,
      endpoint_id INTEGER NOT NULL,
      status VARCHAR(20) NOT NULL,
      response_time INTEGER,
      status_code INTEGER,
      error_message TEXT,
      checked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (endpoint_id) REFERENCES endpoints(id) ON DELETE CASCADE
    )`,

    `CREATE TABLE IF NOT EXISTS endpoint_auth (
      endpoint_id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL,
      auth_type VARCHAR(30) NOT NULL,
      encrypted_config TEXT NOT NULL,
      last_test_status VARCHAR(30) DEFAULT 'NOT_TESTED',
      last_tested_at TIMESTAMP NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (endpoint_id) REFERENCES endpoints(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,

    `CREATE TABLE IF NOT EXISTS incidents (
      id SERIAL PRIMARY KEY,
      endpoint_id INTEGER NOT NULL,
      title VARCHAR(255) NOT NULL,
      status VARCHAR(50) DEFAULT 'ONGOING',
      started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      resolved_at TIMESTAMP NULL,
      duration_minutes INTEGER DEFAULT NULL,
      error_message TEXT,
      FOREIGN KEY (endpoint_id) REFERENCES endpoints(id) ON DELETE CASCADE
    )`,

    `ALTER TABLE api_logs
      ADD COLUMN IF NOT EXISTS failure_type VARCHAR(30) NULL`,

    `ALTER TABLE incidents
      ADD COLUMN IF NOT EXISTS failure_type VARCHAR(30) NULL`,

    `CREATE INDEX IF NOT EXISTS idx_endpoint_auth_user_id
      ON endpoint_auth(user_id)`,

    `CREATE INDEX IF NOT EXISTS idx_endpoints_user_id
      ON endpoints(user_id)`,

    `CREATE INDEX IF NOT EXISTS idx_api_logs_endpoint_id
      ON api_logs(endpoint_id)`,

    `CREATE INDEX IF NOT EXISTS idx_incidents_endpoint_id
      ON incidents(endpoint_id)`
  ];

  try {
    for (const query of queries) {
      await db.query(query);
    }

    console.log("PostgreSQL database tables initialized successfully.");
  } catch (error) {
    console.error("Database initialization failed:", error.message);
    throw error;
  }
};

module.exports = initDatabase;
