import { useState } from "react";

function SecretInput({ id, value, placeholder, onChange, autoComplete = "new-password", label }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="secret-input-wrap">
      <input id={id} type={revealed ? "text" : "password"} autoComplete={autoComplete} aria-label={label} value={value || ""} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
      <button type="button" className="secret-reveal" onClick={() => setRevealed((current) => !current)} aria-label={`${revealed ? "Mask" : "Reveal"} ${label}`} aria-pressed={revealed}>
        {revealed ? "Hide" : "Show"}
      </button>
    </div>
  );
}

function AuthenticationFields({ auth, onChange, savedType }) {
  const update = (key, value) => onChange({ ...auth, [key]: value });
  const isSaved = auth.type === savedType;
  const secretPlaceholder = isSaved ? "Saved credential retained; enter to replace" : "Enter credential";

  const updateHeader = (index, key, value) => {
    const headers = auth.headers.map((header, headerIndex) =>
      headerIndex === index ? { ...header, [key]: value } : header
    );
    update("headers", headers);
  };

  return (
    <>
      <div className="form-field form-field-wide">
        <label htmlFor="endpoint-auth-type">Authentication</label>
        <select
          id="endpoint-auth-type"
          value={auth.type}
          onChange={(event) => onChange({
            type: event.target.value,
            headerName: "x-api-key",
            queryParamName: "api_key",
            value: "",
            username: "",
            password: "",
            headers: [{ name: "", value: "" }],
          })}
        >
          <option value="NONE">No authentication</option>
          <option value="API_KEY_HEADER">API key in request header</option>
          <option value="API_KEY_QUERY">API key in query parameter</option>
          <option value="BEARER">Bearer token</option>
          <option value="BASIC">Basic Authentication</option>
          <option value="CUSTOM_HEADERS">Custom headers</option>
        </select>
        <span className="form-hint">Credentials are encrypted by the backend and are never returned to the browser.</span>
      </div>

      {auth.type === "API_KEY_HEADER" && <>
        <div className="form-field">
          <label htmlFor="auth-header-name">Header name</label>
          <input id="auth-header-name" value={auth.headerName || "x-api-key"} onChange={(event) => update("headerName", event.target.value)} maxLength={100} />
        </div>
        <div className="form-field">
          <label htmlFor="auth-header-value">API key</label>
          <SecretInput id="auth-header-value" value={auth.value} placeholder={secretPlaceholder} onChange={(value) => update("value", value)} label="API key" />
        </div>
      </>}

      {auth.type === "API_KEY_QUERY" && <>
        <div className="form-field">
          <label htmlFor="auth-query-name">Query parameter name</label>
          <input id="auth-query-name" value={auth.queryParamName || "api_key"} onChange={(event) => update("queryParamName", event.target.value)} maxLength={100} />
        </div>
        <div className="form-field">
          <label htmlFor="auth-query-value">API key</label>
          <SecretInput id="auth-query-value" value={auth.value} placeholder={secretPlaceholder} onChange={(value) => update("value", value)} label="API key" />
        </div>
      </>}

      {auth.type === "BEARER" && <div className="form-field form-field-wide">
        <label htmlFor="auth-bearer-value">Bearer token</label>
        <SecretInput id="auth-bearer-value" value={auth.value} placeholder={secretPlaceholder} onChange={(value) => update("value", value)} label="Bearer token" />
      </div>}

      {auth.type === "BASIC" && <>
        <div className="form-field">
          <label htmlFor="auth-basic-username">Username</label>
          <SecretInput id="auth-basic-username" value={auth.username} placeholder={secretPlaceholder} onChange={(value) => update("username", value)} autoComplete="off" label="username" />
        </div>
        <div className="form-field">
          <label htmlFor="auth-basic-password">Password</label>
          <SecretInput id="auth-basic-password" value={auth.password} placeholder={secretPlaceholder} onChange={(value) => update("password", value)} label="password" />
        </div>
      </>}

      {auth.type === "CUSTOM_HEADERS" && <div className="form-field form-field-wide custom-header-list">
        <label>Custom headers</label>
        {auth.headers.map((header, index) => (
          <div className="custom-header-row" key={`header-${index}`}>
            <input aria-label={`Custom header ${index + 1} name`} placeholder="Header name" value={header.name || ""} onChange={(event) => updateHeader(index, "name", event.target.value)} />
            <SecretInput id={`custom-header-${index}-value`} value={header.value} placeholder={isSaved && header.name ? "Saved value retained; enter to replace" : "Header value"} onChange={(value) => updateHeader(index, "value", value)} label={`custom header ${index + 1} value`} />
            <button type="button" className="button button-secondary button-small" onClick={() => update("headers", auth.headers.filter((_, headerIndex) => headerIndex !== index))} aria-label={`Remove custom header ${index + 1}`}>Remove</button>
          </div>
        ))}
        <button type="button" className="button button-secondary button-small custom-header-add" onClick={() => update("headers", [...auth.headers, { name: "", value: "" }])}>Add header</button>
      </div>}
    </>
  );
}

export default AuthenticationFields;
