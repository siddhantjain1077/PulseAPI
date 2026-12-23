const jwt = require("jsonwebtoken");
const { ACCESS_KEY_PREFIX, findUserByAccessKey } = require("../services/accessKeys");

/**
 * Accepts a session token, or a PulseAPI access key. Access keys are read-only.
 */
const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Not authorized, token missing",
    });
  }

  const token = authHeader.split(" ")[1];

  if (token?.startsWith(ACCESS_KEY_PREFIX)) {
    try {
      const user = await findUserByAccessKey(token);
      if (!user) return res.status(401).json({ message: "Access key is invalid, expired or revoked" });
      if (!["GET", "HEAD"].includes(req.method)) {
        return res.status(403).json({ message: "Access keys are read-only" });
      }
      req.user = { ...user, viaAccessKey: true };
      return next();
    } catch (error) {
      return next(error);
    }
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    return res.status(401).json({
      message: "Invalid or expired token",
    });
  }
  return next();
};

/** For account, key and AI routes, which a leaked read-only key must not reach. */
const requireSession = (req, res, next) =>
  req.user?.viaAccessKey
    ? res.status(403).json({ message: "Sign in to use this feature; access keys cannot" })
    : next();

module.exports = protect;
module.exports.requireSession = requireSession;
