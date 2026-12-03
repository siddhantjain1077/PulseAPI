import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import Icon from "../components/Icon";
import API from "../services/api";

function BulkImport() {
  const navigate = useNavigate();
  const [jsonInput, setJsonInput] = useState("[\n  {\n    \"name\": \"\",\n    \"url\": \"\",\n    \"method\": \"GET\",\n    \"category\": \"General\",\n    \"auth\": {\n      \"type\": \"API_KEY_HEADER\",\n      \"headerName\": \"x-api-key\",\n      \"value\": \"\"\n    }\n  }\n]");
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleBulkImport = async (event) => {
    event.preventDefault();
    setMessage("");
    setSuccess(false);
    let parsedData;
    try {
      parsedData = JSON.parse(jsonInput);
    } catch {
      setMessage("This JSON is not valid. Check brackets, commas, and quotation marks.");
      return;
    }

    if (!Array.isArray(parsedData) || parsedData.length === 0) {
      setMessage("Provide a non-empty JSON array of endpoints.");
      return;
    }
    if (parsedData.some((endpoint) => !endpoint || typeof endpoint.name !== "string" || !endpoint.name.trim() || typeof endpoint.url !== "string" || !endpoint.url.trim())) {
      setMessage("Every endpoint needs a non-empty name and URL.");
      return;
    }
    if (parsedData.some((endpoint) => {
      try { return !["http:", "https:"].includes(new URL(endpoint.url).protocol); }
      catch { return true; }
    })) {
      setMessage("Each endpoint URL must be a valid HTTP or HTTPS address.");
      return;
    }

    setSaving(true);
    try {
      const response = await API.post("/endpoints/bulk-import", { endpoints: parsedData });
      setSuccess(true);
      setMessage(response.data.message || "Endpoints imported successfully.");
      window.setTimeout(() => navigate("/dashboard#endpoints"), 900);
    } catch (error) {
      console.error("Bulk import failed:", error.response?.status || "request error");
      setMessage(error.response?.data?.message || "The endpoints could not be imported. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Navbar title="Bulk import">
      <main className="page-content">
        <div className="page-heading">
          <div>
            <div className="breadcrumb"><Link to="/dashboard">Workspace</Link><Icon name="chevron" size={13} /><strong>Bulk import</strong></div>
            <h1>Import endpoints</h1>
            <p>Add multiple APIs at once with a JSON array; existing imports without authentication remain supported.</p>
          </div>
        </div>
        <section className="form-layout">
          <div className="panel form-panel">
            <div className="form-panel-heading"><h2>Endpoint data</h2><p>Include a name and URL for every endpoint. Method, category, and authentication are optional.</p></div>
            <form className="endpoint-form" onSubmit={handleBulkImport}>
              <div className="form-field form-field-wide">
                <label htmlFor="endpoint-json">JSON array</label>
                <textarea id="endpoint-json" spellCheck="false" className="json-textarea" value={jsonInput} onChange={(event) => setJsonInput(event.target.value)} />
                <span className="form-hint">Optional auth object types: API_KEY_HEADER, API_KEY_QUERY, BEARER, BASIC, CUSTOM_HEADERS, or NONE. Authenticated endpoints require HTTPS.</span>
              </div>
              {message && <p className={`form-alert${success ? " form-alert-success" : ""}`} role={success ? "status" : "alert"}>{message}</p>}
              <div className="form-actions">
                <Link to="/dashboard#endpoints" className="button button-secondary">Cancel</Link>
                <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Importing…" : <><Icon name="plus" size={15} /> Import endpoints</>}</button>
              </div>
            </form>
          </div>
        </section>
      </main>
    </Navbar>
  );
}

export default BulkImport;
