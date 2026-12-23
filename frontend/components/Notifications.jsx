import { Link } from "react-router-dom";
import { Activity, AlertTriangle, Bell, CheckCircle2 } from "lucide-react";
import useApi from "../hooks/useApi";
import API from "../services/api";
import Popover from "./Popover";
import { Alert, EmptyState, SkeletonRows, Time } from "./ui";

const KINDS = {
  "incident-opened": { icon: AlertTriangle, tone: "critical", to: (id) => `/incidents/${id}` },
  "incident-resolved": { icon: CheckCircle2, tone: "good", to: (id) => `/incidents/${id}` },
  anomaly: { icon: Activity, tone: "warning", to: (id) => `/endpoint/${id}` },
};

function Notifications() {
  const { data, error, loading, setData, reload } = useApi("/account/notifications", { refreshMs: 60000 });
  const unread = data?.unread || 0;
  const markSeen = async () => {
    if (!unread) return;
    try {
      await API.post("/account/notifications/seen");
      setData({ ...data, unread: 0 });
    } catch { /* the dot stays and the next open tries again */ }
  };

  return (
    <Popover
      onOpen={markSeen}
      trigger={(props) => (
        <button type="button" className="icon-button" aria-label={unread ? `Notifications, ${unread} new` : "Notifications"} {...props}>
          <Bell size={17} />{unread > 0 && <span className="unread-dot" />}
        </button>
      )}
    >
      {(close) => (
        <>
          <div className="panel-header"><h2>Notifications</h2><span className="muted">Last 14 days</span></div>
          <div className="popover-scroll">
            {loading && <SkeletonRows count={3} />}
            {error && !data && <div className="panel-body"><Alert onRetry={reload}>{error}</Alert></div>}
            {data && !data.notifications.length && <EmptyState icon={Bell} title="Nothing yet">Incidents and unusual behaviour will show up here.</EmptyState>}
            <ul className="rows">
              {data?.notifications.map((item) => {
                const { icon: Icon, tone, to } = KINDS[item.kind];
                return (
                  <li key={`${item.kind}-${item.target_id}-${item.at}`}>
                    <Link className="row" to={to(item.target_id)} onClick={close}>
                      <span className={`badge tone-${tone}`}><Icon size={16} aria-hidden /></span>
                      <span className="row-main"><strong className="truncate">{item.title}</strong><span className="truncate">{item.detail}</span></span>
                      <span className="row-end"><Time value={item.at} /></span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
    </Popover>
  );
}

export default Notifications;
