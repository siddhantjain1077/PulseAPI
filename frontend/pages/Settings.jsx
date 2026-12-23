import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert, PageHeader, Panel, SkeletonRows, Spinner, Switch } from "../components/ui";
import useAiStatus from "../hooks/useAiStatus";
import useApi from "../hooks/useApi";
import API, { errorMessage } from "../services/api";
import { formatDate } from "../services/format";
import { getUser } from "../services/session";
import { setTheme, useTheme } from "../services/theme";

function Setting({ title, description, children }) {
  return <div className="setting"><div style={{ minWidth: 0 }}><h3>{title}</h3>{description && <p>{description}</p>}</div>{children}</div>;
}

function NameForm({ initial, save }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const submit = async (event) => { event.preventDefault(); setBusy(true); await save({ name: name.trim() }); setBusy(false); };
  return <form className="input-group" onSubmit={submit}><input className="input" aria-label="Name" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /><button type="submit" className="button" style={{ height: 34 }} disabled={busy || !name.trim() || name.trim() === initial}>{busy && <Spinner />}Save</button></form>;
}

function Settings() {
  const theme = useTheme();
  const ai = useAiStatus();
  const { data: account, error, reload, setData } = useApi("/account");
  const [status, setStatus] = useState(null);
  const user = getUser();
  const save = async (changes) => {
    setStatus(null);
    try {
      const { data } = await API.patch("/account", changes);
      setData({ ...account, ...data });
      if (changes.name) localStorage.setItem("user", JSON.stringify({ ...user, name: data.name }));
      setStatus({ tone: "good", text: "Saved." });
    } catch (requestError) { setStatus({ tone: "error", text: errorMessage(requestError) }); }
  };

  return (
    <div className="page page-narrow">
      <PageHeader title="Settings" />
      <div className="stack">
        {error && <Alert onRetry={reload}>{error}</Alert>}
        {status && <Alert tone={status.tone}>{status.text}</Alert>}
        <Panel title="Appearance" flush>
          <Setting title="Theme" description="Saved on this device"><div className="segmented" role="group" aria-label="Theme">{["dark", "light"].map((item) => <button type="button" key={item} aria-pressed={theme === item} onClick={() => setTheme(item)}>{item === "dark" ? "Dark" : "Light"}</button>)}</div></Setting>
        </Panel>
        {!account && !error && <Panel flush><SkeletonRows /></Panel>}
        {account && <>
          <Panel title="Account" flush>
            <Setting title="Name"><NameForm key={account.name} initial={account.name} save={save} /></Setting>
            <Setting title="Email"><span className="truncate">{account.email}</span></Setting>
            <Setting title="Member since"><span>{formatDate(account.created_at)}</span></Setting>
          </Panel>
          <Panel title="Alerts and sharing" flush>
            <Setting title="Email alerts" description={account.email_configured ? "Get an email when an incident opens or closes" : "Email is not set up on this server, so nothing is sent yet"}><Switch label="Email alerts" checked={account.email_alerts} onChange={(next) => save({ email_alerts: next })} /></Setting>
            <Setting title="Public status page" description={<>Anyone with the link can see endpoint names and status, but not URLs. {account.public_status_enabled && user?.id && <Link className="link" to={`/status/${user.id}`} target="_blank" rel="noreferrer">Open status page</Link>}</>}><Switch label="Public status page" checked={account.public_status_enabled} onChange={(next) => save({ public_status_enabled: next })} /></Setting>
          </Panel>
        </>}
        {ai && <Panel title="AI" flush>
          <Setting title="Status" description={ai.available ? "Credentials and secrets are removed before anything is sent to the AI provider" : "Whoever runs the backend can turn it on by setting ANTHROPIC_API_KEY"}><span>{ai.available ? "On" : "Not set up"}</span></Setting>
          {ai.available && <><Setting title="Model"><span className="mono">{ai.model}</span></Setting><Setting title="Requests today"><span className="num">{ai.usedToday} of {ai.dailyLimit}</span></Setting><Setting title="Last 30 days"><span className="num">{ai.last30Days.requests} requests, {(Number(ai.last30Days.inputTokens) + Number(ai.last30Days.outputTokens)).toLocaleString()} tokens</span></Setting></>}
        </Panel>}
      </div>
    </div>
  );
}

export default Settings;
