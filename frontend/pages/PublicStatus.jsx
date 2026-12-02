import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import Icon from "../components/Icon";
import StatusBadge from "../components/StatusBadge";
import API from "../services/api";

function PublicStatus() {
  const { userId } = useParams();
  const [statusData, setStatusData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const fetchStatus = async () => {
      try {
        const response = await API.get(`/endpoints/public-status/${userId}`);
        if (active) setStatusData(response.data);
      } catch (requestError) {
        console.error("Failed to fetch public status:", requestError);
        if (active) setError(requestError.response?.data?.message || "The status page could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchStatus();
    return () => { active = false; };
  }, [userId]);

  const formatDate = (dateValue) => dateValue ? new Date(dateValue).toLocaleString() : "Not checked yet";

  return (
    <div className="public-page">
      <main className="public-status-card">
        <div className="public-brand"><span className="brand-mark"><Icon name="activity" size={17} /></span>pulse<span className="brand-accent">api</span><span className="brand-version">STATUS</span></div>
        {loading ? <div className="loading-line">Loading service status…</div> : error || !statusData ? (
          <div className="public-error" role="alert"><span className="empty-icon"><Icon name="incident" size={20} /></span><h2>Status page unavailable</h2><p>{error || "No status information is available for this account."}</p></div>
        ) : (
          <>
            <header className="public-header"><div><h1>Service status</h1><p>Current availability for monitored services.</p></div></header>
            <div className={`public-overall${statusData.down > 0 ? " down" : ""}`}><span className="status-dot" />{statusData.overallStatus}</div>
            <section className="public-stats" aria-label="Status summary">
              <div className="public-stat"><strong>{statusData.total}</strong><span>Monitored APIs</span></div>
              <div className="public-stat"><strong>{statusData.up}</strong><span>Operational</span></div>
              <div className="public-stat"><strong>{statusData.down}</strong><span>Down</span></div>
            </section>
            <h2>Services</h2>
            <div className="public-endpoint-list">
              {statusData.endpoints.map((endpoint) => <article className="public-endpoint" key={endpoint.id}>
                <div><h3>{endpoint.name}</h3><p>{endpoint.category || "General"}</p><small>Last checked: {formatDate(endpoint.last_checked_at)}</small></div>
                <StatusBadge status={endpoint.status} />
              </article>)}
              {!statusData.endpoints.length && <div className="page-empty"><span className="empty-icon"><Icon name="api" size={19} /></span><strong>No services are listed</strong><span>This account does not currently have monitored APIs.</span></div>}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

export default PublicStatus;
