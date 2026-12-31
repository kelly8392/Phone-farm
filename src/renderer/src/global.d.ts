import type { PhoneFarmBridge } from "../../preload/index";

declare global {
  interface Window {
    phoneFarm: PhoneFarmBridge;
  }
}

export {};
