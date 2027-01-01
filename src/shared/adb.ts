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

/**
 * Retry a transient ADB discovery failure once. The callback should only perform
 * the read-only "adb devices -l" operation; device-control commands are excluded.
 */
export async function readAdbDevicesWithRetry(
  read: () => Promise<string>,
  wait: (milliseconds: number) => Promise<void> = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds))
): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await read();
    } catch (error) {
      lastError = error;
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") throw error;
      if (attempt === 0) await wait(500);
    }
  }
  throw lastError;
}
