import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import Navbar from "../components/Navbar";
import Icon from "../components/Icon";
import StatusBadge from "../components/StatusBadge";
import API from "../services/api";

const PAGE_SIZE = 8;

function Dashboard() {
  const [endpoints, setEndpoints] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState("NEWEST");
  const [page, setPage] = useState(1);
  const [busyChecks, setBusyChecks] = useState([]);

  const fetchDashboard = useCallback(async () => {
    try {
      const [endpointResponse, incidentResponse] = await Promise.all([
        API.get("/endpoints"),
        API.get("/endpoints/incidents"),
      ]);
      setEndpoints(endpointResponse.data);
      setIncidents(incidentResponse.data);
      setError("");
    } catch (requestError) {
      console.error("Failed to fetch dashboard data:", requestError);
      setError(requestError.response?.data?.message || "Dashboard data could not be loaded. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const loadDashboard = async () => {
      try {
        const [endpointResponse, incidentResponse] = await Promise.all([
          API.get("/endpoints"),
          API.get("/endpoints/incidents"),
        ]);
        if (active) {
          setEndpoints(endpointResponse.data);
          setIncidents(incidentResponse.data);
          setError("");
        }
      } catch (requestError) {
        console.error("Failed to fetch dashboard data:", requestError);
        if (active) setError(requestError.response?.data?.message || "Dashboard data could not be loaded. Please try again.");
      } finally {
        if (active) setLoading(false);
      }
    };
    loadDashboard();
    return () => { active = false; };
  }, []);

  const deleteEndpoint = async (id) => {
    if (!window.confirm("Delete this monitored API? Its monitoring history may also be removed.")) return;
    try {
      await API.delete(`/endpoints/${id}`);
      setEndpoints((current) => current.filter((endpoint) => endpoint.id !== id));
      setIncidents((current) => current.filter((incident) => String(incident.endpoint_id) !== String(id)));
    } catch (requestError) {
      console.error("Failed to delete endpoint:", requestError);
      setError(requestError.response?.data?.message || "The API could not be deleted.");
    }
  };

  const checkNow = async (id) => {
    setBusyChecks((current) => [...current, id]);
    try {
      const response = await API.post(`/endpoints/${id}/check-now`);
      setEndpoints((current) =>
        current.map((endpoint) => endpoint.id === id ? response.data.endpoint : endpoint)
      );
      await fetchDashboard();
    } catch (requestError) {
      console.error("Failed to check endpoint:", requestError);
      setError(requestError.response?.data?.message || "The API check failed. Please try again.");
    } finally {
      setBusyChecks((current) => current.filter((item) => item !== id));
    }
  };

  const categories = useMemo(
    () => ["ALL", ...new Set(endpoints.map((endpoint) => endpoint.category || "General"))],
    [endpoints]
  );

  const filteredEndpoints = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    const data = endpoints.filter((endpoint) => {
      const matchesQuery = !query ||
        [endpoint.name, endpoint.url, endpoint.category].some((value) =>
          String(value || "").toLowerCase().includes(query)
        );
      return matchesQuery &&
        (statusFilter === "ALL" || endpoint.status === statusFilter) &&
        (categoryFilter === "ALL" || (endpoint.category || "General") === categoryFilter);
    });

    const sorters = {
      NEWEST: (a, b) => new Date(b.created_at) - new Date(a.created_at),
      RESPONSE_TIME_LOW: (a, b) => Number(a.response_time || 0) - Number(b.response_time || 0),
      RESPONSE_TIME_HIGH: (a, b) => Number(b.response_time || 0) - Number(a.response_time || 0),
      UPTIME_HIGH: (a, b) => Number(b.uptime_percentage || 0) - Number(a.uptime_percentage || 0),
      UPTIME_LOW: (a, b) => Number(a.uptime_percentage || 0) - Number(b.uptime_percentage || 0),
    };
    return data.sort(sorters[sortBy]);
  }, [endpoints, searchText, statusFilter, categoryFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredEndpoints.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageEndpoints = filteredEndpoints.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const upCount = endpoints.filter((endpoint) => endpoint.status === "UP").length;
  const downCount = endpoints.filter((endpoint) => endpoint.status === "DOWN").length;
  const authFailedCount = endpoints.filter((endpoint) => endpoint.status === "AUTH_FAILED").length;
  const unknownCount = endpoints.filter((endpoint) => !["UP", "DOWN", "AUTH_FAILED"].includes(endpoint.status)).length;
  const openIncidents = incidents.filter((incident) => incident.status === "ONGOING");
  const uptimeValues = endpoints.filter((endpoint) => endpoint.uptime_percentage != null).map((endpoint) => Number(endpoint.uptime_percentage)).filter(Number.isFinite);
  const responseValues = endpoints.filter((endpoint) => endpoint.response_time != null).map((endpoint) => Number(endpoint.response_time)).filter(Number.isFinite);
  const avgUptime = uptimeValues.length
    ? `${(uptimeValues.reduce((sum, value) => sum + value, 0) / uptimeValues.length).toFixed(2)}%`
    : "—";
  const avgResponse = responseValues.length
    ? `${Math.round(responseValues.reduce((sum, value) => sum + value, 0) / responseValues.length)} ms`
    : "—";
  const healthData = [
    { name: "Operational", value: upCount, color: "#43d9a3" },
    { name: "Authentication failed", value: authFailedCount, color: "#f0aa56" },
    { name: "Down", value: downCount, color: "#fa6b77" },
    { name: "Unknown", value: unknownCount, color: "#8c98ab" },
  ].filter((item) => item.value > 0);
  const responseData = endpoints
    .filter((endpoint) => endpoint.response_time != null && Number.isFinite(Number(endpoint.response_time)))
    .slice(0, 7)
    .map((endpoint) => ({
      name: endpoint.name.length > 18 ? `${endpoint.name.slice(0, 17)}…` : endpoint.name,
      responseTime: Number(endpoint.response_time),
    }));

  const downloadExport = () => {
    const blob = new Blob([JSON.stringify(endpoints, null, 2)], { type: "application/json" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = "pulseapi-endpoints.json";
    link.click();
    URL.revokeObjectURL(href);
  };

  return (
    <Navbar title="Overview">
      <main className="page-content dashboard-page">
        <div className="page-heading">
          <div>
            <div className="breadcrumb"><span>Workspace</span><Icon name="chevron" size={13} /><strong>Overview</strong></div>
            <h1>Good to see you.</h1>
            <p>A live snapshot of your monitored APIs and their health.</p>
          </div>
          <div className="heading-actions">
            <button className="button button-secondary" onClick={downloadExport} disabled={!endpoints.length}>
              <Icon name="download" size={16} /> Export
            </button>
            <Link to="/add-endpoint" className="button button-primary"><Icon name="plus" size={16} /> Add API</Link>
          </div>
        </div>

        {error && <div className="inline-alert" role="alert"><Icon name="incident" size={17} />{error}<button onClick={fetchDashboard}>Try again</button></div>}

        <section className="metric-grid" aria-label="Monitoring summary">
          <article className="metric-card">
            <div className="metric-top"><span className="metric-label">Monitored APIs</span><span className="metric-icon metric-icon-blue"><Icon name="api" size={17} /></span></div>
            <strong className="metric-value">{loading ? "—" : endpoints.length}</strong>
            <span className="metric-foot">{loading ? "Loading" : `${upCount} operational · ${authFailedCount} auth failed · ${downCount} down`}</span>
          </article>
          <article className="metric-card">
            <div className="metric-top"><span className="metric-label">Average uptime</span><span className="metric-icon metric-icon-green"><Icon name="chart" size={17} /></span></div>
            <strong className="metric-value">{loading ? "—" : avgUptime}</strong>
            <span className="metric-foot">Average of endpoint uptime</span>
          </article>
          <article className="metric-card">
            <div className="metric-top"><span className="metric-label">Avg. response time</span><span className="metric-icon metric-icon-violet"><Icon name="clock" size={17} /></span></div>
            <strong className="metric-value">{loading ? "—" : avgResponse}</strong>
            <span className="metric-foot">Latest recorded checks</span>
          </article>
          <article className="metric-card">
            <div className="metric-top"><span className="metric-label">Active incidents</span><span className="metric-icon metric-icon-red"><Icon name="incident" size={17} /></span></div>
            <strong className="metric-value">{loading ? "—" : openIncidents.length}</strong>
            <span className="metric-foot">{loading ? "Loading" : openIncidents.length ? "Needs your attention" : "No active incidents"}</span>
          </article>
        </section>

        <section className="overview-grid">
          <article className="panel health-panel">
            <div className="panel-heading">
              <div><h2>Endpoint health</h2><p>Current status across your monitored APIs</p></div>
              <Link to="/dashboard#endpoints" className="text-link">View APIs <Icon name="arrow" size={14} /></Link>
            </div>
            {loading ? <div className="chart-empty">Loading health data…</div> : !endpoints.length ? (
              <div className="chart-empty"><span className="empty-icon"><Icon name="api" size={20} /></span><strong>No APIs to monitor</strong><span>Add an endpoint to see health data.</span><Link className="button button-primary button-small" to="/add-endpoint">Add your first API</Link></div>
            ) : (
              <div className="health-chart-wrap">
                <div className="health-chart">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={120} initialDimension={{ width: 150, height: 150 }}>
                    <PieChart>
                      <Pie data={healthData} dataKey="value" nameKey="name" innerRadius={66} outerRadius={88} paddingAngle={4} stroke="none">
                        {healthData.map((item) => <Cell key={item.name} fill={item.color} />)}
                      </Pie>
                      <Tooltip contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--text-primary)" }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="donut-label"><strong>{endpoints.length}</strong><span>total APIs</span></div>
                </div>
                <div className="health-legend">
                  {[
                    ["Operational", upCount, "legend-green"],
                    ["Auth failed", authFailedCount, "legend-amber"],
                    ["Down", downCount, "legend-red"],
                    ["Unknown", unknownCount, "legend-gray"],
                  ].map(([label, count, colorClass]) => <div className="legend-row" key={label}><span className={`legend-dot ${colorClass}`} /><span>{label}</span><strong>{count}</strong></div>)}
                </div>
              </div>
            )}
          </article>

          <article className="panel response-panel">
            <div className="panel-heading">
              <div><h2>Response time</h2><p>Latest response by endpoint · milliseconds</p></div>
              <span className="panel-live"><Icon name="clock" size={13} /> Latest checks</span>
            </div>
            {loading ? <div className="chart-empty">Loading response data…</div> : !responseData.length ? (
              <div className="chart-empty">Response time data will appear after your APIs are checked.</div>
            ) : (
              <div className="response-chart">
                <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={150} initialDimension={{ width: 400, height: 160 }}>
                  <BarChart data={responseData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "var(--text-muted)", fontSize: 10 }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--text-muted)", fontSize: 10 }} />
                    <Tooltip cursor={{ fill: "var(--surface-hover)" }} contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--text-primary)" }} formatter={(value) => [`${value} ms`, "Response"]} />
                    <Bar dataKey="responseTime" fill="#6688ff" radius={[4, 4, 0, 0]} maxBarSize={34} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </article>
        </section>

        <section className="lower-grid">
          <article className="panel endpoint-panel" id="endpoints">
            <div className="panel-heading endpoint-panel-heading">
              <div><h2>Monitored APIs</h2><p>Search and manage your endpoints</p></div>
              <Link to="/bulk-import" className="button button-secondary button-small"><Icon name="plus" size={15} /> Bulk import</Link>
            </div>
            <div className="toolbar">
              <label className="search-control"><Icon name="search" size={16} /><input value={searchText} onChange={(event) => { setSearchText(event.target.value); setPage(1); }} placeholder="Search APIs…" aria-label="Search APIs" /></label>
              <select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }} aria-label="Filter by status">
                <option value="ALL">All statuses</option><option value="UP">Operational</option><option value="AUTH_FAILED">Authentication failed</option><option value="DOWN">Down</option><option value="UNKNOWN">Unknown</option>
              </select>
              <select value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setPage(1); }} aria-label="Filter by category">
                {categories.map((category) => <option value={category} key={category}>{category === "ALL" ? "All categories" : category}</option>)}
              </select>
              <select value={sortBy} onChange={(event) => { setSortBy(event.target.value); setPage(1); }} aria-label="Sort APIs">
                <option value="NEWEST">Newest first</option><option value="RESPONSE_TIME_LOW">Fastest response</option><option value="RESPONSE_TIME_HIGH">Slowest response</option><option value="UPTIME_HIGH">Highest uptime</option><option value="UPTIME_LOW">Lowest uptime</option>
              </select>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>API</th><th>Status</th><th>Uptime</th><th>Response</th><th>Last checked</th><th aria-label="Actions" /></tr></thead>
                <tbody>
                  {loading ? Array.from({ length: 4 }, (_, index) => <tr key={index}><td colSpan="6"><div className="table-skeleton" /></td></tr>) :
                    pageEndpoints.map((endpoint) => (
                      <tr key={endpoint.id}>
                        <td><Link className="endpoint-name-cell" to={`/endpoint/${endpoint.id}`}><span className="endpoint-mini-icon"><Icon name="api" size={15} /></span><span><strong>{endpoint.name}</strong><small>{endpoint.method} · {endpoint.url}</small></span></Link></td>
                        <td><StatusBadge status={endpoint.status} /></td>
                        <td>{endpoint.uptime_percentage == null ? "—" : `${endpoint.uptime_percentage}%`}</td>
                        <td>{endpoint.response_time == null ? "—" : `${endpoint.response_time} ms`}</td>
                        <td className="muted-cell">{endpoint.last_checked_at ? new Date(endpoint.last_checked_at).toLocaleString() : "Not checked"}</td>
                        <td><div className="row-actions"><button className="icon-button" disabled={busyChecks.includes(endpoint.id)} onClick={() => checkNow(endpoint.id)} title="Check now" aria-label={`Check ${endpoint.name} now`}><Icon name="activity" size={16} /></button><button className="icon-button danger-action" onClick={() => deleteEndpoint(endpoint.id)} title="Delete API" aria-label={`Delete ${endpoint.name}`}><Icon name="trash" size={15} /></button></div></td>
                      </tr>
                    ))}
                  {!loading && pageEndpoints.length === 0 && <tr><td colSpan="6"><div className="table-empty"><span className="empty-icon"><Icon name="search" size={20} /></span><strong>{endpoints.length ? "No matching APIs" : "Your monitoring starts here"}</strong><span>{endpoints.length ? "Try adjusting your filters." : "Add an endpoint to start monitoring its availability."}</span>{!endpoints.length && <Link className="button button-primary button-small" to="/add-endpoint">Add API</Link>}</div></td></tr>}
                </tbody>
              </table>
            </div>
            {!loading && filteredEndpoints.length > PAGE_SIZE && <div className="pagination"><span>Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filteredEndpoints.length)} of {filteredEndpoints.length}</span><div><button className="button button-secondary button-small" disabled={currentPage === 1} onClick={() => setPage((current) => current - 1)}>Previous</button><button className="button button-secondary button-small" disabled={currentPage === totalPages} onClick={() => setPage((current) => current + 1)}>Next</button></div></div>}
          </article>

          <article className="panel incidents-panel">
            <div className="panel-heading"><div><h2>Recent incidents</h2><p>Latest service disruptions</p></div><Link to="/incidents" className="text-link">All incidents <Icon name="arrow" size={14} /></Link></div>
            {loading ? <div className="incident-empty">Loading incidents…</div> : !incidents.length ? <div className="incident-empty"><span className="empty-icon"><Icon name="check" size={20} /></span><strong>Nothing to report</strong><span>Incidents will appear here when an API goes down.</span></div> : (
              <div className="recent-incidents">{incidents.slice(0, 5).map((incident) => (
                <div className="recent-incident" key={incident.id}>
                  <span className={`incident-indicator ${incident.status === "ONGOING" ? "incident-indicator-down" : ""}`} />
                  <div className="recent-incident-copy"><strong>{incident.title}</strong><span>{incident.endpoint_name} · {incident.started_at ? new Date(incident.started_at).toLocaleString() : "—"}</span></div>
                  <StatusBadge status={incident.status} />
                </div>
              ))}</div>
            )}
          </article>
        </section>
      </main>
    </Navbar>
  );
}

export default Dashboard;
