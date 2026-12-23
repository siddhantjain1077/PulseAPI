import { useParams } from "react-router-dom";
import { Activity } from "lucide-react";
import { Alert, EmptyState, PageHeader, Panel, SkeletonRows, StatusBadge, Time } from "../components/ui";
import useApi from "../hooks/useApi";

function PublicStatus() {
  const { userId } = useParams();
  const { data, error, reload } = useApi(`/endpoints/public-status/${userId}`, { refreshMs: 60000 });
  return (
    <main className="status-page">
      <div className="brand" style={{ padding: 0 }}><Activity size={20} aria-hidden />PulseAPI</div>
      <PageHeader title="Service status" />
      <div className="stack">
        {error && <Alert onRetry={reload}>{error}</Alert>}
        {!data && !error && <Panel flush><SkeletonRows /></Panel>}
        {data && !data.total && <Panel><EmptyState title="No services listed">This status page is empty or not public.</EmptyState></Panel>}
        {data?.total > 0 && <>
          <Alert tone={data.down ? "error" : "good"}>{data.overallStatus}. {data.up} of {data.total} up.</Alert>
          <Panel flush><ul className="rows">{data.endpoints.map((endpoint) => (
            <li className="row" key={endpoint.id}><span className="row-main"><strong className="truncate">{endpoint.name}</strong><span>{endpoint.category || "General"}</span></span><StatusBadge status={endpoint.status} /><span className="row-end muted"><Time value={endpoint.last_checked_at} /></span></li>
          ))}</ul></Panel>
        </>}
      </div>
    </main>
  );
}

export default PublicStatus;
