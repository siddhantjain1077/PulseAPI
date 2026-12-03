import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import Navbar from "../components/Navbar";
import Icon from "../components/Icon";
import StatusBadge from "../components/StatusBadge";
import API from "../services/api";

function EndpointDetails() {
  const { id } = useParams();
  const [endpoint, setEndpoint] = useState(null);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  const fetchEndpointDetails = useCallback(async () => {
    try {
      const [endpointResponse, logsResponse] = await Promise.all([
        API.get(`/endpoints/${id}`),
        API.get(`/endpoints/${id}/logs`),
      ]);
      setEndpoint(endpointResponse.data);
      setLogs(logsResponse.data);
      setError("");
    } catch (requestError) {
      console.error("Failed to fetch endpoint details:", requestError);
      setError(requestError.response?.data?.message || "Endpoint details could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let active = true;
    const loadEndpoint = async () => {
      try {
        const [endpointResponse, logsResponse] = await Promise.all([
          API.get(`/endpoints/${id}`),
          API.get(`/endpoints/${id}/logs`),
        ]);
        if (active) {
          setEndpoint(endpointResponse.data);
          setLogs(logsResponse.data);
          setError("");
        }
      } catch (requestError) {
        console.error("Failed to fetch endpoint details:", requestError);
        if (active) setError(requestError.response?.data?.message || "Endpoint details could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    };
    loadEndpoint();
    return () => { active = false; };
  }, [id]);

  const checkNow = async () => {
    setChecking(true);
    setError("");
    try {
      const response = await API.post(`/endpoints/${id}/check-now`);
      setEndpoint(response.data.endpoint);
      const logResponse = await API.get(`/endpoints/${id}/logs`);
      setLogs(logResponse.data);
    } catch (requestError) {
      console.error("Failed to check endpoint:", requestError);
      setError(requestError.response?.data?.message || "The endpoint check failed.");
    } finally {
      setChecking(false);
    }
  };

  const chartData = useMemo(() => [...logs].reverse().map((log) => ({
    time: log.checked_at ? new Date(log.checked_at).toLocaleString() : "—",
    responseTime: log.response_time == null ? null : Number(log.response_time),
  })), [logs]);
  const formatDate = (dateValue) => dateValue ? new Date(dateValue).toLocaleString() : "—";

  if (loading) {
    return <Navbar title="API details"><main className="page-content"><div className="loading-line">Loading endpoint details…</div></main></Navbar>;
  }

  if (!endpoint) {
    return (
      <Navbar title="API details">
        <main className="page-content">
          <div className="page-heading"><div><h1>Endpoint unavailable</h1><p>{error || "This endpoint could not be found."}</p></div><Link to="/dashboard#endpoints" className="button button-secondary">Back to APIs</Link></div>
          {error && <div className="inline-alert" role="alert">{error}<button onClick={fetchEndpointDetails}>Try again</button></div>}
        </main>
      </Navbar>
    );
  }

  return (
    <Navbar title={endpoint.name} eyebrow="Monitored APIs">
      <main className="page-content">
        <div className="page-heading">
          <div>
            <div className="breadcrumb"><Link to="/dashboard">Workspace</Link><Icon name="chevron" size={13} /><Link to="/dashboard#endpoints">Monitored APIs</Link><Icon name="chevron" size={13} /><strong>Details</strong></div>
            <h1>{endpoint.name}</h1>
            <p className="endpoint-url-line">{endpoint.method} · {endpoint.url}</p>
          </div>
          <div className="heading-actions">
            <Link className="button button-secondary" to={`/endpoint/${id}/edit`}>Edit API</Link>
            <button className="button button-primary" onClick={checkNow} disabled={checking}><Icon name="activity" size={15} />{checking ? "Checking…" : "Check now"}</button>
          </div>
        </div>
        {error && <div className="inline-alert" role="alert"><Icon name="incident" size={16} />{error}<button onClick={fetchEndpointDetails}>Try again</button></div>}

        <section className="details-meta-grid">
          <article className="details-meta-card"><span>Current status</span><strong><StatusBadge status={endpoint.status} /></strong></article>
          <article className="details-meta-card"><span>Latest response</span><strong>{endpoint.response_time == null ? "—" : `${endpoint.response_time} ms`}</strong></article>
          <article className="details-meta-card"><span>Recorded uptime</span><strong>{endpoint.uptime_percentage == null ? "—" : `${endpoint.uptime_percentage}%`}</strong></article>
          <article className="details-meta-card"><span>Category</span><strong>{endpoint.category || "General"}</strong></article>
          <article className="details-meta-card"><span>Authentication</span><strong>{(endpoint.auth_type || "NONE").replaceAll("_", " ")}</strong></article>
          <article className="details-meta-card"><span>Latest authentication test</span><strong>{endpoint.auth_type === "NONE" ? "Not configured" : (endpoint.auth_test_status || "NOT_TESTED").replaceAll("_", " ")}</strong></article>
        </section>
        {endpoint.auth_test_status === "SUCCESS" && <p className="form-hint auth-scope-note">A successful 2xx request does not guarantee every permission or scope is valid.</p>}

        <section className="panel details-panel">
          <div className="panel-heading"><div><h2>Response time history</h2><p>Recorded monitoring checks for this endpoint</p></div><span className="panel-live"><Icon name="clock" size={13} /> {logs.length} checks</span></div>
          {chartData.length ? (
            <div className="details-chart">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180} initialDimension={{ width: 700, height: 275 }}>
                <LineChart data={chartData} margin={{ top: 12, right: 12, bottom: 4, left: -12 }}>
                  <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="4 5" vertical={false} />
                  <XAxis dataKey="time" tickFormatter={(value) => value === "—" ? value : new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} axisLine={false} tickLine={false} tick={{ fill: "var(--text-muted)", fontSize: 9 }} minTickGap={35} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--text-muted)", fontSize: 9 }} />
                  <Tooltip labelFormatter={(value) => value} formatter={(value) => [`${value} ms`, "Response time"]} contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--border)", borderRadius: 9, color: "var(--text-primary)" }} />
                  <Line type="monotone" dataKey="responseTime" stroke="#8298ff" strokeWidth={2} dot={false} activeDot={{ r: 4, fill: "#8298ff" }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <div className="chart-empty">Response time history will appear after the first monitoring check.</div>}
        </section>

        <section className="panel logs-table">
          <div className="panel-heading"><div><h2>Monitoring log</h2><p>Up to 100 most recent checks</p></div></div>
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Checked at</th><th>Status</th><th>HTTP code</th><th>Response time</th><th>Failure type / detail</th></tr></thead>
              <tbody>
                {logs.map((log) => <tr key={log.id}><td>{formatDate(log.checked_at)}</td><td><StatusBadge status={log.status} /></td><td>{log.status_code ?? "—"}</td><td>{log.response_time == null ? "—" : `${log.response_time} ms`}</td><td className={log.error_message ? "error-text" : "muted-cell"}>{log.failure_type ? `${log.failure_type.replaceAll("_", " ")} · ` : ""}{log.error_message || "—"}</td></tr>)}
                {!logs.length && <tr><td colSpan="5"><div className="table-empty"><span className="empty-icon"><Icon name="activity" size={19} /></span><strong>No checks recorded yet</strong><span>Run a check to begin collecting monitoring history.</span></div></td></tr>}
              </tbody>
            </table>
          </div>
          <div className="form-meta"><span>Created {formatDate(endpoint.created_at)}</span><span>Last checked {formatDate(endpoint.last_checked_at)}</span></div>
        </section>
      </main>
    </Navbar>
  );
}

export default EndpointDetails;
