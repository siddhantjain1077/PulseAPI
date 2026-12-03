import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import Icon from "../components/Icon";
import AuthenticationFields from "../components/AuthenticationFields";
import API from "../services/api";

const emptyAuth = () => ({
  type: "NONE",
  headerName: "x-api-key",
  queryParamName: "api_key",
  value: "",
  username: "",
  password: "",
  headers: [{ name: "", value: "" }],
});

function AddEndpoint() {
  const navigate = useNavigate();
  const { id } = useParams();
  const isEditing = Boolean(id);
  const [formData, setFormData] = useState({ name: "", url: "", method: "GET", category: "General" });
  const [auth, setAuth] = useState(emptyAuth);
  const [savedAuthType, setSavedAuthType] = useState("NONE");
  const [loading, setLoading] = useState(isEditing);
  const [message, setMessage] = useState("");
  const [testResult, setTestResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (!isEditing) return undefined;
    let active = true;
    API.get(`/endpoints/${id}`).then(({ data }) => {
      if (!active) return;
      setFormData({ name: data.name, url: data.url, method: data.method || "GET", category: data.category || "General" });
      setSavedAuthType(data.auth_type || "NONE");
      setAuth({
        ...emptyAuth(),
        type: data.auth_type || "NONE",
        headerName: data.auth_config?.headerName || "x-api-key",
        queryParamName: data.auth_config?.queryParamName || "api_key",
        headers: data.auth_config?.headers?.map(({ name }) => ({ name, value: "" })) || [{ name: "", value: "" }],
      });
    }).catch((error) => {
      if (active) setMessage(error.response?.data?.message || "Endpoint settings could not be loaded.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [id, isEditing]);

  const handleChange = (event) => {
    setFormData((current) => ({ ...current, [event.target.name]: event.target.value }));
    if (event.target.name === "method") setTestResult(null);
  };

  const handleAuthChange = (next) => {
    setAuth(next);
    setTestResult(null);
    setMessage("");
  };

  const handleTestAuthentication = async () => {
    setTesting(true);
    setTestResult(null);
    setMessage("");
    try {
      const { data } = await API.post("/endpoints/test-auth", {
        url: formData.url,
        method: formData.method,
        auth,
        ...(isEditing ? { endpointId: Number(id) } : {}),
      });
      setTestResult(data);
    } catch (error) {
      setTestResult({
        success: false,
        message: error.response?.data?.message || "The authentication test could not be completed.",
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setMessage("");
    setSaving(true);
    try {
      if (isEditing) {
        await API.put(`/endpoints/${id}`, { ...formData, auth });
        navigate(`/endpoint/${id}`);
      } else {
        await API.post("/endpoints", { ...formData, auth });
        navigate("/dashboard#endpoints");
      }
    } catch (error) {
      console.error("Failed to save endpoint:", error.response?.status || "request error");
      setMessage(error.response?.data?.message || "The API could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Navbar title={isEditing ? "Edit API" : "Add API"}>
      <main className="page-content">
        <div className="page-heading">
          <div>
            <div className="breadcrumb"><Link to="/dashboard">Workspace</Link><Icon name="chevron" size={13} /><strong>{isEditing ? "Edit API" : "Add API"}</strong></div>
            <h1>{isEditing ? "Update API settings" : "Connect an API"}</h1>
            <p>{isEditing ? "Update endpoint details or authentication without removing this API." : "Add an endpoint to start tracking its availability and response time."}</p>
          </div>
        </div>
        <section className="form-layout">
          <div className="panel form-panel">
            <div className="form-panel-heading"><h2>Endpoint details</h2><p>Choose the URL, method, and authentication to monitor.</p></div>
            {loading ? <div className="loading-line">Loading endpoint settings…</div> : <form className="endpoint-form" onSubmit={handleSave}>
              <div className="form-field form-field-wide">
                <label htmlFor="endpoint-name">API name</label>
                <input id="endpoint-name" type="text" name="name" placeholder="e.g. Payments API" value={formData.name} onChange={handleChange} required maxLength={100} />
                <span className="form-hint">A name your team will recognize.</span>
              </div>
              <div className="form-field form-field-wide">
                <label htmlFor="endpoint-url">Endpoint URL</label>
                <input id="endpoint-url" type="url" name="url" placeholder="https://api.example.com/health" value={formData.url} onChange={handleChange} onBlur={() => setTestResult(null)} required maxLength={500} />
              </div>
              <div className="form-field">
                <label htmlFor="endpoint-method">HTTP method</label>
                <select id="endpoint-method" name="method" value={formData.method} onChange={handleChange}>
                  <option value="GET">GET</option><option value="HEAD">HEAD</option><option value="POST">POST</option><option value="PUT">PUT</option><option value="PATCH">PATCH</option><option value="DELETE">DELETE</option>
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="endpoint-category">Category</label>
                <input id="endpoint-category" type="text" name="category" placeholder="General" value={formData.category} onChange={handleChange} maxLength={100} />
              </div>

              <AuthenticationFields auth={auth} onChange={handleAuthChange} savedType={savedAuthType} />
              {auth.type !== "NONE" && <div className="auth-test-row">
                <p className="form-hint">Authentication tests use HTTPS only. Only a 2xx response confirms this request; it does not prove every permission or scope is valid.</p>
                <button className="button button-secondary" type="button" onClick={handleTestAuthentication} disabled={testing || saving || !formData.url}>
                  <Icon name="activity" size={14} />{testing ? "Testing…" : "Test authentication"}
                </button>
              </div>}
              {testResult && <p className={`form-alert ${testResult.success ? "form-alert-success" : ""}`} role={testResult.success ? "status" : "alert"}>
                {testResult.message}
                {testResult.statusCode ? ` (HTTP ${testResult.statusCode})` : ""}
                {testResult.advisory && <span className="form-hint auth-advisory">{testResult.advisory}</span>}
              </p>}
              {message && <p className="form-alert" role="alert">{message}</p>}
              <div className="form-actions">
                <Link to={isEditing ? `/endpoint/${id}` : "/dashboard#endpoints"} className="button button-secondary">Cancel</Link>
                <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : isEditing ? "Save changes" : <><Icon name="plus" size={15} /> Add endpoint</>}</button>
              </div>
            </form>}
            <div className="form-meta"><span>HTTP checks</span><span>Encrypted credentials</span><span>Response time history</span></div>
          </div>
        </section>
      </main>
    </Navbar>
  );
}

export default AddEndpoint;
