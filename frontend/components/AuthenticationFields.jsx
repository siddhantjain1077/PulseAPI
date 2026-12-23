import { useState } from "react";
import { Eye, EyeOff, Plus, X } from "lucide-react";

function SecretInput({ id, value, placeholder, onChange, autoComplete = "new-password", label }) {
  const [revealed, setRevealed] = useState(false);
  const Icon = revealed ? EyeOff : Eye;
  return (
    <div className="input-group">
      <input className="input" id={id} type={revealed ? "text" : "password"} autoComplete={autoComplete} aria-label={label} value={value || ""} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
      <button type="button" className="icon-button" onClick={() => setRevealed((current) => !current)} aria-label={`${revealed ? "Hide" : "Show"} ${label}`} aria-pressed={revealed}><Icon size={16} /></button>
    </div>
  );
}

function AuthenticationFields({ auth, onChange, savedType }) {
  const update = (key, value) => onChange({ ...auth, [key]: value });
  const isSaved = auth.type === savedType;
  const placeholder = isSaved ? "Saved. Enter a new value to replace it" : "Enter credential";
  const updateHeader = (index, key, value) =>
    update("headers", auth.headers.map((header, position) => (position === index ? { ...header, [key]: value } : header)));

  return (
    <>
      <div className="field wide">
        <label htmlFor="endpoint-auth-type">Authentication</label>
        <select
          id="endpoint-auth-type" className="select" value={auth.type}
          onChange={(event) => onChange({ type: event.target.value, headerName: "x-api-key", queryParamName: "api_key", value: "", username: "", password: "", headers: [{ name: "", value: "" }] })}
        >
          <option value="NONE">No authentication</option>
          <option value="API_KEY_HEADER">API key in a header</option>
          <option value="API_KEY_QUERY">API key in the query string</option>
          <option value="BEARER">Bearer token</option>
          <option value="BASIC">Basic authentication</option>
          <option value="CUSTOM_HEADERS">Custom headers</option>
        </select>
        <span className="hint">Credentials are encrypted on the server and never sent back to the browser.</span>
      </div>

      {auth.type === "API_KEY_HEADER" && <>
        <div className="field"><label htmlFor="auth-header-name">Header name</label><input className="input" id="auth-header-name" value={auth.headerName || "x-api-key"} onChange={(event) => update("headerName", event.target.value)} maxLength={100} /></div>
        <div className="field"><label htmlFor="auth-header-value">API key</label><SecretInput id="auth-header-value" value={auth.value} placeholder={placeholder} onChange={(value) => update("value", value)} label="API key" /></div>
      </>}
      {auth.type === "API_KEY_QUERY" && <>
        <div className="field"><label htmlFor="auth-query-name">Query parameter name</label><input className="input" id="auth-query-name" value={auth.queryParamName || "api_key"} onChange={(event) => update("queryParamName", event.target.value)} maxLength={100} /></div>
        <div className="field"><label htmlFor="auth-query-value">API key</label><SecretInput id="auth-query-value" value={auth.value} placeholder={placeholder} onChange={(value) => update("value", value)} label="API key" /></div>
      </>}
      {auth.type === "BEARER" && <div className="field wide"><label htmlFor="auth-bearer-value">Bearer token</label><SecretInput id="auth-bearer-value" value={auth.value} placeholder={placeholder} onChange={(value) => update("value", value)} label="Bearer token" /></div>}
      {auth.type === "BASIC" && <>
        <div className="field"><label htmlFor="auth-basic-username">Username</label><SecretInput id="auth-basic-username" value={auth.username} placeholder={placeholder} onChange={(value) => update("username", value)} autoComplete="off" label="Username" /></div>
        <div className="field"><label htmlFor="auth-basic-password">Password</label><SecretInput id="auth-basic-password" value={auth.password} placeholder={placeholder} onChange={(value) => update("password", value)} label="Password" /></div>
      </>}
      {auth.type === "CUSTOM_HEADERS" && (
        <div className="field wide">
          <span className="field-label">Secret headers</span>
          {auth.headers.map((header, index) => (
            <div className="input-group" key={index}>
              <input className="input" aria-label={`Secret header ${index + 1} name`} placeholder="Header name" value={header.name || ""} onChange={(event) => updateHeader(index, "name", event.target.value)} />
              <SecretInput id={`custom-header-${index}-value`} value={header.value} placeholder={isSaved && header.name ? "Saved" : "Value"} onChange={(value) => updateHeader(index, "value", value)} label={`Secret header ${index + 1} value`} />
              <button type="button" className="icon-button" onClick={() => update("headers", auth.headers.filter((_, position) => position !== index))} aria-label={`Remove secret header ${index + 1}`}><X size={16} /></button>
            </div>
          ))}
          <div><button type="button" className="button button-small" onClick={() => update("headers", [...auth.headers, { name: "", value: "" }])}><Plus size={14} aria-hidden />Add header</button></div>
        </div>
      )}
    </>
  );
}

export default AuthenticationFields;
