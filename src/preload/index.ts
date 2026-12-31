import { contextBridge } from "electron";

contextBridge.exposeInMainWorld("phoneFarm", {
  appName: "PHONE FARM",
  version: "0.1.0",
  runtime: "local"
});

export type PhoneFarmBridge = {
  appName: string;
  version: string;
  runtime: "local";
};