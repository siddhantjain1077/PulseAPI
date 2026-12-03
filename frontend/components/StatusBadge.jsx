function StatusBadge({ status }) {
  const normalized = status || "UNKNOWN";
  const className =
    normalized === "UP" || normalized === "RESOLVED"
      ? "status-badge status-up"
      : normalized === "AUTH_FAILED"
        ? "status-badge status-auth-failed"
      : normalized === "DOWN" || normalized === "ONGOING"
        ? "status-badge status-down"
        : "status-badge status-unknown";

  return (
    <span className={className}>
      <span className="status-dot" />
      {normalized}
    </span>
  );
}

export default StatusBadge;
