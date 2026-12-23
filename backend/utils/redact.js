const REDACTED = "[REDACTED]";
const SENSITIVE_NAME = /(key|token|secret|auth|password|passwd|credential|signature|session|cookie|\bsig\b)/i;

const redactUrl = (value) => {
  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    for (const key of [...url.searchParams.keys()]) {
      if (SENSITIVE_NAME.test(key)) url.searchParams.set(key, REDACTED);
    }
    return url.toString();
  } catch {
    return "[URL REDACTED]";
  }
};

/**
 * The browser only ever sees the redacted URL, so an edit form sends it back.
 * Put the stored values back wherever the placeholder was left untouched.
 */
const restoreRedactedUrl = (incoming, stored) => {
  try {
    const next = new URL(incoming);
    const current = new URL(stored);
    for (const [key, value] of [...next.searchParams]) {
      if (value === REDACTED && current.searchParams.has(key)) {
        // A stored secret must not follow the URL to a different host.
        if (next.origin !== current.origin) return incoming;
        next.searchParams.set(key, current.searchParams.get(key));
      }
    }
    return next.toString();
  } catch {
    return incoming;
  }
};

const hasRedactedValue = (value) => {
  try {
    return [...new URL(value).searchParams.values()].includes(REDACTED);
  } catch {
    return false;
  }
};

const TEXT_RULES = [
  [/\b(https?:\/\/)[^\s/@:]+:[^\s/@]+@/gi, `$1${REDACTED}@`],
  [/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, `$1 ${REDACTED}`],
  [/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}(\.[A-Za-z0-9_-]*)?/g, REDACTED],
  [/\b(?:(?:sk|pk|rk|ghp|gho|ghs|github_pat|xox[abprs]|pulse)[-_][A-Za-z0-9_-]{16,}|(?:AKIA|AIza)[A-Za-z0-9_-]{12,})/g, REDACTED],
  [/((?:api[-_ ]?key|access[-_ ]?token|token|secret|password|passwd|authorization|credential|signature)["']?\s*[:=]\s*["']?)(?!(?:bearer|basic)\s)[^\s"'&,;}]+/gi, `$1${REDACTED}`],
];

/** Removes credentials from free text before it is stored or sent to an AI provider. */
const redactText = (value) => {
  if (value == null) return value;
  return TEXT_RULES.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), String(value));
};

module.exports = { REDACTED, SENSITIVE_NAME, redactUrl, restoreRedactedUrl, hasRedactedValue, redactText };
