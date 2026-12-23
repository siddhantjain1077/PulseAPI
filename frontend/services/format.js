export const formatDate = (value) =>
  value ? new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "-";

export const formatPrecise = (value) =>
  value ? new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "medium" }) : "-";

export const formatRelative = (value, now = Date.now()) => {
  if (!value) return "Never";
  const seconds = Math.round((now - new Date(value).getTime()) / 1000);
  if (seconds < 45) return "Just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
};

export const formatMs = (value) => (value == null ? "-" : `${Math.round(value).toLocaleString()} ms`);
export const formatPercent = (value) => (value == null ? "-" : `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`);

export const formatDuration = (minutes) => {
  if (minutes == null) return "-";
  if (minutes < 1) return "Under 1 min";
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h ${Math.round(minutes % 60)} min`;
  return `${Math.floor(hours / 24)} d ${hours % 24} h`;
};

/** How long an incident lasted, or has lasted so far. */
export const incidentDuration = (incident, now = Date.now()) =>
  formatDuration(incident.status === "ONGOING"
    ? Math.floor((now - new Date(incident.started_at).getTime()) / 60000)
    : incident.duration_minutes);

const LABELS = {
  HTTP: "HTTP error", AUTHENTICATION: "Authentication", TIMEOUT: "Timeout", NETWORK: "Network",
  CONFIGURATION: "Configuration", TARGET_REJECTED: "Address blocked",
  LATENCY_SPIKE: "Latency spike", LATENCY_SHIFT: "Sustained slowdown", LATENCY_THRESHOLD: "Over your limit", ERROR_RATE: "Rising error rate",
};
export const labelFor = (value) => LABELS[value] || String(value || "Unknown").replaceAll("_", " ").toLowerCase().replace(/^./, (letter) => letter.toUpperCase());

export const RANGE_LABELS = { "24h": "last 24 hours", "7d": "last 7 days", "30d": "last 30 days" };
