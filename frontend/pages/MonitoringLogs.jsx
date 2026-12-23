import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ScrollText, Sparkles, X } from "lucide-react";
import AiGate from "../components/AiGate";
import { LogExplanation } from "../components/AiResult";
import { Alert, Dialog, EmptyState, PageHeader, Panel, SeverityTag, SkeletonRows, Spinner, StatusBadge, Time } from "../components/ui";
import useApi from "../hooks/useApi";
import API, { AI_REQUEST, errorMessage } from "../services/api";
import { formatDate, formatMs, formatPrecise, labelFor } from "../services/format";

const FILTERS = ["q", "endpointId", "severity", "statusCode", "incidentId", "from", "to"];

function LogDrawer({ id, onClose }) {
  const { data: log, error, reload } = useApi(`/logs/${id}`);
  const [analysis, setAnalysis] = useState(null);
  const [busy, setBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const explain = async () => {
    setBusy(true);
    setAiError("");
    try { setAnalysis((await API.post(`/ai/logs/${id}/explain`, {}, AI_REQUEST)).data); }
    catch (requestError) { setAiError(errorMessage(requestError)); }
    finally { setBusy(false); }
  };
  return (
    <Dialog className="drawer" label="Log details" onClose={onClose}>
      <div className="drawer-inner">
        <div className="drawer-header"><h2>Log {id}</h2><button type="button" className="icon-button" onClick={onClose} aria-label="Close log details"><X size={17} /></button></div>
        <div className="drawer-content panel-body">
          {error && <Alert onRetry={reload}>{error}</Alert>}
          {!log && !error && <SkeletonRows />}
          {log && (
            <div className="stack">
              <dl className="facts">
                <dt>Status</dt><dd><StatusBadge status={log.status} /></dd>
                <dt>Endpoint</dt><dd><Link className="link" to={`/endpoint/${log.endpoint_id}`}>{log.endpoint_name}</Link></dd>
                <dt>Checked</dt><dd>{formatPrecise(log.checked_at)}</dd>
                <dt>HTTP status</dt><dd className="mono">{log.status_code || "No response"}</dd>
                <dt>Response time</dt><dd>{formatMs(log.response_time)}</dd>
                {log.failure_type && <><dt>Failure</dt><dd>{labelFor(log.failure_type)}</dd></>}
                {log.incident_id && <><dt>Incident</dt><dd><Link className="link" to={`/incidents/${log.incident_id}`}>{log.incident_title || `Incident ${log.incident_id}`}</Link></dd></>}
              </dl>
              {log.error_message && <div className="ai-section"><h3>Error</h3><p className="mono pre-wrap">{log.error_message}</p></div>}
              {log.status !== "UP" && (
                <AiGate compact>
                  {analysis ? <LogExplanation analysis={analysis} /> : <div><button type="button" className="button" onClick={explain} disabled={busy}>{busy ? <Spinner /> : <Sparkles size={15} aria-hidden />}{busy ? "Reading the error" : "Explain this error"}</button></div>}
                  {aiError && <Alert>{aiError}</Alert>}
                </AiGate>
              )}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}

const toQuery = (params) => {
  const query = new URLSearchParams();
  for (const key of FILTERS) {
    const value = params.get(key);
    if (!value) continue;
    // Date fields hold the user's local day; the API needs instants.
    if (key === "from") query.set(key, new Date(`${value}T00:00:00`).toISOString());
    else if (key === "to") query.set(key, new Date(`${value}T23:59:59.999`).toISOString());
    else query.set(key, value);
  }
  return query.toString();
};

function LogTable({ query, onOpen }) {
  const { data, error, loading, reload } = useApi(`/logs?${query}`);
  const [older, setOlder] = useState({ logs: [], cursor: undefined });
  const [busy, setBusy] = useState(false);
  const [moreError, setMoreError] = useState("");
  const logs = [...(data?.logs || []), ...older.logs];
  const cursor = older.cursor === undefined ? data?.nextCursor : older.cursor;
  const loadMore = async () => {
    setBusy(true);
    setMoreError("");
    try {
      const { data: next } = await API.get(`/logs?${query}&before=${cursor}`);
      setOlder({ logs: [...older.logs, ...next.logs], cursor: next.nextCursor });
    } catch (requestError) { setMoreError(errorMessage(requestError)); }
    finally { setBusy(false); }
  };
  if (error) return <div className="panel-body"><Alert onRetry={reload}>{error}</Alert></div>;
  if (loading) return <SkeletonRows count={8} />;
  if (!logs.length) return <EmptyState icon={ScrollText} title="No logs match">Every check is recorded here. Try clearing the filters.</EmptyState>;
  return (
    <>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>Time</th><th>Level</th><th>Endpoint</th><th>HTTP</th><th className="right">Response</th><th>Message</th></tr></thead>
        <tbody>{logs.map((log) => (
          <tr key={log.id} className="clickable" onClick={() => onOpen(log.id)}>
            <td className="nowrap"><button type="button" className="link" style={{ padding: 0, border: 0, background: "none", cursor: "pointer" }} aria-label={`Open log from ${formatPrecise(log.checked_at)}`}>{formatPrecise(log.checked_at)}</button></td>
            <td><SeverityTag severity={log.severity} /></td><td className="cell-title">{log.endpoint_name}</td><td className="mono">{log.status_code || "-"}</td><td className="right nowrap">{formatMs(log.response_time)}</td><td className="cell-error">{log.error_message || "Check succeeded"}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {moreError && <div className="panel-body"><Alert>{moreError}</Alert></div>}
      <div className="pager"><span>{logs.length} shown</span>{cursor && <button type="button" className="button button-small" disabled={busy} onClick={loadMore}>{busy && <Spinner />}Load older</button>}</div>
    </>
  );
}

function GroupTable({ query, onOpen }) {
  const { data: groups, error, reload } = useApi(`/logs/groups?${query}`);
  if (error) return <div className="panel-body"><Alert onRetry={reload}>{error}</Alert></div>;
  if (!groups) return <SkeletonRows count={6} />;
  if (!groups.length) return <EmptyState icon={ScrollText} title="No errors match">Identical failures are grouped here. Without a start date this covers the last 7 days.</EmptyState>;
  return (
    <div className="table-wrap"><table className="table">
      <thead><tr><th>Error</th><th>Level</th><th>HTTP</th><th className="right">Count</th><th className="right">First seen</th><th className="right">Last seen</th></tr></thead>
      <tbody>{groups.map((group) => (
        <tr key={group.latest_log_id} className="clickable" onClick={() => onOpen(group.latest_log_id)}>
          <td><button type="button" className="cell-title" style={{ padding: 0, border: 0, background: "none", textAlign: "left", cursor: "pointer" }}>{group.error_message || labelFor(group.failure_type)}</button><span className="cell-sub">{group.endpoint_name}, {labelFor(group.failure_type)}</span></td>
          <td><SeverityTag severity={group.severity} /></td><td className="mono">{group.status_code || "-"}</td><td className="right">{group.count}</td><td className="right nowrap">{formatDate(group.first_seen)}</td><td className="right nowrap"><Time value={group.last_seen} /></td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}

function MonitoringLogs() {
  const [params, setParams] = useSearchParams();
  const { data: endpoints } = useApi("/endpoints");
  const [search, setSearch] = useState(params.get("q") || "");
  const grouped = params.get("view") === "groups";
  const openId = /^\d+$/.test(params.get("log") || "") ? params.get("log") : null;
  const query = toQuery(params);
  const update = (key, value) => setParams((current) => { if (value) current.set(key, value); else current.delete(key); return current; }, { replace: true });

  useEffect(() => {
    if (search === (params.get("q") || "")) return undefined;
    const timer = setTimeout(() => update("q", search.trim()), 300);
    return () => clearTimeout(timer);
    // Only typing should restart the delay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const select = (key, label, options) => <select className="select" aria-label={label} value={params.get(key) || ""} onChange={(event) => update(key, event.target.value)}>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>;
  const hasFilters = FILTERS.some((key) => params.get(key));
  const table = { query, onOpen: (id) => update("log", String(id)) };
  return (
    <div className="page">
      <PageHeader title="Logs" description="Every check, with its result and error">
        <div className="segmented" role="group" aria-label="View"><button type="button" aria-pressed={!grouped} onClick={() => update("view", "")}>All checks</button><button type="button" aria-pressed={grouped} onClick={() => update("view", "groups")}>Grouped errors</button></div>
      </PageHeader>
      <div className="filters">
        <input className="input search" type="search" aria-label="Search logs" placeholder="Search errors, endpoints or status codes" value={search} onChange={(event) => setSearch(event.target.value)} />
        {select("endpointId", "Endpoint", [["", "All endpoints"], ...(endpoints || []).map((item) => [item.id, item.name])])}
        {select("severity", "Level", [["", "All levels"], ["ERROR", "Error"], ["WARNING", "Warning"], ["INFO", "Info"]])}
        {select("statusCode", "HTTP status", [["", "Any HTTP status"], ["2xx", "2xx"], ["3xx", "3xx"], ["4xx", "4xx"], ["5xx", "5xx"], ["none", "No response"]])}
        <input className="input" type="date" aria-label="From date" value={params.get("from") || ""} max={params.get("to") || undefined} onChange={(event) => update("from", event.target.value)} />
        <input className="input" type="date" aria-label="To date" value={params.get("to") || ""} min={params.get("from") || undefined} onChange={(event) => update("to", event.target.value)} />
        {hasFilters && <button type="button" className="button" onClick={() => { setSearch(""); setParams(grouped ? { view: "groups" } : {}, { replace: true }); }}>Clear filters</button>}
      </div>
      {params.get("incidentId") && <p className="hint" style={{ marginBottom: 12 }}>Showing failures from <Link className="link" to={`/incidents/${params.get("incidentId")}`}>incident {params.get("incidentId")}</Link>.</p>}
      <Panel flush>{grouped ? <GroupTable {...table} /> : <LogTable key={query} {...table} />}</Panel>
      {openId && <LogDrawer key={openId} id={openId} onClose={() => update("log", "")} />}
    </div>
  );
}

export default MonitoringLogs;
