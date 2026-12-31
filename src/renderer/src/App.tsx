import { useEffect, useState } from "react";
import type { DeviceRecord } from "../../shared/device";

export default function App() {
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onlineCount = devices.filter((device) => device.connectionState === "online").length;

  useEffect(() => {
    let active = true;
    void window.phoneFarm.loadDevices().then((result) => {
      if (!active) return;
      if (result.ok) setDevices(result.devices);
      else setError(result.error);
    }).catch(() => {
      if (active) setError("Could not load the saved device inventory.");
    });
    return () => { active = false; };
  }, []);

  async function discoverDevices() {
    setDiscovering(true);
    setError(null);
    try {
      const result = await window.phoneFarm.discoverDevices();
      if (!result.ok) {
        setError(result.error);
        return;
      }

      const existingBySerial = new Map(devices.map((device) => [device.serial, device]));
      const discoveredAt = new Date().toISOString();
      const refreshed = result.devices.map((device) => {
        const previous = existingBySerial.get(device.serial);
        return {
          ...device,
          ...(previous?.model && !device.model ? { model: previous.model } : {}),
          ...(previous?.androidVersion ? { androidVersion: previous.androidVersion } : {}),
          groupIds: previous?.groupIds ?? [],
          labels: previous?.labels ?? [],
          firstSeenAt: previous?.firstSeenAt ?? device.firstSeenAt,
          lastSeenAt: discoveredAt
        };
      });
      const seen = new Set(refreshed.map((device) => device.serial));
      const inventory = [
        ...refreshed,
        ...devices.filter((device) => !seen.has(device.serial)).map((device) => ({
          ...device,
          connectionState: "offline" as const
        }))
      ];

      const saved = await window.phoneFarm.saveDevices(inventory);
      if (!saved.ok) {
        setError(saved.error);
        return;
      }
      setDevices(inventory);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Device discovery failed.");
    } finally {
      setDiscovering(false);
    }
  }

  const metrics = [
    { label: "Registered devices", value: String(devices.length), note: "Saved in this computer's local inventory" },
    { label: "Online devices", value: String(onlineCount), note: "Authorised and connected" },
    { label: "Active tasks", value: "0", note: "No tasks running" },
    { label: "Needs attention", value: String(devices.filter((d) => d.connectionState !== "online").length), note: "Offline or unauthorised" }
  ];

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
        <div className="sidebar-foot"><span className="status-dot" />Local workspace</div>
      </aside>

      <main className="main-content" id="overview">
        <header className="topbar">
          <div><p className="eyebrow">FLEET CONTROL CENTRE</p><h1>Overview</h1></div>
          <div className="runtime-pill"><span className="status-dot" /> LOCAL RUNTIME</div>
        </header>

        <section className="welcome-panel">
          <div>
            <p className="eyebrow">WORKSPACE STATUS</p>
            <h2>Your device fleet, in one place.</h2>
            <p className="muted">Discover authorised Android devices connected to this computer.</p>
            <button className="primary-button" onClick={discoverDevices} disabled={discovering}>
              {discovering ? "Scanning devices..." : "Discover Android devices"}
            </button>
            {error && <p className="error-message" role="alert">{error}</p>}
          </div>
          <div className="welcome-symbol">PF</div>
        </section>

        <section className="metric-grid" aria-label="Fleet metrics">
          {metrics.map((metric) => (
            <article className="metric-card" key={metric.label}>
              <p>{metric.label}</p><strong>{metric.value}</strong><span>{metric.note}</span>
            </article>
          ))}
        </section>

        <section className="content-card" id="devices">
          <div className="section-heading">
            <div><p className="eyebrow">DEVICE INVENTORY</p><h2>Connected devices</h2></div>
            <span className="subtle-tag">{devices.length} REGISTERED</span>
          </div>
          {devices.length === 0 ? (
            <div className="empty-state">
              <div className="device-icon">▣</div>
              <h3>No devices discovered yet</h3>
              <p>Install Android Platform Tools, enable USB debugging on an authorised device, connect it, then run device discovery.</p>
            </div>
          ) : (
            <div className="device-table-wrap">
              <table className="device-table">
                <thead><tr><th>Device</th><th>Serial</th><th>Connection</th><th>Last seen</th></tr></thead>
                <tbody>{devices.map((device) => (
                  <tr key={device.id}>
                    <td>{device.model || "Android device"}</td>
                    <td className="serial-cell">{device.serial}</td>
                    <td><span className={`state-pill state-${device.connectionState}`}>{device.connectionState}</span></td>
                    <td>{new Date(device.lastSeenAt).toLocaleTimeString()}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>

        <footer><span>PHONE FARM · v0.1.0 foundation</span><span>For authorised device administration and testing</span></footer>
      </main>
    </div>
  );
}
