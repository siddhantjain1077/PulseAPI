import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, Pause, Pencil, Play, RefreshCw, Trash2 } from "lucide-react";
import CheckStrip from "../components/CheckStrip";
import { ErrorRateChart, LatencyChart } from "../components/charts";
import { AnomalyRows, ErrorTable, IncidentRows } from "../components/lists";
import { Alert, ConfirmDialog, EmptyState, PageHeader, Panel, RangePicker, SkeletonRows, Spinner, Stats, StatusBadge, Time } from "../components/ui";
import useApi from "../hooks/useApi";
import useRange from "../hooks/useRange";
import API, { errorMessage } from "../services/api";
import { formatDate, formatMs, formatPercent, RANGE_LABELS } from "../services/format";

const AUTH = { NONE: "None", API_KEY_HEADER: "API key in a header", API_KEY_QUERY: "API key in the query string", BEARER: "Bearer token", BASIC: "Basic", CUSTOM_HEADERS: "Custom headers" };

function EndpointDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [range, setRange] = useRange();
  const { data: endpoint, error, setData, reload } = useApi(`/endpoints/${id}`, { refreshMs: 60000 });
  const { data: logs, reload: reloadLogs } = useApi(`/endpoints/${id}/logs`, { refreshMs: 60000 });
  const { data: analytics, error: analyticsError, loading, reload: reloadAnalytics } = useApi(`/analytics/endpoints/${id}?range=${range}`, { refreshMs: 60000 });
  const [busy, setBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const [confirming, setConfirming] = useState(false);

  const act = async (name, request) => {
    setBusy(name);
    setActionError("");
    try {
      const { data } = await request();
      setData({ ...endpoint, ...(data.endpoint || data) });
      reloadLogs();
      reloadAnalytics();
    } catch (requestError) {
      setActionError(errorMessage(requestError));
    } finally {
      setBusy("");
    }
  };
  const remove = async () => {
    setBusy("delete");
    setActionError("");
    try {
      await API.delete(`/endpoints/${id}`);
      navigate("/endpoints");
    } catch (requestError) {
      setActionError(errorMessage(requestError));
      setBusy("");
    }
  };

  if (!endpoint) {
    return (
      <div className="page">
        <PageHeader title="Endpoint" back={{ to: "/endpoints", label: "API Endpoints" }} />
        {error ? <Alert onRetry={reload}>{error}</Alert> : <Panel flush><SkeletonRows count={6} /></Panel>}
      </div>
    );
  }

  const { current, series, incidents, anomalies, errors } = analytics || {};
  const strip = logs && [...logs].slice(0, 60).reverse().map((log) => ({ status: log.status, ms: log.response_time, at: log.checked_at }));
  return (
    <div className="page">
      <PageHeader title={endpoint.name} description={<span className="mono">{endpoint.method} {endpoint.url}</span>} back={{ to: "/endpoints", label: "API Endpoints" }}>
        <button type="button" className="button" disabled={Boolean(busy)} onClick={() => act("toggle", () => API.put(`/endpoints/${id}`, { monitoring_enabled: !endpoint.monitoring_enabled }))}>{endpoint.monitoring_enabled ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}{endpoint.monitoring_enabled ? "Pause" : "Resume"}</button>
        <Link className="button" to={`/endpoint/${id}/edit`}><Pencil size={15} aria-hidden />Edit</Link>
        <button type="button" className="button" onClick={() => { setActionError(""); setConfirming(true); }}><Trash2 size={15} aria-hidden />Delete</button>
        <button type="button" className="button button-primary" disabled={Boolean(busy)} onClick={() => act("check", () => API.post(`/endpoints/${id}/check-now`))}>{busy === "check" ? <Spinner /> : <RefreshCw size={15} aria-hidden />}{busy === "check" ? "Checking" : "Check now"}</button>
      </PageHeader>
      <div className="stack">
        {actionError && !confirming && <Alert>{actionError}</Alert>}
        {endpoint.auth_test_status === "UNREADABLE" && <Alert>The saved credentials can no longer be decrypted, so checks cannot sign in. Edit the endpoint and enter them again.</Alert>}
        <Panel title="Recent checks" description="Oldest to newest. Taller bars took longer." actions={<><StatusBadge status={endpoint.monitoring_enabled ? endpoint.status : "PAUSED"} /><Time value={endpoint.last_checked_at} /></>}>
          <CheckStrip checks={strip} large />
        </Panel>
        <div className="actions" style={{ justifyContent: "space-between" }}><h2>Performance, {RANGE_LABELS[range]}</h2><RangePicker value={range} onChange={setRange} /></div>
        {analyticsError && <Alert onRetry={reloadAnalytics}>{analyticsError}</Alert>}
        <Stats loading={loading} items={[
          { label: "Uptime", value: formatPercent(current?.uptime) },
          { label: "Average response", value: formatMs(current?.avgResponseMs) },
          { label: "95th percentile", value: formatMs(current?.p95ResponseMs) },
          { label: "Error rate", value: formatPercent(current?.errorRate) },
          { label: "Checks run", value: current?.checks?.toLocaleString(), note: current && `${current.failures} failed` },
        ]} />
        <div className="grid-2"><LatencyChart data={series} range={range} loading={loading} /><ErrorRateChart data={series} range={range} loading={loading} /></div>
        <div className="grid-main">
          <div className="stack">
            <Panel title="Incidents" flush>{!analytics ? <SkeletonRows count={3} /> : incidents.length ? <IncidentRows incidents={incidents} showEndpoint={false} /> : <EmptyState icon={CheckCircle2} title="No incidents">Nothing failed in this period.</EmptyState>}</Panel>
            {anomalies?.length > 0 && <Panel title="Unusual behaviour" description="Compared with this endpoint's own history" flush><AnomalyRows anomalies={anomalies} showEndpoint={false} /></Panel>}
            {errors?.length > 0 && <Panel title="Failures by type" flush><ErrorTable errors={errors} /></Panel>}
            <Panel title="Check history" actions={<Link className="link" to={`/logs?endpointId=${id}`}>Open in logs</Link>} flush>
              {!logs ? <SkeletonRows /> : !logs.length ? <EmptyState title="No checks yet">Run a check now or wait for the next scheduled one.</EmptyState> : (
                <div className="table-wrap"><table className="table">
                  <thead><tr><th>Status</th><th>HTTP</th><th className="right">Response</th><th>Error</th><th className="right">Checked</th></tr></thead>
                  <tbody>{logs.slice(0, 15).map((log) => (
                    <tr key={log.id}><td><StatusBadge status={log.status} /></td><td className="mono">{log.status_code || "-"}</td><td className="right nowrap">{formatMs(log.response_time)}</td><td className="cell-error">{log.error_message || "-"}</td><td className="right nowrap">{formatDate(log.checked_at)}</td></tr>
                  ))}</tbody>
                </table></div>
              )}
            </Panel>
          </div>
          <Panel title="Configuration">
            <dl className="facts">
              <dt>Category</dt><dd>{endpoint.category || "General"}</dd>
              <dt>Interval</dt><dd>{endpoint.check_interval_seconds / 60} min</dd>
              <dt>Timeout</dt><dd>{formatMs(endpoint.timeout_ms)}</dd>
              <dt>Slow limit</dt><dd>{endpoint.latency_threshold_ms ? formatMs(endpoint.latency_threshold_ms) : "None"}</dd>
              <dt>Authentication</dt><dd>{AUTH[endpoint.auth_type] || "None"}</dd>
              <dt>Headers</dt><dd className="mono">{Object.keys(endpoint.request_headers || {}).join(", ") || "None"}</dd>
              <dt>All-time uptime</dt><dd>{formatPercent(endpoint.uptime_percentage)}</dd>
              <dt>Added</dt><dd>{formatDate(endpoint.created_at)}</dd>
            </dl>
          </Panel>
        </div>
      </div>
      {confirming && <ConfirmDialog title={`Delete ${endpoint.name}?`} confirmLabel="Delete endpoint" busy={busy === "delete"} error={actionError} onConfirm={remove} onClose={() => { setConfirming(false); setActionError(""); }}>This also deletes its check history and incidents. It cannot be undone. To keep the history, pause monitoring instead.</ConfirmDialog>}
    </div>
  );
}

export default EndpointDetails;
