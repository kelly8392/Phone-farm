import { describe, expect, it } from "vitest";
import { canRunReadOnlyDiagnostics, isValidDeviceRecord, isValidDeviceSerial, normaliseSerial } from "./device";

describe("device helpers", () => {
  it("normalises serial whitespace", () => {
    expect(normaliseSerial("  emulator-5554  ")).toBe("emulator-5554");
  });

  it("rejects empty and multiline serials", () => {
    expect(isValidDeviceSerial("   ")).toBe(false);
    expect(isValidDeviceSerial("device\nmalicious")).toBe(false);
  });

  it("validates device records and bounds user-controlled metadata", () => {
    const valid = {
      id: "usb-1", serial: "USB-1", model: "Pixel 8", androidVersion: "15",
      connectionState: "online", groupIds: ["QA"], labels: ["bench"],
      firstSeenAt: "2026-01-01T00:00:00.000Z", lastSeenAt: "2026-01-02T00:00:00.000Z"
    };
    expect(isValidDeviceRecord(valid)).toBe(true);
    expect(isValidDeviceRecord({ ...valid, labels: Array(51).fill("label") })).toBe(false);
    expect(isValidDeviceRecord({ ...valid, serial: "bad\nserial" })).toBe(false);
    expect(isValidDeviceRecord({ ...valid, model: "x".repeat(161) })).toBe(false);
  });

  it("allows read-only diagnostics only for online devices", () => {
    expect(canRunReadOnlyDiagnostics("online")).toBe(true);
    expect(canRunReadOnlyDiagnostics("offline")).toBe(false);
    expect(canRunReadOnlyDiagnostics("unauthorised")).toBe(false);
  });
});