import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Check, Sparkles } from "lucide-react";
import AiGate from "../components/AiGate";
import { IncidentAnalysis } from "../components/AiResult";
import CheckStrip from "../components/CheckStrip";
import { IncidentRows } from "../components/lists";
import { Alert, PageHeader, Panel, SeverityTag, SkeletonRows, Spinner, StatusBadge } from "../components/ui";
import useAiStatus from "../hooks/useAiStatus";
import useApi from "../hooks/useApi";
import API, { AI_REQUEST, errorMessage } from "../services/api";
import { formatDate, formatMs, formatPrecise, incidentDuration, labelFor } from "../services/format";

const EVENT_TONES = { OPENED: "critical", RESOLVED: "good" };

function AnalysisPanel({ incidentId, initial }) {
  const ai = useAiStatus();
  const [analysis, setAnalysis] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const analyze = async () => {
    setBusy(true);
    setError("");
    try { setAnalysis((await API.post(`/ai/incidents/${incidentId}/analyze`, {}, AI_REQUEST)).data); }
    catch (requestError) { setError(errorMessage(requestError)); }
    finally { setBusy(false); }
  };
  const button = <button type="button" className="button button-small" onClick={analyze} disabled={busy}>{busy ? <Spinner /> : <Sparkles size={14} aria-hidden />}{busy ? "Analyzing" : analysis ? "Analyze again" : "Analyze incident"}</button>;
  return (
    <Panel title="AI diagnosis" actions={ai?.available && button}>
      {error && <Alert>{error}</Alert>}
      {analysis ? <IncidentAnalysis analysis={analysis} /> : !error && <AiGate compact><p className="muted">Looks at the checks around the failure, earlier incidents and the error itself, then suggests a cause and what to check. Credentials are never included.</p></AiGate>}
    </Panel>
  );
}

function NotesForm({ incident, onSaved }) {
  const [form, setForm] = useState({ root_cause: incident.root_cause || "", resolution_notes: incident.resolution_notes || "" });
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => { setForm({ ...form, [key]: event.target.value }); setStatus(null); };
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setStatus(null);
    try { await API.patch(`/incidents/${incident.id}`, form); setStatus({ tone: "good", text: "Saved." }); onSaved(); }
    catch (requestError) { setStatus({ tone: "error", text: errorMessage(requestError) }); }
    finally { setBusy(false); }
  };
  return (
    <Panel title="Resolution notes" description="Used to help with similar incidents later">
      <form className="stack" onSubmit={save}>
        <div className="field"><label htmlFor="root-cause">Root cause</label><textarea id="root-cause" className="textarea" value={form.root_cause} onChange={set("root_cause")} /></div>
        <div className="field"><label htmlFor="resolution">What fixed it</label><textarea id="resolution" className="textarea" value={form.resolution_notes} onChange={set("resolution_notes")} /></div>
        {status && <Alert tone={status.tone}>{status.text}</Alert>}
        <div><button type="submit" className="button" disabled={busy}>{busy && <Spinner />}Save notes</button></div>
      </form>
    </Panel>
  );
}

function IncidentDetails() {
  const { id } = useParams();
  const { data, error, reload } = useApi(`/incidents/${id}`, { refreshMs: 60000 });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const back = { to: "/incidents", label: "Incidents" };
  if (!data) return <div className="page"><PageHeader title={`Incident ${id}`} back={back} />{error ? <Alert onRetry={reload}>{error}</Alert> : <Panel flush><SkeletonRows count={7} /></Panel>}</div>;

  const { incident, timeline, checks, similar, analysis } = data;
  const acknowledge = async () => {
    setBusy(true);
    setActionError("");
    try { await API.patch(`/incidents/${id}`, { acknowledged: true }); reload(); }
    catch (requestError) { setActionError(errorMessage(requestError)); }
    finally { setBusy(false); }
  };
  return (
    <div className="page">
      <PageHeader title={incident.title} back={back} description={<>Incident {incident.id} on <Link className="link" to={`/endpoint/${incident.endpoint_id}`}>{incident.endpoint_name}</Link></>}>
        <StatusBadge status={incident.status} /><SeverityTag severity={incident.severity} />
        {incident.status === "ONGOING" && !incident.acknowledged_at && <button type="button" className="button button-primary" onClick={acknowledge} disabled={busy}>{busy ? <Spinner /> : <Check size={15} aria-hidden />}Acknowledge</button>}
      </PageHeader>
      <div className="stack">
        {actionError && <Alert>{actionError}</Alert>}
        <div className="grid-main">
          <div className="stack">
            {incident.error_message && <Panel title="Error"><p className="mono pre-wrap">{incident.error_message}</p></Panel>}
            <AnalysisPanel key={id} incidentId={id} initial={analysis} />
            <Panel title="Checks around the failure" actions={<Link className="link" to={`/logs?incidentId=${id}`}>Failed checks in logs</Link>} flush>
              <div className="panel-body"><CheckStrip large checks={checks.map((check) => ({ status: check.status, ms: check.response_time, at: check.checked_at }))} /></div>
              {checks.length > 0 && <div className="table-wrap" style={{ maxHeight: 320, overflowY: "auto", borderTop: "1px solid var(--border)" }}><table className="table">
                <thead><tr><th>Time</th><th>Status</th><th>HTTP</th><th className="right">Response</th></tr></thead>
                <tbody>{checks.map((check) => <tr key={check.id}><td className="nowrap"><Link className="link" to={`/logs?log=${check.id}`}>{formatPrecise(check.checked_at)}</Link></td><td><StatusBadge status={check.status} /></td><td className="mono">{check.status_code || "-"}</td><td className="right nowrap">{formatMs(check.response_time)}</td></tr>)}</tbody>
              </table></div>}
            </Panel>
            <NotesForm key={`notes-${id}`} incident={incident} onSaved={reload} />
          </div>
          <div className="stack">
            <Panel title="Details"><dl className="facts">
              <dt>Started</dt><dd>{formatDate(incident.started_at)}</dd>
              <dt>Resolved</dt><dd>{incident.resolved_at ? formatDate(incident.resolved_at) : "Closes when a check succeeds"}</dd>
              <dt>Duration</dt><dd>{incidentDuration(incident)}</dd>
              <dt>Failure</dt><dd>{labelFor(incident.failure_type)}</dd>
              <dt>HTTP status</dt><dd className="mono">{incident.status_code || "No response"}</dd>
              <dt>Failed checks</dt><dd>{incident.failed_checks ?? "-"}</dd>
              <dt>Request</dt><dd className="mono">{incident.method} {incident.endpoint_url}</dd>
              {incident.acknowledged_at && <><dt>Acknowledged</dt><dd>{formatDate(incident.acknowledged_at)}</dd></>}
            </dl></Panel>
            <Panel title="Timeline"><ol className="timeline">{timeline.map((event, index) => <li key={index} className={EVENT_TONES[event.type] ? `tone-${EVENT_TONES[event.type]}` : ""}><strong>{labelFor(event.type)}</strong> <time dateTime={new Date(event.at).toISOString()}>{formatPrecise(event.at)}</time><p>{event.message}</p></li>)}</ol></Panel>
            <Panel title="Similar incidents" flush>{similar.length ? <IncidentRows incidents={similar} /> : <p className="panel-body muted">None found in your history.</p>}</Panel>
          </div>
        </div>
      </div>
    </div>
  );
}

export default IncidentDetails;
