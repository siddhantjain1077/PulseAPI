import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import Icon from "../components/Icon";
import StatusBadge from "../components/StatusBadge";
import API from "../services/api";

function Incidents() {
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const fetchIncidents = useCallback(async () => {
    try {
      const response = await API.get("/endpoints/incidents");
      setIncidents(response.data);
      setError("");
    } catch (requestError) {
      console.error("Failed to fetch incidents:", requestError);
      setError(requestError.response?.data?.message || "Incidents could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    let active = true;
    const loadIncidents = async () => {
      try {
        const response = await API.get("/endpoints/incidents");
        if (active) {
          setIncidents(response.data);
          setError("");
        }
      } catch (requestError) {
        console.error("Failed to fetch incidents:", requestError);
        if (active) setError(requestError.response?.data?.message || "Incidents could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    };
    loadIncidents();
    return () => { active = false; };
  }, []);

  const filteredIncidents = useMemo(() => incidents.filter((incident) => {
    const matchesStatus = statusFilter === "ALL" || incident.status === statusFilter;
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || [incident.title, incident.endpoint_name, incident.error_message]
      .some((value) => String(value || "").toLowerCase().includes(query));
    return matchesStatus && matchesSearch;
  }), [incidents, search, statusFilter]);
  const formatDate = (dateValue) => dateValue ? new Date(dateValue).toLocaleString() : "—";
  const ongoingCount = incidents.filter((incident) => incident.status === "ONGOING").length;

  return (
    <Navbar title="Incidents">
      <main className="page-content">
        <div className="page-heading">
          <div>
            <div className="breadcrumb"><span>Workspace</span><Icon name="chevron" size={13} /><strong>Incidents</strong></div>
            <h1>Incident history</h1>
            <p>Review service disruptions and their resolution status.</p>
          </div>
          <div className={`incident-summary${ongoingCount ? " incident-summary-active" : ""}`}><span className="status-dot" />{loading ? "Loading" : `${ongoingCount} ongoing`}</div>
        </div>
        {error && <div className="inline-alert" role="alert"><Icon name="incident" size={16} />{error}<button onClick={fetchIncidents}>Try again</button></div>}
        <section className="panel wide-table">
          <div className="panel-heading"><div><h2>All incidents</h2><p>{loading ? "Loading incident records…" : `${filteredIncidents.length} incident${filteredIncidents.length === 1 ? "" : "s"} found`}</p></div></div>
          <div className="incident-filter-row">
            <label className="search-control"><Icon name="search" size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search incidents…" aria-label="Search incidents" /></label>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter incidents by status"><option value="ALL">All statuses</option><option value="ONGOING">Ongoing</option><option value="RESOLVED">Resolved</option></select>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Incident</th><th>API</th><th>Status</th><th>Started</th><th>Resolved</th><th>Duration</th><th>Error detail</th></tr></thead>
              <tbody>
                {loading && <tr><td colSpan="7"><div className="loading-line">Loading incidents…</div></td></tr>}
                {!loading && filteredIncidents.map((incident) => <tr key={incident.id}>
                  <td><strong className="table-primary-text">{incident.title || "Service incident"}</strong></td>
                  <td><Link className="table-link" to={`/endpoint/${incident.endpoint_id}`}>{incident.endpoint_name || "Endpoint"}</Link><small className="table-subtext">{incident.endpoint_url || ""}</small></td>
                  <td><StatusBadge status={incident.status} /></td>
                  <td>{formatDate(incident.started_at)}</td>
                  <td>{formatDate(incident.resolved_at)}</td>
                  <td>{incident.duration_minutes == null ? "—" : `${incident.duration_minutes} min`}</td>
                  <td className={incident.error_message ? "error-text" : "muted-cell"}>{incident.failure_type ? `${incident.failure_type.replaceAll("_", " ")} · ` : ""}{incident.error_message || "—"}</td>
                </tr>)}
                {!loading && !filteredIncidents.length && <tr><td colSpan="7"><div className="table-empty"><span className="empty-icon"><Icon name={incidents.length ? "search" : "check"} size={19} /></span><strong>{incidents.length ? "No matching incidents" : "No incidents recorded"}</strong><span>{incidents.length ? "Try another search or status filter." : "When an endpoint has an incident, it will be listed here."}</span></div></td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </Navbar>
  );
}

export default Incidents;
