import { Link } from "react-router-dom";
import { Activity, Globe } from "lucide-react";
import CheckStrip from "../components/CheckStrip";
import { ErrorRateChart, LatencyChart } from "../components/charts";
import { AnomalyRows } from "../components/lists";
import { Alert, EmptyState, PageHeader, Panel, RangePicker, SkeletonRows, StatusBadge } from "../components/ui";
import useApi from "../hooks/useApi";
import useRange from "../hooks/useRange";
import { formatMs, formatPercent, RANGE_LABELS } from "../services/format";

function Monitoring() {
  const [range, setRange] = useRange();
  const { data, error, loading, reload } = useApi(`/analytics/overview?range=${range}`, { refreshMs: 60000 });
  const endpoints = data && [...data.endpoints].sort((a, b) => (b.p95ResponseMs ?? -1) - (a.p95ResponseMs ?? -1));
  return (
    <div className="page">
      <PageHeader title="Monitoring" description={`Latency, availability and unusual behaviour, ${RANGE_LABELS[range]}`}><RangePicker value={range} onChange={setRange} /></PageHeader>
      <div className="stack">
        {error && <Alert onRetry={reload}>{error}</Alert>}
        {(data || loading) && <>
          <div className="grid-2"><LatencyChart data={data?.series} range={range} loading={loading} /><ErrorRateChart data={data?.series} range={range} loading={loading} /></div>
          <Panel title="Unusual behaviour" description="Calculated from each endpoint's own history, without AI" flush>
            {!data ? <SkeletonRows count={3} /> : data.anomalies.length ? <AnomalyRows anomalies={data.anomalies} /> : <EmptyState icon={Activity} title="Nothing unusual">Spikes and slowdowns appear here once an endpoint has enough history to compare against.</EmptyState>}
          </Panel>
          <Panel title="By endpoint" description="Slowest first" flush>
            {!data ? <SkeletonRows /> : !endpoints.length ? <EmptyState icon={Globe} title="No endpoints yet" actions={<Link className="button button-primary" to="/add-endpoint">Add endpoint</Link>}>Add one to start recording checks.</EmptyState> : (
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Endpoint</th><th>Status</th><th>Last 30 checks</th><th className="right">Checks</th><th className="right">Uptime</th><th className="right">Error rate</th><th className="right">Average</th><th className="right">95th percentile</th></tr></thead>
                <tbody>{endpoints.map((endpoint) => (
                  <tr key={endpoint.id}>
                    <td><Link className="cell-title" to={`/endpoint/${endpoint.id}?range=${range}`}>{endpoint.name}</Link></td>
                    <td><StatusBadge status={endpoint.monitoringEnabled ? endpoint.status : "PAUSED"} /></td><td><CheckStrip checks={endpoint.recent} /></td>
                    <td className="right">{endpoint.checks}</td><td className="right">{formatPercent(endpoint.uptime)}</td><td className="right">{formatPercent(endpoint.errorRate)}</td><td className="right nowrap">{formatMs(endpoint.avgResponseMs)}</td><td className="right nowrap">{formatMs(endpoint.p95ResponseMs)}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </Panel>
        </>}
      </div>
    </div>
  );
}

export default Monitoring;
