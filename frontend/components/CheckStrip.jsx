import { formatDate, formatMs } from "../services/format";

const LABELS = { UP: "Up", DOWN: "Down", AUTH_FAILED: "Auth failed" };

/** One bar per recorded check, oldest first. Colour is the result, height the response time. */
function CheckStrip({ checks, large = false }) {
  if (!checks?.length) return <span className="muted">No checks yet</span>;
  const slowest = Math.max(...checks.filter((check) => check.status === "UP").map((check) => check.ms || 0), 1);
  const failures = checks.filter((check) => check.status !== "UP").length;
  return (
    <div className={`strip${large ? " strip-large" : ""}`} role="img" aria-label={`Last ${checks.length} checks: ${failures} failed`}>
      {checks.map((check, index) => (
        <span
          key={`${check.at}-${index}`}
          className={check.status}
          // A failed check has no meaningful response time, so it is drawn at full height.
          style={{ height: check.status === "UP" ? `${Math.max(18, ((check.ms || 0) / slowest) * 100)}%` : "100%" }}
          title={`${LABELS[check.status] || check.status}, ${formatMs(check.ms)}, ${formatDate(check.at)}`}
        />
      ))}
    </div>
  );
}

export default CheckStrip;
