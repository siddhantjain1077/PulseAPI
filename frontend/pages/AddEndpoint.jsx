import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import Icon from "../components/Icon";
import API from "../services/api";

function AddEndpoint() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({ name: "", url: "", method: "GET", category: "General" });
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const handleChange = (event) => {
    setFormData((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const handleAddEndpoint = async (event) => {
    event.preventDefault();
    setMessage("");
    setSaving(true);
    try {
      await API.post("/endpoints", formData);
      navigate("/dashboard#endpoints");
    } catch (error) {
      console.error("Failed to add endpoint:", error);
      setMessage(error.response?.data?.message || "The API could not be added. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Navbar title="Add API">
      <main className="page-content">
        <div className="page-heading">
          <div>
            <div className="breadcrumb"><Link to="/dashboard">Workspace</Link><Icon name="chevron" size={13} /><strong>Add API</strong></div>
            <h1>Connect an API</h1>
            <p>Add an endpoint to start tracking its availability and response time.</p>
          </div>
        </div>
        <section className="form-layout">
          <div className="panel form-panel">
            <div className="form-panel-heading"><h2>Endpoint details</h2><p>Choose the URL and method to monitor.</p></div>
            <form className="endpoint-form" onSubmit={handleAddEndpoint}>
              <div className="form-field form-field-wide">
                <label htmlFor="endpoint-name">API name</label>
                <input id="endpoint-name" type="text" name="name" placeholder="e.g. Payments API" value={formData.name} onChange={handleChange} required maxLength={100} />
                <span className="form-hint">A name your team will recognize.</span>
              </div>
              <div className="form-field form-field-wide">
                <label htmlFor="endpoint-url">Endpoint URL</label>
                <input id="endpoint-url" type="url" name="url" placeholder="https://api.example.com/health" value={formData.url} onChange={handleChange} required />
              </div>
              <div className="form-field">
                <label htmlFor="endpoint-method">HTTP method</label>
                <select id="endpoint-method" name="method" value={formData.method} onChange={handleChange}>
                  <option value="GET">GET</option><option value="POST">POST</option><option value="PUT">PUT</option><option value="DELETE">DELETE</option>
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="endpoint-category">Category</label>
                <input id="endpoint-category" type="text" name="category" placeholder="General" value={formData.category} onChange={handleChange} maxLength={80} />
              </div>
              {message && <p className="form-alert" role="alert">{message}</p>}
              <div className="form-actions">
                <Link to="/dashboard#endpoints" className="button button-secondary">Cancel</Link>
                <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Adding endpoint…" : <><Icon name="plus" size={15} /> Add endpoint</>}</button>
              </div>
            </form>
            <div className="form-meta"><span>HTTP checks</span><span>Uptime tracking</span><span>Response time history</span></div>
          </div>
        </section>
      </main>
    </Navbar>
  );
}

export default AddEndpoint;
