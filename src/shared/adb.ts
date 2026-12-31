import type { DeviceConnectionState, DeviceRecord } from "./device";

export function parseAdbDevices(output: string, now = new Date().toISOString()): DeviceRecord[] {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) =>
      line.length > 0 &&
      !line.startsWith("*") &&
      line !== "List of devices attached" &&
      !line.startsWith("adb server is")
    )
    .flatMap((line) => {
      const [serial, rawState, ...details] = line.split(/\s+/);
      if (!serial || !rawState) return [];

      const connectionState: DeviceConnectionState =
        rawState === "device" ? "online" :
        rawState === "offline" ? "offline" :
        rawState === "unauthorized" ? "unauthorised" : "unknown";
      const modelToken = details.find((part) => part.startsWith("model:"));
      const model = modelToken?.slice("model:".length).replace(/_/g, " ");

      return [{
        id: serial,
        serial,
        ...(model ? { model } : {}),
        connectionState,
        groupIds: [],
        labels: [],
        firstSeenAt: now,
        lastSeenAt: now
      }];
    });
}
