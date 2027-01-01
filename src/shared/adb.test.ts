import { describe, expect, it } from "vitest";
import { parseAdbDevices, readAdbDevicesWithRetry } from "./adb";

describe("parseAdbDevices", () => {
  it("parses online, offline, and unauthorised devices", () => {
    const devices = parseAdbDevices(
      "List of devices attached\nABC123 device product:foo model:Pixel_7 transport_id:1\nXYZ456 offline\nUSB789 unauthorized",
      "2026-12-31T00:00:00.000Z"
    );

    expect(devices).toHaveLength(3);
    expect(devices[0]).toMatchObject({ serial: "ABC123", model: "Pixel 7", connectionState: "online" });
    expect(devices[1]?.connectionState).toBe("offline");
    expect(devices[2]?.connectionState).toBe("unauthorised");
  });

  it("ignores daemon chatter and empty lines", () => {
    expect(parseAdbDevices("* daemon started successfully *\nList of devices attached\n\n")).toEqual([]);
  });
});

describe("readAdbDevicesWithRetry", () => {
  it("retries one transient failure and returns the next successful result", async () => {
    let calls = 0;
    const waits: number[] = [];
    const result = await readAdbDevicesWithRetry(
      async () => {
        calls += 1;
        if (calls === 1) throw new Error("temporary ADB failure");
        return "List of devices attached\\n";
      },
      async (milliseconds) => { waits.push(milliseconds); }
    );
    expect(result).toContain("List of devices attached");
    expect(calls).toBe(2);
    expect(waits).toEqual([500]);
  });

  it("does not retry when the ADB executable is missing", async () => {
    let calls = 0;
    let waits = 0;
    const missing = Object.assign(new Error("not found"), { code: "ENOENT" });
    await expect(readAdbDevicesWithRetry(
      async () => { calls += 1; throw missing; },
      async () => { waits += 1; }
    )).rejects.toBe(missing);
    expect(calls).toBe(1);
    expect(waits).toBe(0);
  });
  it("stops after two failed attempts and returns the final error", async () => {
    let calls = 0;
    const finalError = new Error("ADB unavailable");
    await expect(readAdbDevicesWithRetry(
      async () => {
        calls += 1;
        throw calls === 1 ? new Error("temporary failure") : finalError;
      },
      async () => undefined
    )).rejects.toBe(finalError);
    expect(calls).toBe(2);
  });
});
