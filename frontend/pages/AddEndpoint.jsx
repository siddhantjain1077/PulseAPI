import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Plus, X } from "lucide-react";
import AuthenticationFields from "../components/AuthenticationFields";
import { Alert, PageHeader, Panel, SkeletonRows, Spinner, Switch } from "../components/ui";
import API, { errorMessage } from "../services/api";

const emptyAuth = () => ({ type: "NONE", headerName: "x-api-key", queryParamName: "api_key", value: "", username: "", password: "", headers: [{ name: "", value: "" }] });
const INTERVALS = [[60, "Every minute"], [300, "Every 5 minutes"], [600, "Every 10 minutes"], [900, "Every 15 minutes"], [1800, "Every 30 minutes"], [3600, "Every hour"]];
const DEFAULTS = { name: "", url: "", method: "GET", category: "General", check_interval_seconds: 300, timeout_ms: 10000, latency_threshold_ms: "", request_body: "", monitoring_enabled: true };

function EndpointForm({ id, initial }) {
  const navigate = useNavigate();
  const isEditing = Boolean(id);
  const [form, setForm] = useState(() => (initial ? {
    ...Object.fromEntries(Object.keys(DEFAULTS).map((key) => [key, initial[key] ?? DEFAULTS[key]])),
  } : DEFAULTS));
  const [headers, setHeaders] = useState(() => Object.entries(initial?.request_headers || {}).map(([name, value]) => ({ name, value })));
  const [auth, setAuth] = useState(() => (initial ? {
    ...emptyAuth(),
    type: initial.auth_type || "NONE",
    headerName: initial.auth_config?.headerName || "x-api-key",
    queryParamName: initial.auth_config?.queryParamName || "api_key",
    headers: initial.auth_config?.headers?.map(({ name }) => ({ name, value: "" })) || [{ name: "", value: "" }],
  } : emptyAuth()));
  const [message, setMessage] = useState("");
  const [testResult, setTestResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const cancelTo = isEditing ? `/endpoint/${id}` : "/endpoints";
  const writes = ["POST", "PUT", "PATCH", "DELETE"].includes(form.method);

  const set = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (key === "method" || key === "url") setTestResult(null);
  };
  const field = (key) => ({ id: `endpoint-${key}`, name: key, value: form[key], onChange: (event) => set(key, event.target.value) });
  const updateHeader = (index, key, value) => setHeaders(headers.map((header, position) => (position === index ? { ...header, [key]: value } : header)));

  const testAuthentication = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const { data } = await API.post("/endpoints/test-auth", { url: form.url, method: form.method, auth, ...(isEditing ? { endpointId: Number(id) } : {}) });
      setTestResult(data);
    } catch (error) {
      setTestResult({ success: false, message: errorMessage(error, "The authentication test could not be completed.") });
    } finally {
      setTesting(false);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    setMessage("");
    setSaving(true);
    const payload = {
      ...form,
      check_interval_seconds: Number(form.check_interval_seconds),
      timeout_ms: Number(form.timeout_ms),
      latency_threshold_ms: form.latency_threshold_ms === "" ? null : Number(form.latency_threshold_ms),
      request_headers: Object.fromEntries(headers.filter(({ name }) => name.trim()).map(({ name, value }) => [name.trim(), value])),
      request_body: writes ? form.request_body || null : null,
      auth,
    };
    try {
      if (isEditing) await API.put(`/endpoints/${id}`, payload);
      else await API.post("/endpoints", payload);
      navigate(cancelTo);
    } catch (error) {
      setMessage(errorMessage(error, "The endpoint could not be saved."));
      setSaving(false);
    }
  };

  return (
    <form className="stack" onSubmit={save}>
      <Panel title="Endpoint">
        <div className="form">
          <div className="field"><label htmlFor="endpoint-name">Name</label><input className="input" {...field("name")} placeholder="Payments API" required maxLength={100} /></div>
          <div className="field"><label htmlFor="endpoint-category">Category</label><input className="input" {...field("category")} maxLength={100} /></div>
          <div className="field wide"><label htmlFor="endpoint-url">URL</label><input className="input mono" type="url" {...field("url")} placeholder="https://api.example.com/health" required maxLength={500} /></div>
          <div className="field"><label htmlFor="endpoint-method">Method</label><select className="select" {...field("method")}>{["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].map((method) => <option key={method}>{method}</option>)}</select></div>
          {writes && <div className="wide"><Alert tone="info">Every scheduled check sends a real {form.method} request. Use an endpoint where repeating it is safe.</Alert></div>}
        </div>
      </Panel>
      <Panel title="Authentication">
        <div className="form">
          <AuthenticationFields auth={auth} onChange={(next) => { setAuth(next); setTestResult(null); }} savedType={initial?.auth_type || "NONE"} />
          {auth.type !== "NONE" && (
            <div className="field wide">
              <div><button type="button" className="button" onClick={testAuthentication} disabled={testing || saving || !form.url}>{testing && <Spinner />}{testing ? "Testing" : "Test authentication"}</button></div>
              <span className="hint">Sends one request over HTTPS. A 2xx response confirms this request, not every permission.</span>
            </div>
          )}
          {testResult && <div className="wide"><Alert tone={testResult.success ? "good" : "error"}>{testResult.message}{testResult.statusCode ? ` (HTTP ${testResult.statusCode})` : ""}{testResult.advisory ? ` ${testResult.advisory}` : ""}</Alert></div>}
        </div>
      </Panel>
      <Panel title="Monitoring">
        <div className="form">
          <div className="field"><label htmlFor="endpoint-check_interval_seconds">Check interval</label><select className="select" {...field("check_interval_seconds")}>{INTERVALS.map(([seconds, label]) => <option key={seconds} value={seconds}>{label}</option>)}</select></div>
          <div className="field"><label htmlFor="endpoint-timeout_ms">Timeout (ms)</label><input className="input" type="number" min={1000} max={30000} step={1} required {...field("timeout_ms")} /></div>
          <div className="field"><label htmlFor="endpoint-latency_threshold_ms">Slow response limit (ms)</label><input className="input" type="number" min={1} max={30000} placeholder="None" {...field("latency_threshold_ms")} /><span className="hint">Optional. Slower responses are flagged as unusual.</span></div>
          <div className="field"><span className="field-label">Scheduled checks</span><span className="actions" style={{ height: 34 }}><Switch label="Scheduled checks" checked={form.monitoring_enabled} onChange={(next) => set("monitoring_enabled", next)} />{form.monitoring_enabled ? "On" : "Paused"}</span></div>
        </div>
      </Panel>
      <Panel title="Request settings" description="Optional">
        <div className="form">
          <div className="field wide">
            <span className="field-label">Headers</span>
            {headers.map((header, index) => (
              <div className="input-group" key={index}>
                <input className="input mono" aria-label={`Header ${index + 1} name`} placeholder="Accept" value={header.name} onChange={(event) => updateHeader(index, "name", event.target.value)} />
                <input className="input mono" aria-label={`Header ${index + 1} value`} placeholder="application/json" value={header.value} onChange={(event) => updateHeader(index, "value", event.target.value)} />
                <button type="button" className="icon-button" aria-label={`Remove header ${index + 1}`} onClick={() => setHeaders(headers.filter((_, position) => position !== index))}><X size={16} /></button>
              </div>
            ))}
            <div><button type="button" className="button button-small" onClick={() => setHeaders([...headers, { name: "", value: "" }])}><Plus size={14} aria-hidden />Add header</button></div>
            <span className="hint">These are stored as plain text. Put tokens and keys under Authentication.</span>
          </div>
          {writes && <div className="field wide"><label htmlFor="endpoint-request_body">Request body</label><textarea className="textarea mono" spellCheck={false} maxLength={10000} {...field("request_body")} /></div>}
        </div>
      </Panel>
      {message && <Alert>{message}</Alert>}
      <div className="dialog-actions">
        <Link className="button" to={cancelTo}>Cancel</Link>
        <button type="submit" className="button button-primary" disabled={saving}>{saving && <Spinner />}{isEditing ? "Save changes" : "Add endpoint"}</button>
      </div>
    </form>
  );
}

function AddEndpoint() {
  const { id } = useParams();
  const [state, setState] = useState({ endpoint: null, error: "" });
  // Loaded once, not polled, so a refresh can never overwrite what is being typed.
  useEffect(() => {
    if (!id) return undefined;
    let active = true;
    API.get(`/endpoints/${id}`)
      .then(({ data }) => { if (active) setState({ endpoint: data, error: "" }); })
      .catch((error) => { if (active) setState({ endpoint: null, error: errorMessage(error) }); });
    return () => { active = false; };
  }, [id]);

  return (
    <div className="page page-narrow">
      <PageHeader title={id ? "Edit endpoint" : "Add endpoint"} back={id ? { to: `/endpoint/${id}`, label: state.endpoint?.name || "Endpoint" } : { to: "/endpoints", label: "API Endpoints" }} />
      {state.error && <Alert>{state.error}</Alert>}
      {id && !state.endpoint && !state.error && <Panel flush><SkeletonRows count={6} /></Panel>}
      {(!id || state.endpoint) && <EndpointForm key={id || "new"} id={id} initial={state.endpoint} />}
    </div>
  );
}

export default AddEndpoint;
