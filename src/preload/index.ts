import { contextBridge, ipcRenderer } from "electron";
import type { DeviceRecord } from "../shared/device";

export type DeviceDiscoveryResult =
  | { ok: true; devices: DeviceRecord[] }
  | { ok: false; devices: []; error: string };

const phoneFarm = {
  appName: "PHONE FARM",
  version: "0.1.0",
  runtime: "local" as const,
  discoverDevices: (): Promise<DeviceDiscoveryResult> =>
    ipcRenderer.invoke("devices:discover") as Promise<DeviceDiscoveryResult>
};

contextBridge.exposeInMainWorld("phoneFarm", phoneFarm);

export type PhoneFarmBridge = typeof phoneFarm;