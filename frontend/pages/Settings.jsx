import { useState } from "react";
import Navbar from "../components/Navbar";
import Icon from "../components/Icon";

function Settings() {
  const [lightTheme, setLightTheme] = useState(() => localStorage.getItem("pulseapi-theme") === "light");
  const getUser = () => {
    try { return JSON.parse(localStorage.getItem("user") || "null"); }
    catch { return null; }
  };
  const user = getUser();

  const updateTheme = () => {
    const next = !lightTheme;
    setLightTheme(next);
    localStorage.setItem("pulseapi-theme", next ? "light" : "dark");
    window.dispatchEvent(new Event("pulseapi-theme-change"));
  };

  return (
    <Navbar title="Settings">
      <main className="page-content">
        <div className="page-heading"><div><div className="breadcrumb"><span>Workspace</span><Icon name="chevron" size={13} /><strong>Settings</strong></div><h1>Settings</h1><p>Manage your workspace preferences and account information.</p></div></div>
        <div className="settings-grid">
          <section className="panel">
            <div className="panel-heading"><div><h2>Appearance</h2><p>Customize how PulseAPI looks on this device.</p></div></div>
            <div className="settings-row"><div><strong>Color theme</strong><span>Choose a light or dark interface.</span></div><button className="button button-secondary" onClick={updateTheme}><Icon name={lightTheme ? "moon" : "sun"} size={15} />{lightTheme ? "Switch to dark" : "Switch to light"}</button></div>
          </section>
          <section className="panel">
            <div className="panel-heading"><div><h2>Account</h2><p>Signed-in account details.</p></div></div>
            <div className="settings-row"><div><strong>Name</strong></div><span className="settings-value">{user?.name || "Not available"}</span></div>
            <div className="settings-row"><div><strong>Email</strong></div><span className="settings-value">{user?.email || "Not available"}</span></div>
            <p className="settings-note">Account profile editing is not available in the current API. Your login and account data remain managed by PulseAPI authentication.</p>
          </section>
        </div>
      </main>
    </Navbar>
  );
}

export default Settings;
