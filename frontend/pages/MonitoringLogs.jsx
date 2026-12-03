import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import Icon from "../components/Icon";
import StatusBadge from "../components/StatusBadge";
import API from "../services/api";

function MonitoringLogs() {
  const [endpoints, setEndpoints] = useState([]);
  const [endpointId, setEndpointId] = useState("");
  const [logs, setLogs] = useState([]);
  const [loadingEndpoints, setLoadingEndpoints] = useState(true);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const fetchEndpoints = async () => {
      try {
        const response = await API.get("/endpoints");
        setEndpoints(response.data);
        if (response.data.length) setEndpointId(String(response.data[0].id));
      } catch (requestError) {
        console.error("Failed to fetch endpoints for logs:", requestError);
        setError(requestError.response?.data?.message || "Monitored APIs could not be loaded.");
      } finally {
        setLoadingEndpoints(false);
      }
    };
    fetchEndpoints();
  }, []);

  useEffect(() => {
    if (!endpointId) return;
    let active = true;
    const fetchLogs = async () => {
      setLoadingLogs(true);
      setError("");
      try {
        const response = await API.get(`/endpoints/${endpointId}/logs`);
        if (active) setLogs(response.data);
      } catch (requestError) {
        console.error("Failed to fetch monitoring logs:", requestError);
        if (active) setError(requestError.response?.data?.message || "Monitoring logs could not be loaded.");
      } finally {
        if (active) setLoadingLogs(false);
      }
    };
    fetchLogs();
    return () => { active = false; };
  }, [endpointId]);

  const selectedEndpoint = endpoints.find((endpoint) => String(endpoint.id) === endpointId);
  const filteredLogs = useMemo(() => logs.filter((log) => {
    const statusMatches = statusFilter === "ALL" || log.status === statusFilter;
    const query = search.trim().toLowerCase();
    const searchMatches = !query || [log.error_message, log.status_code, log.response_time]
      .some((value) => String(value ?? "").toLowerCase().includes(query));
    return statusMatches && searchMatches;
  }), [logs, statusFilter, search]);
  const formatDate = (dateValue) => dateValue ? new Date(dateValue).toLocaleString() : "—";

  return (
    <Navbar title="Monitoring logs">
      <main className="page-content">
        <div className="page-heading">
          <div>
            <div className="breadcrumb"><span>Workspace</span><Icon name="chevron" size={13} /><strong>Monitoring logs</strong></div>
            <h1>Monitoring logs</h1>
            <p>Inspect recorded checks and response details for an endpoint.</p>
          </div>
          {selectedEndpoint && <Link to={`/endpoint/${selectedEndpoint.id}`} className="button button-secondary">Endpoint details <Icon name="arrow" size={14} /></Link>}
        </div>
        {error && <div className="inline-alert" role="alert"><Icon name="incident" size={16} />{error}</div>}
        <section className="panel wide-table">
          <div className="panel-heading"><div><h2>{selectedEndpoint?.name || "Endpoint checks"}</h2><p>{loadingEndpoints || loadingLogs ? "Loading recent checks…" : `${filteredLogs.length} of ${logs.length} checks · up to 100 most recent`}</p></div>
            {endpoints.length > 0 && <label className="endpoint-select-label"><span>Endpoint</span><select value={endpointId} onChange={(event) => setEndpointId(event.target.value)} aria-label="Select endpoint">{endpoints.map((endpoint) => <option key={endpoint.id} value={endpoint.id}>{endpoint.name}</option>)}</select></label>}
          </div>
          <div className="incident-filter-row">
            <label className="search-control"><Icon name="search" size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search logs…" aria-label="Search logs" /></label>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter logs by status"><option value="ALL">All statuses</option><option value="UP">Operational</option><option value="AUTH_FAILED">Authentication failed</option><option value="DOWN">Down</option></select>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Checked at</th><th>Status</th><th>HTTP code</th><th>Response time</th><th>Failure type / detail</th></tr></thead>
              <tbody>
                {(loadingEndpoints || loadingLogs) && <tr><td colSpan="5"><div className="loading-line">Loading monitoring logs…</div></td></tr>}
                {!loadingEndpoints && !loadingLogs && filteredLogs.map((log) => <tr key={log.id}><td>{formatDate(log.checked_at)}</td><td><StatusBadge status={log.status} /></td><td>{log.status_code ?? "—"}</td><td>{log.response_time == null ? "—" : `${log.response_time} ms`}</td><td className={log.error_message ? "error-text" : "muted-cell"}>{log.failure_type ? `${log.failure_type.replaceAll("_", " ")} · ` : ""}{log.error_message || "—"}</td></tr>)}
                {!loadingEndpoints && !loadingLogs && !filteredLogs.length && <tr><td colSpan="5"><div className="table-empty"><span className="empty-icon"><Icon name={endpoints.length ? "activity" : "api"} size={19} /></span><strong>{!endpoints.length ? "No APIs to inspect" : logs.length ? "No matching checks" : "No checks recorded yet"}</strong><span>{!endpoints.length ? "Add an endpoint to begin monitoring." : logs.length ? "Adjust your search or filters." : "Monitoring records appear after the first check."}</span>{!endpoints.length && <Link to="/add-endpoint" className="button button-primary button-small">Add API</Link>}</div></td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </Navbar>
  );
}

export default MonitoringLogs;
