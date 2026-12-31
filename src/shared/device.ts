export type DeviceConnectionState = "online" | "offline" | "unauthorised" | "unknown";

export interface DeviceRecord {
  id: string;
  serial: string;
  model?: string;
  displayName?: string;
  archived?: boolean;
  androidVersion?: string;
  connectionState: DeviceConnectionState;
  groupIds: string[];
  labels: string[];
  firstSeenAt: string;
  lastSeenAt: string;
}

export function normaliseSerial(value: string): string {
  return value.trim();
}

export function isValidDeviceSerial(value: string): boolean {
  const serial = normaliseSerial(value);
  return serial.length > 0 && serial.length <= 256 && !/[\r\n\0]/.test(serial);
}

export function isValidDeviceRecord(value: unknown): value is DeviceRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  const validTextArray = (items: unknown, maxItems: number) =>
    Array.isArray(items) && items.length <= maxItems &&
    items.every((item) => typeof item === "string" && item.trim().length > 0 && item.length <= 64);
  return typeof record.id === "string" && record.id.length > 0 && record.id.length <= 256 &&
    typeof record.serial === "string" && isValidDeviceSerial(record.serial) &&
    ["online", "offline", "unauthorised", "unknown"].includes(String(record.connectionState)) &&
    validTextArray(record.groupIds, 20) && validTextArray(record.labels, 50) &&
    typeof record.firstSeenAt === "string" && record.firstSeenAt.length <= 64 &&
    typeof record.lastSeenAt === "string" && record.lastSeenAt.length <= 64 &&
    (record.model === undefined || (typeof record.model === "string" && record.model.length <= 160)) &&
    (record.displayName === undefined || (typeof record.displayName === "string" && record.displayName.length <= 100)) &&
    (record.archived === undefined || typeof record.archived === "boolean") &&
    (record.androidVersion === undefined || (typeof record.androidVersion === "string" && record.androidVersion.length <= 40));
}

export function canRunReadOnlyDiagnostics(state: DeviceConnectionState): boolean {
  return state === "online";
}
