/** Spreadsheets run cells that start with these characters as formulas. */
const cell = (value) => {
  if (value == null) return "";
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

const toCsv = (columns, rows) =>
  [columns.map(([title]) => cell(title)), ...rows.map((row) => columns.map(([, read]) => cell(read(row))))]
    .map((line) => line.join(","))
    .join("\r\n");

const EXPORTS = {
  endpoints: {
    rows: (report) => report.endpoints,
    columns: [
      ["Endpoint", (row) => row.name], ["Method", (row) => row.method], ["URL", (row) => row.url],
      ["Category", (row) => row.category], ["Status", (row) => row.status], ["Checks", (row) => row.checks],
      ["Uptime %", (row) => row.uptime], ["Error rate %", (row) => row.errorRate],
      ["Average response ms", (row) => row.avgResponseMs], ["P95 response ms", (row) => row.p95ResponseMs],
      ["Incidents", (row) => row.incidents],
    ],
  },
  incidents: {
    rows: (report) => report.incidents,
    columns: [
      ["ID", (row) => row.id], ["Endpoint", (row) => row.endpoint_name], ["Title", (row) => row.title],
      ["Status", (row) => row.status], ["Severity", (row) => row.severity], ["Failure type", (row) => row.failure_type],
      ["HTTP status", (row) => row.status_code], ["Started (UTC)", (row) => row.started_at],
      ["Resolved (UTC)", (row) => row.resolved_at], ["Duration minutes", (row) => row.duration_minutes],
      ["Error", (row) => row.error_message], ["Root cause", (row) => row.root_cause],
      ["Resolution notes", (row) => row.resolution_notes],
    ],
  },
  latency: {
    rows: (report) => report.series,
    columns: [
      ["Period start (UTC)", (row) => row.time], ["Checks", (row) => row.checks], ["Failures", (row) => row.failures],
      ["Error rate %", (row) => row.errorRate], ["Average response ms", (row) => row.avgResponseMs],
      ["P95 response ms", (row) => row.p95ResponseMs],
    ],
  },
};

const exportReport = (report, type) => toCsv(EXPORTS[type].columns, EXPORTS[type].rows(report));

module.exports = { exportReport, EXPORT_TYPES: Object.keys(EXPORTS), toCsv };
