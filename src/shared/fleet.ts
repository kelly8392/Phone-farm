import type { DeviceRecord } from "./device";

export interface DeviceFilters {
  search?: string;
  status?: string;
  group?: string;
  includeArchived?: boolean;
}

export function filterDeviceRecords(devices: DeviceRecord[], filters: DeviceFilters): DeviceRecord[] {
  const needle = (filters.search ?? "").trim().toLowerCase();
  return devices.filter((device) => {
    const matchesSearch = !needle || [
      device.serial,
      device.model ?? "",
      device.displayName ?? "",
      ...device.labels,
      ...device.groupIds
    ].some((value) => value.toLowerCase().includes(needle));
    const matchesStatus = !filters.status || filters.status === "all" || device.connectionState === filters.status;
    const matchesGroup = !filters.group || filters.group === "all" || device.groupIds.includes(filters.group);
    const matchesArchived = filters.includeArchived === true || device.archived !== true;
    return matchesSearch && matchesStatus && matchesGroup && matchesArchived;
  });
}

export function paginateDeviceRecords<T>(items: T[], page: number, pageSize: number): T[] {
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const safePage = Math.max(0, Math.floor(page));
  return items.slice(safePage * safePageSize, (safePage + 1) * safePageSize);
}

function csvCell(value: string): string {
  const spreadsheetSafe = /^[=+@\t\r-]/.test(value) ? "'" + value : value;
  return '"' + spreadsheetSafe.replace(/"/g, '""') + '"';
}

export function deviceRecordsToCsv(devices: DeviceRecord[]): string {
  const header = ["Display name", "Model", "Serial", "Connection", "Archived", "Groups", "Labels", "First seen", "Last seen"];
  const rows = devices.map((device) => [
    device.displayName ?? "",
    device.model ?? "Android device",
    device.serial,
    device.connectionState,
    device.archived ? "Yes" : "No",
    device.groupIds.join("; "),
    device.labels.join("; "),
    device.firstSeenAt,
    device.lastSeenAt
  ]);
  return [header, ...rows].map((row) => row.map((value) => csvCell(String(value))).join(",")).join("\r\n");
}

/** Merge a successful ADB scan without discarding operator-managed metadata. */
export function mergeDiscoveredDevices(
  current: DeviceRecord[],
  discovered: DeviceRecord[],
  now = new Date().toISOString(),
  refreshLastSeen = true
): DeviceRecord[] {
  const existingBySerial = new Map(current.map((device) => [device.serial, device]));
  const refreshed = discovered.map((device) => {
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
      lastSeenAt: !refreshLastSeen && previous?.connectionState === "online"
        ? previous.lastSeenAt
        : now
    };
  });
  const seen = new Set(refreshed.map((device) => device.serial));
  return [
    ...refreshed,
    ...current.filter((device) => !seen.has(device.serial)).map((device) => ({
      ...device,
      connectionState: "offline" as const
    }))
  ];
}

/** Compare only fields changed by discovery, avoiding large no-op inventory writes. */
export function hasDeviceInventoryChanges(current: DeviceRecord[], next: DeviceRecord[]): boolean {
  if (current.length !== next.length) return true;
  const previousBySerial = new Map(current.map((device) => [device.serial, device]));
  return next.some((device) => {
    const previous = previousBySerial.get(device.serial);
    return !previous ||
      previous.connectionState !== device.connectionState ||
      previous.lastSeenAt !== device.lastSeenAt ||
      previous.model !== device.model ||
      previous.androidVersion !== device.androidVersion;
  });
}
