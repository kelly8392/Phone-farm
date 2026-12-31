export type DeviceConnectionState = "online" | "offline" | "unauthorised" | "unknown";

export interface DeviceRecord {
  id: string;
  serial: string;
  model?: string;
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

export function canRunReadOnlyDiagnostics(state: DeviceConnectionState): boolean {
  return state === "online";
}