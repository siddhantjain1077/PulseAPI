import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, KeyRound, Plus, RotateCw, Trash2 } from "lucide-react";
import { Alert, ConfirmDialog, Dialog, EmptyState, PageHeader, Panel, SkeletonRows, Spinner, Time } from "../components/ui";
import useApi from "../hooks/useApi";
import API, { errorMessage } from "../services/api";
import { formatDate } from "../services/format";

const AUTH = { API_KEY_HEADER: "API key in a header", API_KEY_QUERY: "API key in the query string", BEARER: "Bearer token", BASIC: "Basic", CUSTOM_HEADERS: "Custom headers" };
const TESTS = { NOT_TESTED: "Not tested", SUCCESS: "Accepted", UNAVAILABLE: "Endpoint could not be reached", HTTP_ERROR: "Endpoint returned an error", UNREADABLE: "Must be entered again" };

const stateOf = (key) => (key.revoked_at ? "Revoked" : key.expires_at && new Date(key.expires_at) <= new Date() ? "Expired" : "Active");

function CreateKeyDialog({ onCreated, onClose }) {
  const [name, setName] = useState("");
  const [days, setDays] = useState("90");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      onCreated((await API.post("/account/keys", { name, expiresInDays: days ? Number(days) : null })).data);
    } catch (requestError) {
      setError(errorMessage(requestError));
      setBusy(false);
    }
  };
  return (
    <Dialog onClose={onClose} label="Create access key">
      <form className="dialog-body" onSubmit={submit}>
        <h2>Create access key</h2>
        <div className="field"><label htmlFor="key-name">Name</label><input className="input" id="key-name" autoFocus required maxLength={100} placeholder="Deploy script" value={name} onChange={(event) => setName(event.target.value)} /></div>
        <div className="field"><label htmlFor="key-expiry">Expires</label><select className="select" id="key-expiry" value={days} onChange={(event) => setDays(event.target.value)}><option value="30">In 30 days</option><option value="90">In 90 days</option><option value="365">In 1 year</option><option value="">Never</option></select></div>
        {error && <Alert>{error}</Alert>}
        <div className="dialog-actions"><button type="button" className="button" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={busy}>{busy && <Spinner />}Create key</button></div>
      </form>
    </Dialog>
  );
}

function NewKeyDialog({ created, onClose }) {
  const [copied, setCopied] = useState("");
  const copy = async () => {
    try { await navigator.clipboard.writeText(created.key); setCopied("Copied"); }
    catch { setCopied("Copy failed. Select the key and copy it yourself."); }
  };
  return (
    <Dialog onClose={onClose} label="New access key" className="dialog dialog-wide">
      <div className="dialog-body">
        <h2>Copy your key now</h2>
        <p>PulseAPI stores only a fingerprint of it, so it cannot be shown again.</p>
        <div className="input-group"><input className="input mono" readOnly aria-label="New access key" value={created.key} onFocus={(event) => event.target.select()} /><button type="button" className="button" style={{ height: 34 }} onClick={copy}>{copied === "Copied" ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}Copy</button></div>
        <span className="hint" role="status">{copied}</span>
        <div className="dialog-actions"><button type="button" className="button button-primary" onClick={onClose}>Done</button></div>
      </div>
    </Dialog>
  );
}

function ApiKeys() {
  const { data: keys, error, reload } = useApi("/account/keys");
  const { data: endpoints } = useApi("/endpoints");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const credentials = endpoints?.filter((endpoint) => endpoint.has_authentication || (endpoint.auth_type && endpoint.auth_type !== "NONE"));

  const runConfirmed = async () => {
    setBusy(true);
    setActionError("");
    try {
      if (confirm.action === "rotate") setCreated((await API.post(`/account/keys/${confirm.key.id}/rotate`)).data);
      else await API.delete(`/account/keys/${confirm.key.id}`);
      setConfirm(null);
      reload();
    } catch (requestError) {
      setActionError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader title="API Keys" description="Keys that read your PulseAPI data, and the credentials PulseAPI uses to check your endpoints">
        <button type="button" className="button button-primary" onClick={() => setCreating(true)}><Plus size={15} aria-hidden />Create key</button>
      </PageHeader>
      <div className="stack">
        <Panel title="Access keys" description={<>Read-only. Send as <span className="mono">Authorization: Bearer pulse_…</span></>} flush>
          {error && <div className="panel-body"><Alert onRetry={reload}>{error}</Alert></div>}
          {!keys && !error && <SkeletonRows count={3} />}
          {keys?.length === 0 && <EmptyState icon={KeyRound} title="No access keys">Create one to read endpoints, logs, incidents and reports from a script or another tool.</EmptyState>}
          {keys?.length > 0 && (
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Name</th><th>Key</th><th>State</th><th>Created</th><th>Last used</th><th>Expires</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{keys.map((key) => {
                const state = stateOf(key);
                return (
                  <tr key={key.id}>
                    <td className="cell-title">{key.name}</td><td className="mono nowrap">{key.key_prefix}…</td><td>{state}</td>
                    <td className="nowrap"><Time value={key.created_at} /></td><td className="nowrap"><Time value={key.last_used_at} /></td><td className="nowrap">{key.expires_at ? formatDate(key.expires_at) : "Never"}</td>
                    <td className="right nowrap">
                      {state === "Active" && <button type="button" className="icon-button" title="Rotate" aria-label={`Rotate ${key.name}`} onClick={() => { setActionError(""); setConfirm({ action: "rotate", key }); }}><RotateCw size={15} /></button>}
                      {state !== "Revoked" && <button type="button" className="icon-button" title="Revoke" aria-label={`Revoke ${key.name}`} onClick={() => { setActionError(""); setConfirm({ action: "revoke", key }); }}><Trash2 size={15} /></button>}
                    </td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        </Panel>
        <Panel title="Endpoint credentials" description="Encrypted on the server. Their values are never shown." flush>
          {!credentials ? <SkeletonRows count={2} /> : !credentials.length ? <EmptyState title="No saved credentials">Endpoints that need authentication are listed here.</EmptyState> : (
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Endpoint</th><th>Type</th><th>Last result</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{credentials.map((endpoint) => (
                <tr key={endpoint.id}>
                  <td><Link className="cell-title" to={`/endpoint/${endpoint.id}`}>{endpoint.name}</Link></td><td>{AUTH[endpoint.auth_type]}</td>
                  <td>{TESTS[endpoint.auth_test_status || "NOT_TESTED"] || "Rejected"}{endpoint.auth_tested_at && <span className="cell-sub">{formatDate(endpoint.auth_tested_at)}</span>}</td>
                  <td className="right"><Link className="button button-small" to={`/endpoint/${endpoint.id}/edit`}>Replace</Link></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </Panel>
      </div>
      {creating && <CreateKeyDialog onClose={() => setCreating(false)} onCreated={(key) => { setCreating(false); setCreated(key); reload(); }} />}
      {created && <NewKeyDialog created={created} onClose={() => setCreated(null)} />}
      {confirm && (
        <ConfirmDialog title={`${confirm.action === "rotate" ? "Rotate" : "Revoke"} ${confirm.key.name}?`} confirmLabel={confirm.action === "rotate" ? "Rotate key" : "Revoke key"} busy={busy} error={actionError} onConfirm={runConfirmed} onClose={() => setConfirm(null)}>
          {confirm.action === "rotate" ? "You get a new key and the current one stops working straight away." : "Anything using this key loses access straight away. It cannot be undone."}
        </ConfirmDialog>
      )}
    </div>
  );
}

export default ApiKeys;
