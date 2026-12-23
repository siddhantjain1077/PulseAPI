import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, ChevronLeft, ChevronRight, SearchX } from "lucide-react";
import { Alert, EmptyState, PageHeader, Panel, SeverityTag, SkeletonRows, Stats, StatusBadge, Time } from "../components/ui";
import useApi from "../hooks/useApi";
import { formatDuration, incidentDuration } from "../services/format";

const PAGE_SIZE = 25;

function Incidents() {
  const { data: incidents, error, loading, reload } = useApi("/endpoints/incidents", { refreshMs: 60000 });
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("");
  const [page, setPage] = useState(1);
  const status = params.get("status") || "";
  const setStatus = (value) => { setParams(value ? { status: value } : {}, { replace: true }); setPage(1); };

  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    return (incidents || []).filter((item) =>
      (!status || item.status === status) && (!severity || item.severity === severity) &&
      (!text || `${item.endpoint_name} ${item.title} ${item.error_message || ""}`.toLowerCase().includes(text)));
  }, [incidents, query, severity, status]);
  const ongoing = incidents?.filter((item) => item.status === "ONGOING") || [];
  const resolved = incidents?.filter((item) => item.status === "RESOLVED" && item.duration_minutes != null) || [];
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);

  return (
    <div className="page">
      <PageHeader title="Incidents" description="Opened when a check fails, closed when a later check succeeds" />
      <div className="stack">
        {error && <Alert onRetry={reload}>{error}</Alert>}
        {(incidents || loading) && <Stats loading={loading} items={[
          { label: "Ongoing", value: ongoing.length },
          { label: "Not acknowledged", value: ongoing.filter((item) => !item.acknowledged_at).length },
          { label: "Resolved", value: incidents?.filter((item) => item.status === "RESOLVED").length },
          { label: "Average to resolve", value: resolved.length ? formatDuration(resolved.reduce((sum, item) => sum + Number(item.duration_minutes), 0) / resolved.length) : "-" },
        ]} />}
        {loading && <Panel flush><SkeletonRows count={6} /></Panel>}
        {incidents?.length === 0 && <Panel><EmptyState icon={CheckCircle2} title="No incidents">When a check fails, the incident and its evidence appear here.</EmptyState></Panel>}
        {incidents?.length > 0 && <div>
          <div className="filters">
            <input className="input search" type="search" aria-label="Search incidents" placeholder="Search endpoint or error" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
            <select className="select" aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option><option value="ONGOING">Ongoing</option><option value="RESOLVED">Resolved</option></select>
            <select className="select" aria-label="Severity" value={severity} onChange={(event) => { setSeverity(event.target.value); setPage(1); }}><option value="">All severities</option>{["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((item) => <option key={item} value={item}>{item[0] + item.slice(1).toLowerCase()}</option>)}</select>
          </div>
          <Panel flush>
            {!filtered.length ? <EmptyState icon={SearchX} title="No incidents match">Try a different search or clear the filters.</EmptyState> : (
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Incident</th><th>Status</th><th>Severity</th><th className="right">Failed checks</th><th className="right">Duration</th><th className="right">Started</th></tr></thead>
                <tbody>{filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map((incident) => (
                  <tr key={incident.id}>
                    <td><Link className="cell-title" to={`/incidents/${incident.id}`}>{incident.endpoint_name}</Link><span className="cell-sub truncate" title={incident.error_message || incident.title}>{incident.error_message || incident.title}</span></td>
                    <td><StatusBadge status={incident.status} />{incident.status === "ONGOING" && incident.acknowledged_at && <span className="cell-sub">Acknowledged</span>}</td>
                    <td><SeverityTag severity={incident.severity} /></td><td className="right">{incident.failed_checks ?? "-"}</td><td className="right nowrap">{incidentDuration(incident)}</td><td className="right nowrap"><Time value={incident.started_at} /></td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
            {pages > 1 && <div className="pager"><span>{filtered.length} incidents, page {currentPage} of {pages}</span><span>
              <button type="button" className="icon-button" aria-label="Previous page" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /></button>
              <button type="button" className="icon-button" aria-label="Next page" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}><ChevronRight size={16} /></button>
            </span></div>}
          </Panel>
        </div>}
      </div>
    </div>
  );
}

export default Incidents;
