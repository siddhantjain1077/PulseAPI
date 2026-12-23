const crypto = require("crypto");
const db = require("../config/db");
const { HttpError } = require("../utils/http");

const ACCESS_KEY_PREFIX = "pulse_";
const MAX_ACTIVE_KEYS = 20;
const PUBLIC_COLUMNS = "id, name, key_prefix, created_at, expires_at, last_used_at, revoked_at";

const hashKey = (key) => crypto.createHash("sha256").update(key).digest("hex");

const generateKey = () => {
  const key = `${ACCESS_KEY_PREFIX}${crypto.randomBytes(24).toString("hex")}`;
  return { key, hash: hashKey(key), prefix: key.slice(0, 12) };
};

const findUserByAccessKey = async (key) => {
  const { rows } = await db.query(
    `SELECT access_keys.id AS key_id, access_keys.last_used_at, users.id, users.email
     FROM access_keys JOIN users ON users.id = access_keys.user_id
     WHERE key_hash = $1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > NOW())`,
    [hashKey(key)]
  );
  if (!rows.length) return null;
  const { key_id: keyId, id, email } = rows[0];
  // Once a minute is precise enough and avoids a write on every request.
  await db.query(
    `UPDATE access_keys SET last_used_at = NOW()
     WHERE id = $1 AND (last_used_at IS NULL OR last_used_at < NOW() - INTERVAL '1 minute')`,
    [keyId]
  );
  return { id, email };
};

const listKeys = async (userId) =>
  (await db.query(`SELECT ${PUBLIC_COLUMNS} FROM access_keys WHERE user_id = $1 ORDER BY created_at DESC, id DESC`, [userId])).rows;

const createKey = async (userId, input = {}) => {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 100) throw new HttpError(400, "Give the key a name of 1 to 100 characters.");
  const days = input.expiresInDays ?? null;
  if (days !== null && (!Number.isInteger(days) || days < 1 || days > 365)) {
    throw new HttpError(400, "Expiry must be between 1 and 365 days, or left empty.");
  }
  const active = await db.query("SELECT COUNT(*) AS count FROM access_keys WHERE user_id = $1 AND revoked_at IS NULL", [userId]);
  if (Number(active.rows[0].count) >= MAX_ACTIVE_KEYS) {
    throw new HttpError(409, `You can have ${MAX_ACTIVE_KEYS} active keys. Revoke one first.`);
  }
  const { key, hash, prefix } = generateKey();
  const { rows } = await db.query(
    `INSERT INTO access_keys (user_id, name, key_prefix, key_hash, expires_at)
     VALUES ($1, $2, $3, $4, NOW() + make_interval(days => $5::int))
     RETURNING ${PUBLIC_COLUMNS}`,
    [userId, name, prefix, hash, days]
  );
  return { ...rows[0], key };
};

/** Issues a replacement secret for the same entry; the old secret stops working at once. */
const rotateKey = async (userId, id) => {
  const { key, hash, prefix } = generateKey();
  const { rows } = await db.query(
    `UPDATE access_keys SET key_hash = $1, key_prefix = $2, created_at = NOW(), last_used_at = NULL
     WHERE id = $3 AND user_id = $4 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > NOW())
     RETURNING ${PUBLIC_COLUMNS}`,
    [hash, prefix, id, userId]
  );
  if (!rows.length) throw new HttpError(404, "Active key not found");
  return { ...rows[0], key };
};

const revokeKey = async (userId, id) => {
  const { rowCount, rows } = await db.query(
    "UPDATE access_keys SET revoked_at = NOW() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL RETURNING id",
    [id, userId]
  );
  if (!(rowCount ?? rows.length)) throw new HttpError(404, "Active key not found");
};

module.exports = { ACCESS_KEY_PREFIX, findUserByAccessKey, listKeys, createKey, rotateKey, revokeKey };
