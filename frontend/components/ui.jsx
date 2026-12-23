import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowLeft, CheckCircle2, CircleDashed, KeyRound, LoaderCircle, PauseCircle, XCircle } from "lucide-react";
import { formatDate, formatRelative } from "../services/format";

export function PageHeader({ title, description, back, children }) {
  useEffect(() => {
    if (typeof title === "string") document.title = `${title} · PulseAPI`;
  }, [title]);
  return (
    <header className="page-header">
      <div>
        {back && <Link className="back-link" to={back.to}><ArrowLeft size={14} aria-hidden />{back.label}</Link>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="actions">{children}</div>}
    </header>
  );
}

export function Panel({ title, description, actions, children, flush = false }) {
  return (
    <section className="panel">
      {title && (
        <div className="panel-header">
          <div><h2>{title}</h2>{description && <p>{description}</p>}</div>
          {actions && <div className="actions">{actions}</div>}
        </div>
      )}
      {flush ? children : <div className="panel-body">{children}</div>}
    </section>
  );
}

/** items: [{ label, value, note }] */
export function Stats({ items, loading }) {
  return (
    <dl className="stats">
      {items.map(({ label, value, note }) => (
        <div className="stat" key={label}>
          <dt>{label}</dt>
          <dd className="num">{loading ? <span className="skeleton" style={{ display: "block", width: 72, margin: "9px 0" }} /> : value}{!loading && note && <small>{note}</small>}</dd>
        </div>
      ))}
    </dl>
  );
}

const STATUSES = {
  UP: ["good", CheckCircle2, "Up"],
  DOWN: ["critical", XCircle, "Down"],
  AUTH_FAILED: ["warning", KeyRound, "Auth failed"],
  PAUSED: ["neutral", PauseCircle, "Paused"],
  UNKNOWN: ["neutral", CircleDashed, "Not checked"],
  ONGOING: ["critical", AlertTriangle, "Ongoing"],
  RESOLVED: ["good", CheckCircle2, "Resolved"],
  OPEN: ["warning", AlertTriangle, "Active"],
};

export function StatusBadge({ status }) {
  const [tone, Icon, label] = STATUSES[status] || STATUSES.UNKNOWN;
  return <span className={`badge tone-${tone}`}><Icon size={15} aria-hidden />{label}</span>;
}

export function SeverityTag({ severity }) {
  if (!severity) return null;
  const tone = ["CRITICAL", "HIGH", "ERROR"].includes(severity) ? "tag-critical" : ["MEDIUM", "WARNING"].includes(severity) ? "tag-warning" : "";
  return <span className={`tag ${tone}`}>{severity.toLowerCase()}</span>;
}

export function Time({ value }) {
  if (!value) return <span className="muted">Never</span>;
  return <time dateTime={new Date(value).toISOString()} title={formatDate(value)}>{formatRelative(value)}</time>;
}

export function EmptyState({ icon: Icon, title, children, actions }) {
  return (
    <div className="empty">
      {Icon && <Icon size={22} aria-hidden />}
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

export function Alert({ tone = "error", children, onRetry }) {
  const Icon = tone === "good" ? CheckCircle2 : AlertTriangle;
  return (
    <div className={`alert alert-${tone}`} role={tone === "error" ? "alert" : "status"}>
      <Icon size={16} aria-hidden /><span>{children}</span>
      {onRetry && <button type="button" className="button button-small" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function SkeletonRows({ count = 4 }) {
  return (
    <div className="panel-body stack" role="status" aria-label="Loading">
      {Array.from({ length: count }, (_, index) => <div className="skeleton" key={index} style={{ width: `${92 - (index % 3) * 14}%` }} />)}
    </div>
  );
}

export function Spinner({ size = 15 }) {
  return <LoaderCircle className="spin" size={size} aria-hidden />;
}

export function RangePicker({ value, onChange }) {
  return (
    <div className="segmented" role="group" aria-label="Time range">
      {["24h", "7d", "30d"].map((range) => (
        <button type="button" key={range} aria-pressed={value === range} onClick={() => onChange(range)}>{range}</button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled }) {
  return <button type="button" role="switch" className="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} />;
}

/** Native dialog: the browser handles focus trapping, Escape and restoring focus. */
export function Dialog({ onClose, label, className = "dialog", children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    // A click whose target is the dialog itself landed on the backdrop.
    <dialog ref={ref} className={className} aria-label={label} onCancel={(event) => { event.preventDefault(); onClose(); }} onMouseDown={(event) => { if (event.target === ref.current) onClose(); }}>
      {children}
    </dialog>
  );
}

export function ConfirmDialog({ title, children, confirmLabel, busy, error, onConfirm, onClose }) {
  return (
    <Dialog onClose={onClose} label={title}>
      <div className="dialog-body">
        <h2>{title}</h2>
        <p>{children}</p>
        {error && <Alert>{error}</Alert>}
        <div className="dialog-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="button" className="button button-danger" disabled={busy} onClick={onConfirm}>{busy && <Spinner />}{confirmLabel}</button>
        </div>
      </div>
    </Dialog>
  );
}
