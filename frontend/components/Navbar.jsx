import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import Icon from "./Icon";

const navigation = [
  { label: "Overview", to: "/dashboard", icon: "home" },
  { label: "Monitored APIs", to: "/dashboard#endpoints", icon: "api" },
  { label: "Monitoring logs", to: "/logs", icon: "activity" },
  { label: "Incidents", to: "/incidents", icon: "incident" },
]; 

function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    return null;
  }
}

function Navbar({ children, title = "Overview", eyebrow = "Workspace" }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [lightTheme, setLightTheme] = useState(
    () => localStorage.getItem("pulseapi-theme") === "light"
  );
  const user = getStoredUser();
  useEffect(() => {
    const syncTheme = () => setLightTheme(localStorage.getItem("pulseapi-theme") === "light");
    window.addEventListener("pulseapi-theme-change", syncTheme);
    return () => window.removeEventListener("pulseapi-theme-change", syncTheme);
  }, []);
  const initials = (user?.name || user?.email || "P")
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const toggleTheme = () => {
    const nextTheme = !lightTheme;
    setLightTheme(nextTheme);
    localStorage.setItem("pulseapi-theme", nextTheme ? "light" : "dark");
    window.dispatchEvent(new Event("pulseapi-theme-change"));
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/login");
  };

  return (
    <div className={`app-shell${lightTheme ? " theme-light" : ""}`}>
      <aside className={`sidebar${mobileOpen ? " sidebar-open" : ""}`}>
        <Link className="brand" to="/dashboard" onClick={() => setMobileOpen(false)}>
          <span className="brand-mark"><Icon name="activity" size={19} /></span>
          <span>pulse<span className="brand-accent">api</span></span>
        </Link>

        <div className="workspace-switcher">
          <span className="workspace-avatar">P</span>
          <span className="workspace-copy"><strong>Workspace</strong><small>API monitoring</small></span>
          <Icon name="chevron" size={15} />
        </div>

        <div className="nav-section-label">MONITORING</div>
        <nav className="side-nav" aria-label="Main navigation">
          {navigation.map((item) => {
            const active =
              item.to === "/dashboard#endpoints"
                ? (location.pathname === "/dashboard" && location.hash === "#endpoints") || location.pathname.startsWith("/endpoint/")
                : location.pathname === item.to ||
                  (item.to === "/dashboard" &&
                    location.pathname === "/dashboard" &&
                    !location.hash);
            return (
              <NavLink
                key={item.label}
                to={item.to}
                className={`nav-item${active ? " nav-item-active" : ""}`}
                onClick={() => setMobileOpen(false)}
              >
                <Icon name={item.icon} size={17} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <NavLink
            to="/settings"
            className={({ isActive }) => `nav-item${isActive ? " nav-item-active" : ""}`}
            onClick={() => setMobileOpen(false)}
          >
            <Icon name="settings" size={17} /><span>Settings</span>
          </NavLink>
          <button className="theme-toggle" onClick={toggleTheme} type="button">
            <Icon name={lightTheme ? "moon" : "sun"} size={17} />
            <span>{lightTheme ? "Dark appearance" : "Light appearance"}</span>
            <span className={`toggle-track${lightTheme ? " toggle-on" : ""}`}><span /></span>
          </button>
          <div className="sidebar-divider" />
          <button className="profile-button" onClick={handleLogout} type="button" title="Sign out">
            <span className="profile-avatar">{initials}</span>
            <span className="profile-copy"><strong>{user?.name || "Your account"}</strong><small>{user?.email || "Signed in"}</small></span>
            <span className="profile-signout">Sign out</span>
          </button>
        </div>
      </aside>

      {mobileOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <div className="app-content">
        <header className="topbar">
          <button className="mobile-menu-button" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Icon name="menu" />
          </button>
          <div className="topbar-heading">
            <span>{eyebrow}</span>
            <strong>{title}</strong>
          </div>
          <div className="topbar-actions">
            <span className="topbar-avatar">{initials}</span>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

export default Navbar;
