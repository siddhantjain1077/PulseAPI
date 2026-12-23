import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import AiGate from "../components/AiGate";
import AssistantChat from "../components/AssistantChat";
import { Alert, ConfirmDialog, PageHeader, Panel, SkeletonRows, Time } from "../components/ui";
import useAiStatus from "../hooks/useAiStatus";
import useApi from "../hooks/useApi";
import API, { errorMessage } from "../services/api";

function Conversation({ id, onAnswered }) {
  const { data, error, reload } = useApi(`/ai/conversations/${id}`);
  if (error) return <div className="panel-body"><Alert onRetry={reload}>{error}</Alert></div>;
  if (!data) return <SkeletonRows />;
  return <AssistantChat conversationId={id} initialMessages={data.messages} onAnswered={onAnswered} />;
}

function Assistant() {
  const status = useAiStatus();
  const { data: conversations, error, reload } = useApi(status?.available ? "/ai/conversations" : null);
  // `session` changes only when the user picks a conversation, so answering never remounts the chat.
  const [session, setSession] = useState({ key: 0, id: null });
  const [activeId, setActiveId] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const open = (id) => { setSession({ key: session.key + 1, id }); setActiveId(id); };
  const answered = (id) => { setActiveId(id); reload(); };
  const remove = async () => {
    setBusy(true);
    setDeleteError("");
    try {
      await API.delete(`/ai/conversations/${deleting.id}`);
      if (deleting.id === activeId) open(null);
      setDeleting(null);
      reload();
    } catch (requestError) { setDeleteError(errorMessage(requestError)); }
    finally { setBusy(false); }
  };

  return (
    <div className="page">
      <PageHeader title="AI Assistant" description={status?.available ? `Answers from your monitoring data. ${status.usedToday} of ${status.dailyLimit} requests used today.` : "Answers from your monitoring data"}>
        {status?.available && <button type="button" className="button" onClick={() => open(null)}><Plus size={15} aria-hidden />New conversation</button>}
      </PageHeader>
      <Panel flush>
        <AiGate>
          <div className="assistant-layout">
            <aside aria-label="Conversations">
              {error && <p className="panel-body muted">{error}</p>}
              {conversations?.length === 0 && <p className="panel-body muted">Past conversations appear here.</p>}
              <ul className="rows">{conversations?.map((item) => (
                <li key={item.id} style={{ display: "flex" }}>
                  <button type="button" className="row" style={{ minWidth: 0 }} aria-current={item.id === activeId} onClick={() => open(item.id)}><span className="row-main"><strong className="truncate">{item.title}</strong><span><Time value={item.updated_at || item.created_at} /></span></span></button>
                  <button type="button" className="icon-button" style={{ alignSelf: "center" }} aria-label={`Delete conversation ${item.title}`} onClick={() => { setDeleteError(""); setDeleting(item); }}><Trash2 size={14} /></button>
                </li>
              ))}</ul>
            </aside>
            {session.id ? <Conversation key={session.key} id={session.id} onAnswered={answered} /> : <AssistantChat key={session.key} onAnswered={answered} />}
          </div>
        </AiGate>
      </Panel>
      {deleting && <ConfirmDialog title="Delete this conversation?" confirmLabel="Delete conversation" busy={busy} error={deleteError} onConfirm={remove} onClose={() => setDeleting(null)}>"{deleting.title}" and its answers will be removed. It cannot be undone.</ConfirmDialog>}
    </div>
  );
}

export default Assistant;
