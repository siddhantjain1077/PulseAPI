import { useState } from "react";
import { Sparkles } from "lucide-react";
import useApi from "../hooks/useApi";
import API, { AI_REQUEST, errorMessage } from "../services/api";
import { RANGE_LABELS } from "../services/format";
import useAiStatus from "../hooks/useAiStatus";
import AiGate from "./AiGate";
import { OperationsSummary } from "./AiResult";
import { Alert, Panel, Spinner } from "./ui";

function SummaryBody({ range, hasData }) {
  const { data, error: loadError, reload, setData } = useApi(`/ai/summary?range=${range}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const summary = data?.summary;
  const generate = async () => {
    setBusy(true);
    setError("");
    try {
      setData((await API.post("/ai/summary", { range }, AI_REQUEST)).data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {summary && <OperationsSummary summary={summary} />}
      {!summary && !loadError && <p className="muted" style={{ marginBottom: 12 }}>{hasData ? "Turn this period's checks, incidents and anomalies into a short written summary." : "A summary needs at least one recorded check."}</p>}
      {loadError && <Alert onRetry={reload}>{loadError}</Alert>}
      {error && <Alert>{error}</Alert>}
      <button type="button" className="button button-small no-print" style={{ marginTop: summary || error ? 12 : 0 }} onClick={generate} disabled={busy || !hasData}>
        {busy ? <Spinner /> : <Sparkles size={14} aria-hidden />}{busy ? "Writing summary" : summary ? "Write a new summary" : "Write summary"}
      </button>
    </>
  );
}

function OperationsSummaryPanel({ range, hasData }) {
  if (!useAiStatus()) return null;
  // The key drops one range's result before showing another's.
  return <Panel title="AI summary" description={`Covers the ${RANGE_LABELS[range]}`}><AiGate compact><SummaryBody key={range} range={range} hasData={hasData} /></AiGate></Panel>;
}

export default OperationsSummaryPanel;
