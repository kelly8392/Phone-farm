import { useEffect, useMemo, useRef, useState } from "react";
import type { DeviceRecord } from "../../shared/device";
import type { FleetTaskSnapshot } from "../../shared/task-engine";
import { deviceRecordsToCsv, filterDeviceRecords, paginateDeviceRecords } from "../../shared/fleet";

const PAGE_SIZE = 100;

export default function App() {
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const devicesRef = useRef<DeviceRecord[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [inventoryLoaded, setInventoryLoaded] = useState(false);
  const discoveryInFlight = useRef(false);
  const [diagnosing, setDiagnosing] = useState(false);
  const [tasks, setTasks] = useState<FleetTaskSnapshot[]>([]);
  const [activityRecords, setActivityRecords] = useState<Array<{ id: string; serial: string; status: "success" | "failed"; message: string; createdAt: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(0);
  const [displayNameDrafts, setDisplayNameDrafts] = useState<Record<string, string>>({});
  const [groupDrafts, setGroupDrafts] = useState<Record<string, string>>({});
  const [labelDrafts, setLabelDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    void window.phoneFarm.loadDevices().then((result) => {
      if (!active) return;
      if (result.ok) { devicesRef.current = result.devices; setDevices(result.devices); }
      else setError(result.error);
    }).catch(() => {
      if (active) setError("Could not load the saved device inventory.");
    }).finally(() => {
      if (active) setInventoryLoaded(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void window.phoneFarm.loadActivity().then((result) => {
      if (active && result.ok) setActivityRecords(result.records);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const [taskResult, history] = await Promise.all([window.phoneFarm.listTasks(), window.phoneFarm.loadActivity()]);
        if (!active) return;
        if (taskResult.ok) setTasks(taskResult.tasks);
        if (history.ok) setActivityRecords(history.records);
      } catch { /* Keep the last known state visible if a refresh fails. */ }
    };
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 1500);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  async function saveInventory(next: DeviceRecord[]) {
    devicesRef.current = next;
    const saved = await window.phoneFarm.saveDevices(next);
    if (!saved.ok) {
      setError(saved.error);
      return false;
    }
    setDevices(next);
    return true;
  }

  async function discoverDevices(silent = false) {
    if (discoveryInFlight.current) return;
    discoveryInFlight.current = true;
    if (!silent) { setDiscovering(true); setError(null); }
    try {
      const result = await window.phoneFarm.discoverDevices();
      if (!result.ok) {
        if (!silent) setError(result.error);
        return;
      }
      const currentDevices = devicesRef.current;
      const existingBySerial = new Map(currentDevices.map((device) => [device.serial, device]));
      const discoveredAt = new Date().toISOString();
      const refreshed = result.devices.map((device) => {
        const previous = existingBySerial.get(device.serial);
        return {
          ...device,
          ...(previous?.model && !device.model ? { model: previous.model } : {}),
          ...(previous?.androidVersion ? { androidVersion: previous.androidVersion } : {}),
          displayName: previous?.displayName,
          archived: previous?.archived,
          groupIds: previous?.groupIds ?? [],
          labels: previous?.labels ?? [],
          firstSeenAt: previous?.firstSeenAt ?? device.firstSeenAt,
          lastSeenAt: silent && previous?.connectionState === "online" ? previous.lastSeenAt : discoveredAt
        };
      });
      const seen = new Set(refreshed.map((device) => device.serial));
      const inventory = [
        ...refreshed,
        ...currentDevices.filter((device) => !seen.has(device.serial)).map((device) => ({
          ...device,
          connectionState: "offline" as const
        }))
      ];
      const changed = inventory.length !== currentDevices.length || inventory.some((device) => {
        const previous = existingBySerial.get(device.serial);
        return !previous ||
          previous.connectionState !== device.connectionState ||
          previous.lastSeenAt !== device.lastSeenAt ||
          previous.model !== device.model ||
          previous.androidVersion !== device.androidVersion;
      });
      if (changed) await saveInventory(inventory);
    } catch (cause) {
      if (!silent) setError(cause instanceof Error ? cause.message : "Device discovery failed.");
    } finally {
      discoveryInFlight.current = false;
      if (!silent) setDiscovering(false);
    }
  }

  useEffect(() => {
    if (!inventoryLoaded) return;
    let active = true;
    const monitor = () => { if (active) void discoverDevices(true); };
    monitor();
    const timer = window.setInterval(monitor, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, [inventoryLoaded]);

  async function diagnoseOnlineDevices() {
    const targets = devices.filter((device) => device.connectionState === "online" && !device.archived).slice(0, 100);
    if (targets.length === 0) return;
    setDiagnosing(true);
    setError(null);
    try {
      const result = await window.phoneFarm.queueDiagnostics(targets.map((device) => device.serial));
      if (!result.ok) { setError(result.error); return; }
      setTasks(result.allTasks);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not queue read-only diagnostics.");
    } finally { setDiagnosing(false); }
  }

  async function cancelFleetTask(id: string) {
    try {
      const result = await window.phoneFarm.cancelTask(id);
      if (result.ok) setTasks(result.tasks);
      else setError(result.error);
    } catch { setError("Could not cancel the selected task."); }
  }

  async function updateDevice(deviceId: string, patch: Partial<DeviceRecord>) {
    const next = devicesRef.current.map((device) => device.id === deviceId ? { ...device, ...patch } : device);
    await saveInventory(next);
  }

  const groups = useMemo(() => Array.from(new Set(devices.filter((device) => showArchived || !device.archived).flatMap((device) => device.groupIds).filter(Boolean))).sort(), [devices, showArchived]);
  const filteredDevices = useMemo(() => filterDeviceRecords(devices, { search, status: statusFilter, group: groupFilter, includeArchived: showArchived }), [devices, search, statusFilter, groupFilter, showArchived]);
  const pageCount = Math.max(1, Math.ceil(filteredDevices.length / PAGE_SIZE));
  const visibleDevices = paginateDeviceRecords(filteredDevices, page, PAGE_SIZE);
  const activeDevices = devices.filter((device) => !device.archived);
  const onlineCount = activeDevices.filter((device) => device.connectionState === "online").length;

  function exportCsv() {
    const csv = deviceRecordsToCsv(filteredDevices);
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "phone-farm-device-inventory.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const metrics = [
    { label: "Registered devices", value: String(devices.length), note: "Saved in this computer's local inventory" },
    { label: "Online devices", value: String(onlineCount), note: "Authorised and connected" },
    { label: "Active tasks", value: String(tasks.filter((task) => task.status === "queued" || task.status === "running").length), note: "Queued or running local jobs" },
    { label: "Needs attention", value: String(activeDevices.length - onlineCount), note: "Offline or unauthorised" }
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-mark">PF</div>
        <div className="brand-copy"><strong>PHONE FARM</strong><span>DEVICE OPERATIONS</span></div>
        <nav>
          <a className="active" href="#overview">Overview</a>
          <a href="#devices">Devices</a>
          <a href="#tasks">Task queue</a>
          <a href="#diagnostics">Diagnostics</a>
          <a href="#activity">Activity log</a>
        </nav>
        <div className="sidebar-foot"><span className="status-dot" />Local workspace</div>
      </aside>

      <main className="main-content" id="overview">
        <header className="topbar">
          <div><p className="eyebrow">FLEET CONTROL CENTRE</p><h1>Overview</h1></div>
          <div className="runtime-pill"><span className="status-dot" /> LOCAL RUNTIME</div>
        </header>

        <section className="welcome-panel" id="diagnostics">
          <div>
            <p className="eyebrow">WORKSPACE STATUS</p>
            <h2>Your device fleet, in one place.</h2>
            <p className="muted">Discover and organise Android devices you own or are authorised to administer.</p>
            <div className="welcome-actions">
              <button className="primary-button" onClick={() => { void discoverDevices(); }} disabled={discovering || diagnosing}>
                {discovering ? "Scanning devices..." : "Discover Android devices"}
              </button>
              <button className="secondary-button" onClick={diagnoseOnlineDevices} disabled={diagnosing || onlineCount === 0}>
                {diagnosing ? "Reading device info..." : "Run read-only diagnostics"}
              </button>
            </div>
            {error && <p className="error-message" role="alert">{error}</p>}
          </div>
          <div className="welcome-symbol">PF</div>
        </section>

        <section className="metric-grid" aria-label="Fleet metrics">
          {metrics.map((metric) => <article className="metric-card" key={metric.label}>
            <p>{metric.label}</p><strong>{metric.value}</strong><span>{metric.note}</span>
          </article>)}
        </section>

        <section className="content-card" id="tasks">
          <div className="section-heading">
            <div><p className="eyebrow">LOCAL TASK ENGINE</p><h2>Task queue</h2></div>
            <span className="subtle-tag">{tasks.filter((task) => task.status === "queued" || task.status === "running").length} ACTIVE</span>
          </div>
          <p className="muted">Operator-approved read-only device diagnostics. Up to three jobs run at once; queued work stays on this computer.</p>
          {tasks.length === 0 ? <p className="muted">No tasks have been queued in this session.</p> :
            <div className="diagnostic-list">{tasks.slice(0, 100).map((task) => <div className="diagnostic-row task-row" key={task.id}>
              <span className={"task-status task-" + task.status}>{task.status.toUpperCase()}</span>
              <strong>{task.label}</strong>
              <span>{task.error || (task.startedAt ? "Started " + new Date(task.startedAt).toLocaleTimeString() : "Waiting for a worker")}</span>
              {(task.status === "queued" || task.status === "running") && <button className="secondary-button" onClick={() => { void cancelFleetTask(task.id); }}>Cancel</button>}
            </div>)}</div>}
        </section>

        <section className="content-card" id="devices">
          <div className="section-heading">
            <div><p className="eyebrow">DEVICE INVENTORY</p><h2>Registered devices</h2></div>
            <div className="inventory-actions">
              <span className="subtle-tag">{devices.length} REGISTERED</span>
              <button className="secondary-button" onClick={exportCsv} disabled={filteredDevices.length === 0}>Export CSV</button>
            </div>
          </div>

          <div className="filter-bar">
            <input aria-label="Search devices" placeholder="Search name, model, serial, group or label..." value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} />
            <select aria-label="Filter by connection" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(0); }}>
              <option value="all">All statuses</option><option value="online">Online</option><option value="offline">Offline</option><option value="unauthorised">Unauthorised</option><option value="unknown">Unknown</option>
            </select>
            <select aria-label="Filter by group" value={groupFilter} onChange={(event) => { setGroupFilter(event.target.value); setPage(0); }}>
              <option value="all">All groups</option>{groups.map((group) => <option key={group} value={group}>{group}</option>)}
            </select>
            <label className="filter-check"><input type="checkbox" checked={showArchived} onChange={(event) => { setShowArchived(event.target.checked); setPage(0); }} /> Show archived</label>
          </div>

          {devices.length === 0 ? (
            <div className="empty-state"><div className="device-icon">▣</div><h3>No devices discovered yet</h3><p>Install Android Platform Tools, enable USB debugging on an authorised device, connect it, then run device discovery.</p></div>
          ) : filteredDevices.length === 0 ? (
            <div className="empty-state"><h3>No matching devices</h3><p>Change the search or filters to see more of your inventory.</p></div>
          ) : (
            <>
              <div className="device-table-wrap">
                <table className="device-table">
                  <thead><tr><th>Name</th><th>Device</th><th>Android</th><th>Serial</th><th>Connection</th><th>Group</th><th>Labels</th><th>Last seen</th><th>Manage</th></tr></thead>
                  <tbody>{visibleDevices.map((device) => (
                    <tr key={device.id}>
                      <td><input className="table-input" aria-label={"Name for " + device.serial} placeholder="Set a name" maxLength={100} value={displayNameDrafts[device.id] ?? device.displayName ?? ""} onChange={(event) => setDisplayNameDrafts((current) => ({ ...current, [device.id]: event.target.value }))} onBlur={(event) => { const value = event.currentTarget.value.trim().slice(0, 100); void updateDevice(device.id, { displayName: value || undefined }); }} /></td>
                      <td>{device.model || "Android device"}</td>
                      <td>{device.androidVersion || "—"}</td>
                      <td className="serial-cell">{device.serial}</td>
                      <td><span className={`state-pill state-${device.connectionState}`}>{device.connectionState}</span></td>
                      <td><input className="table-input" aria-label={`Group for ${device.serial}`} placeholder="group, group" maxLength={1300} value={groupDrafts[device.id] ?? device.groupIds.join(", ")} onChange={(event) => setGroupDrafts((current) => ({ ...current, [device.id]: event.target.value }))} onBlur={(event) => { const groups = Array.from(new Set(event.currentTarget.value.split(",").map((group) => group.trim().slice(0, 64)).filter(Boolean))).slice(0, 20); void updateDevice(device.id, { groupIds: groups }); }} /></td>
                      <td><input className="table-input" aria-label={`Labels for ${device.serial}`} placeholder="label, label" maxLength={3300} value={labelDrafts[device.id] ?? device.labels.join(", ")} onChange={(event) => setLabelDrafts((current) => ({ ...current, [device.id]: event.target.value }))} onBlur={(event) => { const labels = Array.from(new Set(event.currentTarget.value.split(",").map((label) => label.trim().slice(0, 64)).filter(Boolean))).slice(0, 50); void updateDevice(device.id, { labels }); }} /></td>
                      <td>{new Date(device.lastSeenAt).toLocaleTimeString()}</td>
                      <td><button className="secondary-button" onClick={() => { void updateDevice(device.id, { archived: !device.archived }); setPage(0); }}>{device.archived ? "Restore" : "Archive"}</button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <div className="pagination">
                <span>Showing {page * PAGE_SIZE + 1}-{Math.min((page + 1) * PAGE_SIZE, filteredDevices.length)} of {filteredDevices.length}</span>
                <div><button className="secondary-button" disabled={page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>Previous</button><span>Page {page + 1} of {pageCount}</span><button className="secondary-button" disabled={page + 1 >= pageCount} onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}>Next</button></div>
              </div>
            </>
          )}
        </section>

        <section className="content-card" id="activity">
          <div className="section-heading"><div><p className="eyebrow">LOCAL AUDIT TRAIL</p><h2>Recent activity</h2></div><span className="subtle-tag">{activityRecords.length} STORED RECORDS</span></div>
          {activityRecords.length === 0 ? <p className="muted">No diagnostic activity recorded yet.</p> :
            <div className="diagnostic-list">{activityRecords.slice(0, 50).map((item) => <div className="diagnostic-row" key={item.id}>
              <span className={item.status === "success" ? "diagnostic-ok" : "diagnostic-failed"}>{item.status.toUpperCase()}</span>
              <strong>{item.serial}</strong>
              <span>{item.message} · {new Date(item.createdAt).toLocaleString()}</span>
            </div>)}</div>}
        </section>

        <footer><span>PHONE FARM · v0.2.0</span><span>For authorised device administration and testing</span></footer>
      </main>
    </div>
  );
}
