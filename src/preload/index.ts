import { contextBridge, ipcRenderer } from "electron";
import type { DeviceRecord } from "../shared/device";

export type DeviceDiscoveryResult =
  | { ok: true; devices: DeviceRecord[] }
  | { ok: false; devices: []; error: string };

export type DeviceStoreResult =
  | { ok: true; devices: DeviceRecord[] }
  | { ok: false; devices: []; error: string };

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
  saveDevices: (devices: DeviceRecord[]): Promise<DeviceSaveResult> =>
    ipcRenderer.invoke("devices:save", devices) as Promise<DeviceSaveResult>
};

contextBridge.exposeInMainWorld("phoneFarm", phoneFarm);

export type PhoneFarmBridge = typeof phoneFarm;
