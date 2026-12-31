const metrics = [
  { label: "Registered devices", value: "0", note: "Fleet inventory" },
  { label: "Online devices", value: "0", note: "Awaiting local ADB connection" },
  { label: "Active tasks", value: "0", note: "No tasks running" },
  { label: "Needs attention", value: "0", note: "No alerts reported" }
];

export default function App() {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-mark">PF</div>
        <div className="brand-copy">
          <strong>PHONE FARM</strong>
          <span>DEVICE OPERATIONS</span>
        </div>
        <nav>
          <a className="active" href="#overview">Overview</a>
          <a href="#devices">Devices</a>
          <a href="#tasks">Task queue</a>
          <a href="#activity">Activity log</a>
          <a href="#settings">Settings</a>
        </nav>
        <div className="sidebar-foot">
          <span className="status-dot" />
          Local workspace
        </div>
      </aside>

      <main className="main-content" id="overview">
        <header className="topbar">
          <div>
            <p className="eyebrow">FLEET CONTROL CENTRE</p>
            <h1>Overview</h1>
          </div>
          <div className="runtime-pill"><span className="status-dot" /> LOCAL RUNTIME</div>
        </header>

        <section className="welcome-panel">
          <div>
            <p className="eyebrow">WORKSPACE STATUS</p>
            <h2>Your device fleet, in one place.</h2>
            <p className="muted">Connect authorised Android devices to begin building your inventory.</p>
          </div>
          <div className="welcome-symbol">PF</div>
        </section>

        <section className="metric-grid" aria-label="Fleet metrics">
          {metrics.map((metric) => (
            <article className="metric-card" key={metric.label}>
              <p>{metric.label}</p>
              <strong>{metric.value}</strong>
              <span>{metric.note}</span>
            </article>
          ))}
        </section>

        <section className="content-card" id="devices">
          <div className="section-heading">
            <div>
              <p className="eyebrow">DEVICE INVENTORY</p>
              <h2>Connected devices</h2>
            </div>
            <span className="subtle-tag">DISCOVERY NOT CONFIGURED</span>
          </div>
          <div className="empty-state">
            <div className="device-icon">▣</div>
            <h3>No devices registered</h3>
            <p>The first milestone is local ADB discovery. Device records will appear here after the adapter is implemented and tested.</p>
          </div>
        </section>

        <footer>
          <span>PHONE FARM · v0.1.0 foundation</span>
          <span>For authorised device administration and testing</span>
        </footer>
      </main>
    </div>
  );
}