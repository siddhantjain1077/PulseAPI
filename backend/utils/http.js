/** An error whose message is safe to show to the client. */
class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
    this.expose = true;
  }
}

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new HttpError(404, "Not found");
  return id;
};

const RANGES = {
  "24h": { hours: 24, bucketMinutes: 30 },
  "7d": { hours: 168, bucketMinutes: 180 },
  "30d": { hours: 720, bucketMinutes: 720 },
};

const parseRange = (value) => {
  const key = value || "24h";
  if (!Object.hasOwn(RANGES, key)) throw new HttpError(400, "Range must be 24h, 7d or 30d.");
  return { key, ...RANGES[key] };
};

module.exports = { HttpError, parseId, parseRange, RANGES };
