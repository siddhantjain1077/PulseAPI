import { Link } from "react-router-dom";
import { Activity } from "lucide-react";
import { formatMs, formatPercent, incidentDuration, labelFor } from "../services/format";
import { StatusBadge, SeverityTag, Time } from "./ui";

export function IncidentRows({ incidents, showEndpoint = true }) {
  return (
    <ul className="rows">
      {incidents.map((incident) => (
        <li key={incident.id}>
          <Link className="row" to={`/incidents/${incident.id}`}>
            <span className="row-status"><StatusBadge status={incident.status} /></span>
            <span className="row-main">
              <strong className="truncate">{showEndpoint ? incident.endpoint_name : incident.title}</strong>
              <span className="truncate">{incident.error_message || incident.title}</span>
            </span>
            <SeverityTag severity={incident.severity} />
            <span className="row-end"><Time value={incident.started_at} /><br /><span className="muted">{incidentDuration(incident)}</span></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const describe = (anomaly) => {
  const format = anomaly.type === "ERROR_RATE" ? formatPercent : formatMs;
  if (anomaly.type === "LATENCY_THRESHOLD") return `${format(anomaly.observed_value)}, over the ${format(anomaly.baseline_value)} limit`;
  return `${format(anomaly.observed_value)}${anomaly.baseline_value == null ? "" : `, normally ${format(anomaly.baseline_value)}`}`;
};

export function AnomalyRows({ anomalies, showEndpoint = true }) {
  return (
    <ul className="rows">
      {anomalies.map((anomaly) => (
        <li key={anomaly.id}>
          <Link className="row" to={`/endpoint/${anomaly.endpoint_id}`}>
            <span className={`badge tone-${anomaly.status === "OPEN" ? "warning" : "neutral"}`}><Activity size={16} aria-hidden /></span>
            <span className="row-main">
              <strong className="truncate">{showEndpoint ? `${anomaly.endpoint_name}: ` : ""}{labelFor(anomaly.type)}</strong>
              <span className="truncate">{describe(anomaly)}</span>
            </span>
            <span className="row-end">{anomaly.status === "OPEN" ? "Active" : "Cleared"}<br /><span className="muted"><Time value={anomaly.last_seen_at} /></span></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ErrorTable({ errors }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Failure</th><th>HTTP status</th><th className="right">Checks</th><th className="right">Endpoints</th><th className="right">Last seen</th></tr></thead>
        <tbody>
          {errors.map((error) => (
            <tr key={`${error.failure_type}-${error.status_code}`}>
              <td>{labelFor(error.failure_type)}</td>
              <td className="mono">{error.status_code || "No response"}</td>
              <td className="right">{error.count}</td>
              <td className="right">{error.endpoints}</td>
              <td className="right nowrap"><Time value={error.last_seen} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
