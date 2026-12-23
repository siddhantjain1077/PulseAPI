import { Link } from "react-router-dom";
import { CheckCircle2, Globe, Plus, Upload } from "lucide-react";
import CheckStrip from "../components/CheckStrip";
import OperationsSummaryPanel from "../components/OperationsSummaryPanel";
import { ErrorRateChart, LatencyChart } from "../components/charts";
import { AnomalyRows, IncidentRows } from "../components/lists";
import { Alert, EmptyState, PageHeader, Panel, RangePicker, SkeletonRows, Stats, StatusBadge, Time } from "../components/ui";
import useApi from "../hooks/useApi";
import useRange from "../hooks/useRange";
import { formatDuration, formatMs, formatPercent, RANGE_LABELS } from "../services/format";

const change = (current, previous, unit) => {
  if (current == null || previous == null) return "No earlier period to compare";
  const difference = Math.round((current - previous) * 100) / 100;
  if (!difference) return "Same as the period before";
  return `${difference > 0 ? "Up" : "Down"} ${Math.abs(difference).toLocaleString()}${unit} from the period before`;
};

const HEALTH = [["up", "UP"], ["authFailed", "AUTH_FAILED"], ["down", "DOWN"], ["unknown", "UNKNOWN"]];
const TONES = { UP: "good", AUTH_FAILED: "warning", DOWN: "critical", UNKNOWN: "neutral" };

function HealthDistribution({ totals }) {
  const parts = HEALTH.filter(([key]) => totals[key] > 0);
  return (
    <>
      <div className="health-bar" aria-hidden>{parts.map(([key, status]) => <span key={key} className={`tone-${TONES[status]}`} style={{ flex: totals[key] }} />)}</div>
      <ul className="health-legend">{parts.map(([key, status]) => <li key={key}><StatusBadge status={status} /><span className="num">{totals[key]}</span></li>)}</ul>
      {totals.paused > 0 && <p className="hint" style={{ marginTop: 10 }}>{totals.paused} of these {totals.paused === 1 ? "is" : "are"} paused and may be out of date.</p>}
    </>
  );
}

function Dashboard() {
  const [range, setRange] = useRange();
  const { data, error, loading, reload } = useApi(`/analytics/overview?range=${range}`, { refreshMs: 60000 });

  if (data && !data.totals.endpoints) {
    return (
      <div className="page">
        <PageHeader title="Overview" />
        <Panel>
          <EmptyState icon={Globe} title="Add your first endpoint" actions={<><Link className="button button-primary" to="/add-endpoint"><Plus size={15} aria-hidden />Add endpoint</Link><Link className="button" to="/bulk-import"><Upload size={15} aria-hidden />Import JSON</Link></>}>
            PulseAPI checks it on a schedule, records response times and opens an incident when it fails.
          </EmptyState>
        </Panel>
      </div>
    );
  }

  const { totals, current, previous, incidents, series, endpoints, problems, recentIncidents, anomalies } = data || {};
  const latest = endpoints && [...endpoints].sort((a, b) => new Date(b.lastCheckedAt || 0) - new Date(a.lastCheckedAt || 0)).slice(0, 8);
  return (
    <div className="page">
      <PageHeader title="Overview" description={`Every endpoint, ${RANGE_LABELS[range]}`}>
        <RangePicker value={range} onChange={setRange} />
        <Link className="button button-primary" to="/add-endpoint"><Plus size={15} aria-hidden />Add endpoint</Link>
      </PageHeader>
      <div className="stack">
        {error && <Alert onRetry={reload}>{data ? `These figures may be out of date. ${error}` : error}</Alert>}
        {(data || loading) && (
          <>
            <Stats loading={loading} items={[
              { label: "Endpoints", value: totals?.endpoints, note: totals && `${totals.up} up, ${totals.down} down${totals.authFailed ? `, ${totals.authFailed} auth failed` : ""}` },
              { label: "Uptime", value: formatPercent(current?.uptime), note: change(current?.uptime, previous?.uptime, " pts") },
              { label: "Average response", value: formatMs(current?.avgResponseMs), note: change(current?.avgResponseMs, previous?.avgResponseMs, " ms") },
              { label: "Error rate", value: formatPercent(current?.errorRate), note: change(current?.errorRate, previous?.errorRate, " pts") },
              { label: "Incidents", value: incidents?.total, note: incidents && `${incidents.ongoing} ongoing${incidents.meanMinutesToResolve == null ? "" : `, ${formatDuration(incidents.meanMinutesToResolve)} average to resolve`}` },
              { label: "Checks run", value: current?.checks?.toLocaleString(), note: current && `${current.failures.toLocaleString()} failed` },
            ]} />
            <div className="grid-main" style={{ alignItems: "stretch" }}>
              <LatencyChart data={series} range={range} loading={loading} />
              <Panel title="Endpoint health" description="Latest check for each endpoint">{totals ? <HealthDistribution totals={totals} /> : <SkeletonRows count={3} />}</Panel>
            </div>
            <div className="grid-2">
              <Panel title="Needs attention" description="Highest error rate first" flush>
                {!data ? <SkeletonRows /> : !problems.length ? <EmptyState icon={CheckCircle2} title="Nothing needs attention">No failed checks or unusual behaviour in this period.</EmptyState> : (
                  <ul className="rows">{problems.map((endpoint) => (
                    <li key={endpoint.id}><Link className="row" to={`/endpoint/${endpoint.id}`}>
                      <span className="row-main"><strong className="truncate">{endpoint.name}</strong><span>{endpoint.failures} of {endpoint.checks} checks failed{endpoint.openAnomalies ? `, ${endpoint.openAnomalies} active ${endpoint.openAnomalies === 1 ? "anomaly" : "anomalies"}` : ""}</span></span>
                      <CheckStrip checks={endpoint.recent} />
                      <StatusBadge status={endpoint.status} />
                    </Link></li>
                  ))}</ul>
                )}
              </Panel>
              <Panel title="Recent incidents" actions={<Link className="link" to="/incidents">All incidents</Link>} flush>
                {!data ? <SkeletonRows /> : recentIncidents.length ? <IncidentRows incidents={recentIncidents} /> : <EmptyState icon={CheckCircle2} title="No incidents">Nothing failed in this period.</EmptyState>}
              </Panel>
            </div>
            <div className="grid-2">
              <ErrorRateChart data={series} range={range} loading={loading} />
              <OperationsSummaryPanel range={range} hasData={Boolean(current?.checks)} />
            </div>
            {anomalies?.length > 0 && <Panel title="Unusual behaviour" description="Compared with each endpoint's own history" flush><AnomalyRows anomalies={anomalies.slice(0, 6)} /></Panel>}
            <Panel title="Latest checks" actions={<Link className="link" to="/logs">Open logs</Link>} flush>
              {!data ? <SkeletonRows /> : (
                <div className="table-wrap"><table className="table">
                  <thead><tr><th>Endpoint</th><th>Status</th><th>Last 30 checks</th><th className="right">Response</th><th className="right">Checked</th></tr></thead>
                  <tbody>{latest.map((endpoint) => (
                    <tr key={endpoint.id}>
                      <td><Link className="cell-title" to={`/endpoint/${endpoint.id}`}>{endpoint.name}</Link></td>
                      <td><StatusBadge status={endpoint.status} /></td>
                      <td><CheckStrip checks={endpoint.recent} /></td>
                      <td className="right">{formatMs(endpoint.latestResponseMs)}</td>
                      <td className="right nowrap"><Time value={endpoint.lastCheckedAt} /></td>
                    </tr>
                  ))}</tbody>
                </table></div>
              )}
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}

export default Dashboard;
