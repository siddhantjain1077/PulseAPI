import { Link } from "react-router-dom";
import Icon from "./Icon";
import StatusBadge from "./StatusBadge";

function EndpointCard({ endpoint, onDelete, onCheckNow, checking = false }) {
  return (
    <article className="panel endpoint-card-premium">
      <div className="endpoint-card-title">
        <div>
          <h3>{endpoint.name}</h3>
          <p>{endpoint.method} · {endpoint.url}</p>
        </div>
        <StatusBadge status={endpoint.status} />
      </div>
      <div className="form-meta"><span>{endpoint.category || "General"}</span><span>{endpoint.last_checked_at ? new Date(endpoint.last_checked_at).toLocaleString() : "Not checked"}</span></div>
      <div className="endpoint-card-metrics">
        <div><strong>{endpoint.uptime_percentage == null ? "—" : `${endpoint.uptime_percentage}%`}</strong><span>Uptime</span></div>
        <div><strong>{endpoint.response_time == null ? "—" : `${endpoint.response_time} ms`}</strong><span>Response</span></div>
        <div><strong>{endpoint.method || "—"}</strong><span>Method</span></div>
      </div>
      <div className="endpoint-card-actions">
        <Link className="button button-secondary button-small" to={`/endpoint/${endpoint.id}`}>Details <Icon name="arrow" size={13} /></Link>
        <button className="button button-secondary button-small" onClick={() => onCheckNow(endpoint.id)} disabled={checking}><Icon name="activity" size={13} />{checking ? "Checking" : "Check"}</button>
        <button className="icon-button danger-action" onClick={() => onDelete(endpoint.id)} aria-label={`Delete ${endpoint.name}`} title="Delete API"><Icon name="trash" size={14} /></button>
      </div>
    </article>
  );
}

export default EndpointCard;
