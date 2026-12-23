import { Sparkles } from "lucide-react";
import useAiStatus from "../hooks/useAiStatus";
import { EmptyState } from "./ui";

/** Shows AI content only when the server has a provider, and says why when it does not. */
function AiGate({ children, compact = false }) {
  const status = useAiStatus();
  if (!status) return null;
  if (status.available) return children;
  if (compact) return <p className="hint">AI analysis is not set up on this server. Monitoring works without it.</p>;
  return (
    <EmptyState icon={Sparkles} title="AI is not set up on this server">
      Whoever runs the backend can turn it on by setting ANTHROPIC_API_KEY. Monitoring, incidents and anomaly detection work without it.
    </EmptyState>
  );
}

export default AiGate;
