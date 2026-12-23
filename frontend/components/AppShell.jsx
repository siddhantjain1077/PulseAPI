import { Suspense, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity, AlertTriangle, ChartNoAxesCombined, FileText, Globe, KeyRound, LayoutDashboard, LogOut, Menu, Moon,
  PanelLeftClose, PanelLeftOpen, ScrollText, Search, Settings, Sparkles, Sun, X,
} from "lucide-react";
import useApi from "../hooks/useApi";
import { AiStatusContext } from "../hooks/useAiStatus";
import { clearSession, getUser } from "../services/session";
import { setTheme, useTheme } from "../services/theme";
import AiGate from "./AiGate";
import AssistantChat from "./AssistantChat";
import CommandPalette from "./CommandPalette";
import Notifications from "./Notifications";
import Popover from "./Popover";
import { Dialog, SkeletonRows } from "./ui";

const PAGES = [
  { label: "Overview", to: "/dashboard", icon: LayoutDashboard },
  { label: "API Endpoints", to: "/endpoints", icon: Globe, also: /^\/(endpoint\/|add-endpoint|bulk-import)/ },
  { label: "API Keys", to: "/api-keys", icon: KeyRound },
  { label: "Monitoring", to: "/monitoring", icon: ChartNoAxesCombined },
  { label: "Logs", to: "/logs", icon: ScrollText },
  { label: "Incidents", to: "/incidents", icon: AlertTriangle },
  { label: "AI Assistant", to: "/assistant", icon: Sparkles },
  { label: "Reports", to: "/reports", icon: FileText },
  { label: "Settings", to: "/settings", icon: Settings },
];

const COLLAPSED_KEY = "pulseapi-sidebar-collapsed";
const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

const contextFor = (pathname) => {
  const incident = pathname.match(/^\/incidents\/(\d+)/);
  const endpoint = pathname.match(/^\/endpoint\/(\d+)/);
  return { ...(incident ? { incidentId: Number(incident[1]) } : {}), ...(endpoint ? { endpointId: Number(endpoint[1]) } : {}) };
};

function AppShell() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const theme = useTheme();
  const user = getUser();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === "1");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const { data: incidents } = useApi("/endpoints/incidents", { refreshMs: 60000 });
  const { data: aiStatus } = useApi("/ai/status");
  const ongoing = incidents?.filter((incident) => incident.status === "ONGOING").length || 0;

  useEffect(() => {
    const onKey = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearching(true);
      } else if (event.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const toggleCollapsed = () => {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? "0" : "1");
    setCollapsed(!collapsed);
  };
  const signOut = () => { clearSession(); navigate("/login"); };
  const ThemeIcon = theme === "light" ? Moon : Sun;
  const CollapseIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const initials = (user?.name || user?.email || "?").split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();

  return (
    <AiStatusContext.Provider value={aiStatus}>
      <div className={`shell${collapsed ? " shell-collapsed" : ""}`}>
        <a className="skip-link" href="#main">Skip to content</a>
        <aside className={`sidebar${mobileOpen ? " sidebar-open" : ""}`}>
          <Link className="brand" to="/dashboard" onClick={() => setMobileOpen(false)} aria-label="PulseAPI overview"><Activity size={20} aria-hidden /><span className="nav-label">PulseAPI</span></Link>
          <nav className="nav" aria-label="Main">
            {PAGES.map(({ label, to, icon: Icon, also }) => (
              <NavLink key={to} to={to} title={collapsed ? label : undefined} aria-label={label} onClick={() => setMobileOpen(false)} className={({ isActive }) => `nav-item${isActive || also?.test(pathname) ? " active" : ""}`}>
                <Icon size={17} aria-hidden /><span className="nav-label">{label}</span>
                {to === "/incidents" && ongoing > 0 && <span className="nav-count" title={`${ongoing} ongoing`}>{ongoing}</span>}
              </NavLink>
            ))}
          </nav>
          <button type="button" className="nav-item nav-gap collapse-toggle" onClick={toggleCollapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            <CollapseIcon size={17} aria-hidden /><span className="nav-label">Collapse</span>
          </button>
        </aside>
        {mobileOpen && <button type="button" className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}

        <div className="main">
          <header className="topbar">
            <button type="button" className="icon-button menu-toggle" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={18} /></button>
            <button type="button" className="search-trigger" onClick={() => setSearching(true)}><Search size={15} aria-hidden />Search<kbd>{isMac ? "⌘" : "Ctrl"} K</kbd></button>
            {pathname !== "/assistant" && <button type="button" className="button" onClick={() => setAssistantOpen(true)} aria-label="Ask AI"><Sparkles size={15} aria-hidden /><span className="ask-label">Ask AI</span></button>}
            <Notifications />
            <button type="button" className="icon-button" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}><ThemeIcon size={17} /></button>
            <Popover className="popover-menu" trigger={(props) => <button type="button" className="icon-button" aria-label="Account menu" {...props}><span className="avatar">{initials}</span></button>}>
              {(close) => (
                <>
                  <div><strong className="truncate" style={{ display: "block" }}>{user?.name}</strong><span className="muted truncate" style={{ display: "block" }}>{user?.email}</span></div>
                  <Link className="nav-item" to="/settings" onClick={close}><Settings size={16} aria-hidden />Settings</Link>
                  <button type="button" className="nav-item" onClick={signOut}><LogOut size={16} aria-hidden />Sign out</button>
                </>
              )}
            </Popover>
          </header>
          <main id="main" tabIndex={-1}>
            <Suspense fallback={<div className="page"><SkeletonRows /></div>}><Outlet /></Suspense>
          </main>
        </div>

        {searching && <CommandPalette pages={PAGES} onClose={() => setSearching(false)} />}
        {assistantOpen && (
          <Dialog className="drawer" label="AI assistant" onClose={() => setAssistantOpen(false)}>
            <div className="drawer-inner">
              <div className="drawer-header"><h2>AI assistant</h2><button type="button" className="icon-button" onClick={() => setAssistantOpen(false)} aria-label="Close assistant"><X size={17} /></button></div>
              {/* A followed citation changes the page, so close the drawer to reveal it. */}
              <div className="drawer-content" onClick={(event) => { if (event.target.closest("a")) setAssistantOpen(false); }}><AiGate><AssistantChat context={contextFor(pathname)} /></AiGate></div>
            </div>
          </Dialog>
        )}
      </div>
    </AiStatusContext.Provider>
  );
}

export default AppShell;
