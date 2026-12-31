import { describe, expect, it } from "vitest";
import { canRunReadOnlyDiagnostics, isValidDeviceSerial, normaliseSerial } from "./device";

describe("device helpers", () => {
  it("normalises serial whitespace", () => {
    expect(normaliseSerial("  emulator-5554  ")).toBe("emulator-5554");
  });

  it("rejects empty and multiline serials", () => {
    expect(isValidDeviceSerial("   ")).toBe(false);
    expect(isValidDeviceSerial("device\nmalicious")).toBe(false);
  });

  it("allows read-only diagnostics only for online devices", () => {
    expect(canRunReadOnlyDiagnostics("online")).toBe(true);
    expect(canRunReadOnlyDiagnostics("offline")).toBe(false);
    expect(canRunReadOnlyDiagnostics("unauthorised")).toBe(false);
  });
});