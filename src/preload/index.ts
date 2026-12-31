import { contextBridge, ipcRenderer } from "electron";
import type { DeviceRecord } from "../shared/device";

export type DeviceDiscoveryResult =
  | { ok: true; devices: DeviceRecord[] }
  | { ok: false; devices: []; error: string };

export type DeviceStoreResult =
  | { ok: true; devices: DeviceRecord[] }
  | { ok: false; devices: []; error: string };

export type DeviceDiagnosticsResult =
  | { ok: true; results: Array<{ serial: string; ok: true; model: string; androidVersion: string } | { serial: string; ok: false; error: string }> }
  | { ok: false; results: []; error: string };

export type ActivityLoadResult =
  | { ok: true; records: Array<{ id: string; kind: "device-diagnostics"; serial: string; status: "success" | "failed"; message: string; createdAt: string }> }
  | { ok: false; records: []; error: string };

export type DeviceSaveResult =
  | { ok: true }
  | { ok: false; error: string };

const phoneFarm = {
  appName: "PHONE FARM",
  version: "0.1.0",
  runtime: "local" as const,
  discoverDevices: (): Promise<DeviceDiscoveryResult> =>
    ipcRenderer.invoke("devices:discover") as Promise<DeviceDiscoveryResult>,
  loadDevices: (): Promise<DeviceStoreResult> =>
    ipcRenderer.invoke("devices:load") as Promise<DeviceStoreResult>,
  runDiagnostics: (serials: string[]): Promise<DeviceDiagnosticsResult> =>
    ipcRenderer.invoke("devices:diagnose", serials) as Promise<DeviceDiagnosticsResult>,
  loadActivity: (): Promise<ActivityLoadResult> =>
    ipcRenderer.invoke("activity:load") as Promise<ActivityLoadResult>,
  saveDevices: (devices: DeviceRecord[]): Promise<DeviceSaveResult> =>
    ipcRenderer.invoke("devices:save", devices) as Promise<DeviceSaveResult>
};

contextBridge.exposeInMainWorld("phoneFarm", phoneFarm);

export type PhoneFarmBridge = typeof phoneFarm;
