const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

const byUser = (req) => (req.user ? `user:${req.user.id}` : ipKeyGenerator(req.ip));

const limiter = (windowMs, limit, message, keyGenerator) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message },
    ...(keyGenerator ? { keyGenerator } : {}),
  });

const MINUTE = 60 * 1000;

module.exports = {
  authLimiter: limiter(15 * MINUTE, 20, "Too many attempts. Try again in a few minutes."),
  apiLimiter: limiter(MINUTE, 300, "Too many requests. Slow down and try again."),
  // Each call makes PulseAPI send a request to a third party.
  probeLimiter: limiter(MINUTE, 30, "Too many checks. Wait a minute and try again.", byUser),
  aiLimiter: limiter(MINUTE, 20, "Too many AI requests. Wait a minute and try again.", byUser),
};
