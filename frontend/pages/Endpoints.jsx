import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, Download, Globe, Pause, Pencil, Play, Plus, RefreshCw, SearchX, Trash2, Upload } from "lucide-react";
import CheckStrip from "../components/CheckStrip";
import { Alert, ConfirmDialog, EmptyState, PageHeader, Panel, SkeletonRows, Spinner, StatusBadge, Time } from "../components/ui";
import useApi from "../hooks/useApi";
import API, { errorMessage } from "../services/api";
import { downloadBlob } from "../services/download";
import { formatMs, formatPercent } from "../services/format";

const PAGE_SIZE = 20;
const value = (input, missing) => (input == null ? missing : Number(input));
const SORTERS = {
  name: (a, b) => a.name.localeCompare(b.name),
  newest: (a, b) => new Date(b.created_at) - new Date(a.created_at),
  slowest: (a, b) => value(b.response_time, -1) - value(a.response_time, -1),
  fastest: (a, b) => value(a.response_time, Infinity) - value(b.response_time, Infinity),
  uptimeLow: (a, b) => value(a.uptime_percentage, 101) - value(b.uptime_percentage, 101),
  uptimeHigh: (a, b) => value(b.uptime_percentage, -1) - value(a.uptime_percentage, -1),
};

function Endpoints() {
  const { data: endpoints, error, loading, setData, reload } = useApi("/endpoints", { refreshMs: 60000 });
  const { data: overview, reload: reloadStrips } = useApi("/analytics/overview?range=24h");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState("");
  const [deleting, setDeleting] = useState(null);
  const [deleteError, setDeleteError] = useState("");

  const recent = useMemo(() => new Map(overview?.endpoints.map((item) => [item.id, item.recent])), [overview]);
  const categories = useMemo(() => [...new Set((endpoints || []).map((item) => item.category || "General"))].sort(), [endpoints]);
  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    return (endpoints || []).filter((item) =>
      (!text || `${item.name} ${item.url} ${item.category || ""}`.toLowerCase().includes(text)) &&
      (!status || (status === "PAUSED" ? !item.monitoring_enabled : (item.status || "UNKNOWN") === status)) &&
      (!category || (item.category || "General") === category)
    ).sort(SORTERS[sort]);
  }, [endpoints, query, status, category, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const filter = (setter) => (event) => { setter(event.target.value); setPage(1); };

  const act = async (endpoint, request) => {
    setBusy(endpoint.id);
    setActionError("");
    try {
      const { data } = await request();
      const updated = data.endpoint || data;
      setData(endpoints.map((item) => (item.id === endpoint.id ? { ...item, ...updated } : item)));
      reloadStrips();
    } catch (requestError) {
      setActionError(`${endpoint.name}: ${errorMessage(requestError)}`);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy(deleting.id);
    setDeleteError("");
    try {
      await API.delete(`/endpoints/${deleting.id}`);
      setData(endpoints.filter((item) => item.id !== deleting.id));
      setDeleting(null);
    } catch (requestError) {
      setDeleteError(errorMessage(requestError));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="page">
      <PageHeader title="API Endpoints" description="The APIs PulseAPI checks for you">
        <button type="button" className="button" disabled={!endpoints?.length} onClick={() => downloadBlob(new Blob([JSON.stringify(endpoints, null, 2)], { type: "application/json" }), "pulseapi-endpoints.json")}><Download size={15} aria-hidden />Export</button>
        <Link className="button" to="/bulk-import"><Upload size={15} aria-hidden />Import</Link>
        <Link className="button button-primary" to="/add-endpoint"><Plus size={15} aria-hidden />Add endpoint</Link>
      </PageHeader>
      <div className="stack">
        {error && <Alert onRetry={reload}>{error}</Alert>}
        {actionError && <Alert>{actionError}</Alert>}
        {loading && <Panel flush><SkeletonRows count={6} /></Panel>}
        {endpoints?.length === 0 && (
          <Panel><EmptyState icon={Globe} title="No endpoints yet" actions={<Link className="button button-primary" to="/add-endpoint"><Plus size={15} aria-hidden />Add endpoint</Link>}>Add a URL and PulseAPI starts checking it on a schedule.</EmptyState></Panel>
        )}
        {endpoints?.length > 0 && (
          <div>
            <div className="filters">
              <input className="input search" type="search" placeholder="Search name, URL or category" aria-label="Search endpoints" value={query} onChange={filter(setQuery)} />
              <select className="select" aria-label="Status" value={status} onChange={filter(setStatus)}>
                <option value="">All statuses</option><option value="UP">Up</option><option value="DOWN">Down</option><option value="AUTH_FAILED">Auth failed</option><option value="UNKNOWN">Not checked</option><option value="PAUSED">Paused</option>
              </select>
              <select className="select" aria-label="Category" value={category} onChange={filter(setCategory)}>
                <option value="">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}
              </select>
              <select className="select" aria-label="Sort by" value={sort} onChange={(event) => setSort(event.target.value)}>
                <option value="newest">Newest first</option><option value="name">Name</option><option value="slowest">Slowest first</option><option value="fastest">Fastest first</option><option value="uptimeLow">Lowest uptime</option><option value="uptimeHigh">Highest uptime</option>
              </select>
            </div>
            <Panel flush>
              {!filtered.length ? <EmptyState icon={SearchX} title="No endpoints match">Try a different search or clear the filters.</EmptyState> : (
                <div className="table-wrap"><table className="table">
                  <thead><tr><th>Endpoint</th><th>Status</th><th>Last 30 checks</th><th className="right">Response</th><th className="right">Uptime</th><th className="right">Checked</th><th><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>{filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map((endpoint) => (
                    <tr key={endpoint.id}>
                      <td><Link className="cell-title" to={`/endpoint/${endpoint.id}`}>{endpoint.name}</Link><span className="cell-sub mono truncate" title={endpoint.url}>{endpoint.method} {endpoint.url}</span></td>
                      <td><StatusBadge status={endpoint.monitoring_enabled ? endpoint.status : "PAUSED"} /></td>
                      <td><CheckStrip checks={recent.get(endpoint.id)} /></td>
                      <td className="right nowrap">{formatMs(endpoint.response_time)}</td>
                      <td className="right">{formatPercent(endpoint.uptime_percentage)}</td>
                      <td className="right nowrap"><Time value={endpoint.last_checked_at} /></td>
                      <td className="right nowrap">
                        <button type="button" className="icon-button" disabled={busy === endpoint.id} aria-label={`Check ${endpoint.name} now`} title="Check now" onClick={() => act(endpoint, () => API.post(`/endpoints/${endpoint.id}/check-now`))}>{busy === endpoint.id ? <Spinner /> : <RefreshCw size={15} />}</button>
                        <button type="button" className="icon-button" disabled={busy === endpoint.id} aria-label={`${endpoint.monitoring_enabled ? "Pause" : "Resume"} ${endpoint.name}`} title={endpoint.monitoring_enabled ? "Pause monitoring" : "Resume monitoring"} onClick={() => act(endpoint, () => API.put(`/endpoints/${endpoint.id}`, { monitoring_enabled: !endpoint.monitoring_enabled }))}>{endpoint.monitoring_enabled ? <Pause size={15} /> : <Play size={15} />}</button>
                        <Link className="icon-button" to={`/endpoint/${endpoint.id}/edit`} aria-label={`Edit ${endpoint.name}`} title="Edit"><Pencil size={15} /></Link>
                        <button type="button" className="icon-button" aria-label={`Delete ${endpoint.name}`} title="Delete" onClick={() => { setDeleteError(""); setDeleting(endpoint); }}><Trash2 size={15} /></button>
                      </td>
                    </tr>
                  ))}</tbody>
                </table></div>
              )}
              {pages > 1 && (
                <div className="pager"><span>{filtered.length} endpoints, page {currentPage} of {pages}</span><span>
                  <button type="button" className="icon-button" aria-label="Previous page" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /></button>
                  <button type="button" className="icon-button" aria-label="Next page" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}><ChevronRight size={16} /></button>
                </span></div>
              )}
            </Panel>
          </div>
        )}
      </div>
      {deleting && <ConfirmDialog title={`Delete ${deleting.name}?`} confirmLabel="Delete endpoint" busy={busy === deleting.id} error={deleteError} onConfirm={remove} onClose={() => setDeleting(null)}>This also deletes its check history and incidents. It cannot be undone. To keep the history, pause monitoring instead.</ConfirmDialog>}
    </div>
  );
}

export default Endpoints;
