import { useState } from "react";
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartLine, Table2 } from "lucide-react";
import { Panel } from "./ui";
import { formatDate, formatMs, formatPercent } from "../services/format";

const AXIS = { axisLine: false, tickLine: false, tick: { fill: "var(--text-3)", fontSize: 12 } };

const tickFormat = (range) => (value) =>
  range === "24h"
    ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : new Date(value).toLocaleDateString([], { month: "short", day: "numeric" });

function ChartTooltip({ active, payload, label, series, format }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="tooltip">
      <time>{formatDate(label)}</time>
      {series.map(({ key, name, color }) => (
        <div key={key}><i style={{ "--color": color }} />{name}<b>{format(row[key])}</b></div>
      ))}
      <div className="muted">{row.checks} checks</div>
    </div>
  );
}

/** Shows the same data as a chart or as a table, so values never depend on colour or hover. */
function ChartPanel({ title, description, data, series, format, range, emptyText, loading, children }) {
  const [asTable, setAsTable] = useState(false);
  const hasData = data?.some((row) => series.some(({ key }) => row[key] != null));
  const ToggleIcon = asTable ? ChartLine : Table2;
  return (
    <Panel
      title={title}
      description={description}
      actions={hasData && (
        <button type="button" className="icon-button no-print" onClick={() => setAsTable(!asTable)} aria-label={asTable ? `Show ${title} as a chart` : `Show ${title} as a table`} title={asTable ? "Show chart" : "Show table"}>
          <ToggleIcon size={16} />
        </button>
      )}
    >
      {loading ? <div className="skeleton" style={{ height: 230 }} /> : !hasData ? (
        <div className="empty chart"><p>{emptyText}</p></div>
      ) : asTable ? (
        <div className="chart-table">
          <table className="table">
            <thead><tr><th>Period start</th>{series.map(({ key, name }) => <th className="right" key={key}>{name}</th>)}<th className="right">Checks</th></tr></thead>
            <tbody>
              {data.filter((row) => row.checks).reverse().map((row) => (
                <tr key={row.time}><td>{formatDate(row.time)}</td>{series.map(({ key }) => <td className="right" key={key}>{format(row[key])}</td>)}<td className="right">{row.checks}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {series.length > 1 && <div className="legend">{series.map(({ key, name, color }) => <span key={key}><i style={{ "--color": color }} />{name}</span>)}</div>}
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 600, height: 230 }}>
              {children({ tick: tickFormat(range), tooltip: <ChartTooltip series={series} format={format} /> })}
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Panel>
  );
}

const LATENCY = [
  { key: "avgResponseMs", name: "Average", color: "var(--series-1)" },
  { key: "p95ResponseMs", name: "95th percentile", color: "var(--series-2)" },
];

export function LatencyChart({ data, range, loading, title = "Response time" }) {
  return (
    <ChartPanel title={title} description="Successful checks" data={data} series={LATENCY} format={formatMs} range={range} loading={loading} emptyText="Response times appear here after the first successful check.">
      {({ tick, tooltip }) => (
        <LineChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          <XAxis dataKey="time" tickFormatter={tick} minTickGap={48} {...AXIS} />
          <YAxis width={62} tickFormatter={(value) => `${value.toLocaleString()} ms`} {...AXIS} />
          <Tooltip content={tooltip} cursor={{ stroke: "var(--border-strong)" }} />
          {LATENCY.map(({ key, color }) => (
            // Dots appear only where a point has no neighbour to draw a line to.
            <Line key={key} dataKey={key} stroke={color} strokeWidth={2} dot={<IsolatedDot data={data} field={key} />} activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }} isAnimationActive={false} />
          ))}
        </LineChart>
      )}
    </ChartPanel>
  );
}

function IsolatedDot({ cx, cy, index, stroke, data, field }) {
  if (cy == null || data[index]?.[field] == null) return null;
  if (data[index - 1]?.[field] != null || data[index + 1]?.[field] != null) return null;
  return <circle cx={cx} cy={cy} r={3} fill={stroke} />;
}

const ERRORS = [{ key: "errorRate", name: "Failed checks", color: "var(--critical)" }];

export function ErrorRateChart({ data, range, loading }) {
  return (
    <ChartPanel title="Error rate" description="Share of checks that failed" data={data} series={ERRORS} format={formatPercent} range={range} loading={loading} emptyText="The error rate appears here after the first check.">
      {({ tick, tooltip }) => (
        <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          <XAxis dataKey="time" tickFormatter={tick} minTickGap={48} {...AXIS} />
          <YAxis width={44} domain={[0, (max) => Math.max(5, Math.ceil(max / 5) * 5)]} tickFormatter={(value) => `${value}%`} {...AXIS} />
          <Tooltip content={tooltip} cursor={{ stroke: "var(--border-strong)" }} />
          <Area dataKey="errorRate" type="step" stroke="var(--critical)" strokeWidth={2} fill="var(--critical)" fillOpacity={0.1} activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }} isAnimationActive={false} />
        </AreaChart>
      )}
    </ChartPanel>
  );
}
