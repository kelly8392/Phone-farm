import { describe, expect, it } from "vitest";
import { parseAdbDevices } from "./adb";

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
