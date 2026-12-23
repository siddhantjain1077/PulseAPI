import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert, PageHeader, Panel, Spinner } from "../components/ui";
import API, { errorMessage } from "../services/api";

const EXAMPLE = JSON.stringify([{ name: "", url: "", method: "GET", category: "General", auth: { type: "API_KEY_HEADER", headerName: "x-api-key", value: "" } }], null, 2);

const validate = (text) => {
  let parsed;
  try { parsed = JSON.parse(text); } catch { return { problem: "This JSON is not valid. Check brackets, commas and quotation marks." }; }
  if (!Array.isArray(parsed) || !parsed.length) return { problem: "Provide a JSON array with at least one endpoint." };
  for (const [index, item] of parsed.entries()) {
    const label = `Endpoint ${index + 1}`;
    if (typeof item?.name !== "string" || !item.name.trim()) return { problem: `${label} needs a name.` };
    let protocol;
    try { protocol = new URL(item.url).protocol; } catch { protocol = ""; }
    if (!["http:", "https:"].includes(protocol)) return { problem: `${label} (${item.name}) needs a full http or https URL.` };
  }
  return { endpoints: parsed };
};

function BulkImport() {
  const navigate = useNavigate();
  const [text, setText] = useState(EXAMPLE);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const { problem, endpoints } = validate(text);
    setMessage(problem || "");
    if (problem) return;
    setSaving(true);
    try {
      await API.post("/endpoints/bulk-import", { endpoints });
      navigate("/endpoints");
    } catch (error) {
      setMessage(errorMessage(error, "The endpoints could not be imported."));
      setSaving(false);
    }
  };

  return (
    <div className="page page-narrow">
      <PageHeader title="Import endpoints" description="Add several endpoints at once from a JSON array" back={{ to: "/endpoints", label: "API Endpoints" }} />
      <form className="stack" onSubmit={submit}>
        <Panel>
          <div className="field">
            <label htmlFor="endpoint-json">JSON array</label>
            <textarea id="endpoint-json" className="textarea mono" rows={18} spellCheck={false} value={text} onChange={(event) => setText(event.target.value)} />
            <span className="hint">Only name and url are required. Auth types: NONE, API_KEY_HEADER, API_KEY_QUERY, BEARER, BASIC, CUSTOM_HEADERS. Endpoints with credentials must use https.</span>
          </div>
        </Panel>
        {message && <Alert>{message}</Alert>}
        <div className="dialog-actions"><Link className="button" to="/endpoints">Cancel</Link><button type="submit" className="button button-primary" disabled={saving}>{saving && <Spinner />}Import endpoints</button></div>
      </form>
    </div>
  );
}

export default BulkImport;
