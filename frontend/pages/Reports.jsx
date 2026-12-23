import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Download, Printer } from "lucide-react";
import OperationsSummaryPanel from "../components/OperationsSummaryPanel";
import { ErrorRateChart, LatencyChart } from "../components/charts";
import { ErrorTable, IncidentRows } from "../components/lists";
import { Alert, EmptyState, PageHeader, Panel, RangePicker, SkeletonRows, Spinner, Stats } from "../components/ui";
import useApi from "../hooks/useApi";
import useRange from "../hooks/useRange";
import API, { errorMessage } from "../services/api";
import { downloadBlob } from "../services/download";
import { formatDate, formatDuration, formatMs, formatPercent, RANGE_LABELS } from "../services/format";

const EXPORTS = [["endpoints", "Endpoints"], ["incidents", "Incidents"], ["latency", "Latency"]];

function Reports() {
  const [range, setRange] = useRange("7d");
  const { data, error, loading, reload } = useApi(`/reports?range=${range}`);
  const [busy, setBusy] = useState("");
  const [exportError, setExportError] = useState("");
  const { current, previous, series, endpoints, incidentCounts, incidents, errors } = data || {};

  const exportCsv = async (type) => {
    setBusy(type);
    setExportError("");
    try {
      const response = await API.get(`/reports/export?type=${type}&range=${range}`, { responseType: "blob" });
      downloadBlob(response.data, `pulseapi-${type}-${range}.csv`);
    } catch (requestError) { setExportError(errorMessage(requestError, "The export failed. Try again.")); }
    finally { setBusy(""); }
  };
  const before = (value) => (previous?.checks ? `${value} the period before` : undefined);

  return (
    <div className="page">
      <PageHeader title="Reports" description={data ? `${RANGE_LABELS[range][0].toUpperCase()}${RANGE_LABELS[range].slice(1)}, generated ${formatDate(data.generatedAt)}` : "Uptime, performance and incidents for a period"}>
        <span className="no-print"><RangePicker value={range} onChange={setRange} /></span>
        <button type="button" className="button no-print" onClick={() => window.print()} disabled={!data}><Printer size={15} aria-hidden />Print or save PDF</button>
      </PageHeader>
      <div className="stack">
        <div className="actions no-print"><span className="muted">Export CSV</span>{EXPORTS.map(([type, label]) => <button type="button" className="button button-small" key={type} disabled={Boolean(busy) || !data} onClick={() => exportCsv(type)}>{busy === type ? <Spinner size={14} /> : <Download size={14} aria-hidden />}{label}</button>)}</div>
        {(error || exportError) && <Alert onRetry={error ? reload : undefined}>{error || exportError}</Alert>}
        {(data || loading) && <>
          <Stats loading={loading} items={[
            { label: "Uptime", value: formatPercent(current?.uptime), note: before(formatPercent(previous?.uptime)) },
            { label: "Average response", value: formatMs(current?.avgResponseMs), note: before(formatMs(previous?.avgResponseMs)) },
            { label: "95th percentile", value: formatMs(current?.p95ResponseMs), note: before(formatMs(previous?.p95ResponseMs)) },
            { label: "Error rate", value: formatPercent(current?.errorRate), note: before(formatPercent(previous?.errorRate)) },
            { label: "Incidents", value: incidentCounts?.total, note: incidentCounts && `${formatDuration(incidentCounts.meanMinutesToResolve)} average to resolve` },
          ]} />
          <OperationsSummaryPanel range={range} hasData={Boolean(current?.checks)} />
          <div className="grid-2"><LatencyChart title="Latency trend" data={series} range={range} loading={loading} /><ErrorRateChart data={series} range={range} loading={loading} /></div>
          <Panel title="Endpoint performance" flush>
            {!data ? <SkeletonRows /> : !endpoints.length ? <EmptyState title="No endpoints yet">Add one to start building a report.</EmptyState> : (
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Endpoint</th><th className="right">Checks</th><th className="right">Uptime</th><th className="right">Error rate</th><th className="right">Average</th><th className="right">95th percentile</th><th className="right">Incidents</th></tr></thead>
                <tbody>{endpoints.map((item) => <tr key={item.id}><td><Link className="cell-title" to={`/endpoint/${item.id}?range=${range}`}>{item.name}</Link></td><td className="right">{item.checks}</td><td className="right">{formatPercent(item.uptime)}</td><td className="right">{formatPercent(item.errorRate)}</td><td className="right nowrap">{formatMs(item.avgResponseMs)}</td><td className="right nowrap">{formatMs(item.p95ResponseMs)}</td><td className="right">{item.incidents}</td></tr>)}</tbody>
              </table></div>
            )}
          </Panel>
          <div className="grid-2">
            <Panel title="Incidents" flush>{!data ? <SkeletonRows /> : incidents.length ? <IncidentRows incidents={incidents} /> : <EmptyState icon={CheckCircle2} title="No incidents">Nothing failed in this period.</EmptyState>}</Panel>
            <Panel title="Errors by type" flush>{!data ? <SkeletonRows /> : errors.length ? <ErrorTable errors={errors} /> : <EmptyState icon={CheckCircle2} title="No errors">Every check succeeded.</EmptyState>}</Panel>
          </div>
        </>}
      </div>
    </div>
  );
}

export default Reports;
