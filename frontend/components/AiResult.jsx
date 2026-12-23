import { Link } from "react-router-dom";
import { formatRelative, labelFor } from "../services/format";

const ROUTES = { endpoint: (id) => `/endpoint/${id}`, incident: (id) => `/incidents/${id}`, log: (id) => `/logs?log=${id}` };

/** Links a citation to the record it names. The backend has already dropped any that do not exist. */
function Refs({ refs }) {
  return (
    <span className="refs">
      {refs.map((ref) => {
        const [type, id] = ref.split(":");
        const label = type === "period" ? `${id} period` : `${type} ${id}`;
        return ROUTES[type] && /^\d+$/.test(id)
          ? <Link className="tag" key={ref} to={ROUTES[type](id)}>{label}</Link>
          : <span className="tag" key={ref}>{label}</span>;
      })}
    </span>
  );
}

export function AiSection({ title, items, text, ordered }) {
  if (!text && !items?.length) return null;
  const List = ordered ? "ol" : "ul";
  return (
    <section className="ai-section">
      <h3>{title}</h3>
      {text && <p className="pre-wrap">{text}</p>}
      {items?.length > 0 && (
        <List>{items.map((item, index) => (
          <li key={index}>{typeof item === "string" ? item : <>{item.text} <Refs refs={item.refs} /></>}</li>
        ))}</List>
      )}
    </section>
  );
}

export function AiNote({ model, createdAt }) {
  return <p className="ai-note">Written by {model || "AI"}{createdAt ? `, ${formatRelative(createdAt).toLowerCase()}` : ""}. Observations link to recorded data; everything else is a suggestion to verify.</p>;
}

export function IncidentAnalysis({ analysis }) {
  const { result } = analysis;
  return (
    <>
      <p className="ai-lead pre-wrap">{result.summary}</p>
      <div style={{ height: 16 }} />
      <AiSection title={`Possible cause, ${result.confidence.toLowerCase()} confidence`} text={result.probable_cause} />
      <AiSection title="Observed in your data" items={result.evidence} />
      <AiSection title="Look here first" text={result.next_investigation} />
      <AiSection title="Debugging steps" items={result.debugging_steps} ordered />
      <AiSection title="Other explanations" items={result.alternative_causes} />
      <AiSection title="How it was resolved" text={result.resolution_summary} />
      <AiSection title="What would help confirm this" items={result.missing_information} />
      <AiNote model={analysis.model} createdAt={analysis.created_at} />
    </>
  );
}

export function OperationsSummary({ summary }) {
  const { result } = summary;
  return (
    <>
      <p className="ai-lead">{result.headline}</p>
      <div style={{ height: 16 }} />
      <AiSection title="Observed in your data" items={result.observations} />
      <AiSection title="Possible explanations" items={result.hypotheses} />
      <AiSection title="Suggested next steps" items={result.recommendations} ordered />
      <AiNote model={summary.model} createdAt={summary.created_at} />
    </>
  );
}

export function LogExplanation({ analysis }) {
  const { result } = analysis;
  return (
    <>
      <AiSection title="What this means" text={result.explanation} />
      <AiSection title={`Likely causes, ${labelFor(result.confidence).toLowerCase()} confidence`} items={result.likely_causes} />
      <AiSection title="What to check" items={result.suggested_checks} ordered />
      <AiNote model={analysis.model} createdAt={analysis.created_at} />
    </>
  );
}
