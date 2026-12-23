import { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";
import API, { AI_REQUEST, errorMessage } from "../services/api";
import { AiNote, AiSection } from "./AiResult";
import { Alert, Spinner } from "./ui";

const GENERAL = ["Why is my API failing?", "Which endpoint has the highest latency?", "Which endpoints are getting slower?", "What should I investigate first?"];
const INCIDENT = ["What caused this incident?", "Have we seen this error before?", "What should I check first?"];
const ENDPOINT = ["Is this endpoint getting slower?", "Why has this endpoint been failing?", "What should I check first?"];

function Answer({ message }) {
  const details = message.details || {};
  return (
    <article>
      <p className="ai-lead pre-wrap">{message.content}</p>
      <div style={{ height: 14 }} />
      <AiSection title="Observed in your data" items={details.observations} />
      <AiSection title="Possible explanations" items={details.hypotheses} />
      <AiSection title="Suggested next steps" items={details.recommendations} ordered />
      <AiNote model={details.model} createdAt={message.created_at} />
    </article>
  );
}

/** `context` is { incidentId } or { endpointId } for the page the question is asked from. */
function AssistantChat({ context = {}, conversationId: initialId = null, initialMessages = [], onAnswered }) {
  const [conversationId, setConversationId] = useState(initialId);
  const [messages, setMessages] = useState(initialMessages);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const logRef = useRef(null);
  const suggestions = context.incidentId ? INCIDENT : context.endpointId ? ENDPOINT : GENERAL;

  useEffect(() => {
    logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages, pending, error]);

  const ask = async (text) => {
    const trimmed = text.trim();
    if (!trimmed || pending) return;
    setPending(trimmed);
    setQuestion("");
    setError("");
    try {
      const { data } = await API.post("/ai/chat", { question: trimmed, conversationId, ...context }, AI_REQUEST);
      setConversationId(data.conversationId);
      setMessages((current) => [...current, ...data.messages]);
      onAnswered?.(data.conversationId);
    } catch (requestError) {
      setError(errorMessage(requestError));
      setQuestion(trimmed);
    } finally {
      setPending("");
    }
  };

  return (
    <div className="chat">
      <div className="chat-log" ref={logRef} aria-live="polite">
        {!messages.length && !pending && (
          <div>
            <h2>Ask about your APIs</h2>
            <p className="muted">Answers use your recorded checks, incidents and anomalies.</p>
            <div className="suggestions">
              {suggestions.map((suggestion) => <button type="button" key={suggestion} onClick={() => ask(suggestion)}>{suggestion}</button>)}
            </div>
          </div>
        )}
        {messages.map((message) => (message.role === "user"
          ? <p className="question" key={message.id}>{message.content}</p>
          : <Answer key={message.id} message={message} />))}
        {pending && <><p className="question">{pending}</p><p className="badge muted" role="status"><Spinner />Reading your monitoring data</p></>}
        {error && <Alert>{error}</Alert>}
      </div>
      <form className="chat-form" onSubmit={(event) => { event.preventDefault(); ask(question); }}>
        <textarea
          className="textarea" rows={1} maxLength={1000} value={question} aria-label="Your question" placeholder="Ask a question"
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); ask(question); } }}
        />
        <button type="submit" className="button button-primary" disabled={!question.trim() || Boolean(pending)} aria-label="Send question"><ArrowUp size={16} /></button>
      </form>
    </div>
  );
}

export default AssistantChat;
