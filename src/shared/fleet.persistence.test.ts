import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isValidDeviceRecord, type DeviceRecord } from "./device";

describe("large fleet persistence", () => {
  it("round-trips 100,000 validated device records through a local JSON file", async () => {
    const directory = await mkdtemp(join(tmpdir(), "phone-farm-scale-"));
    const file = join(directory, "devices.json");
    try {
      const records: DeviceRecord[] = Array.from({ length: 100_000 }, (_, index) => ({
        id: "device-" + index,
        serial: "SERIAL-" + index,
        model: index % 2 === 0 ? "Pixel" : "Galaxy",
        androidVersion: "15",
        connectionState: index % 3 === 0 ? "online" : "offline",
        groupIds: index % 5 === 0 ? ["QA"] : ["General"],
        labels: index % 7 === 0 ? ["bench"] : [],
        firstSeenAt: "2026-01-01T00:00:00.000Z",
        lastSeenAt: "2026-01-02T00:00:00.000Z"
      }));
      await writeFile(file, JSON.stringify(records), "utf8");
      const restored: unknown = JSON.parse(await readFile(file, "utf8"));
      expect(Array.isArray(restored)).toBe(true);
      expect((restored as unknown[]).length).toBe(100_000);
      expect((restored as unknown[]).every(isValidDeviceRecord)).toBe(true);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 30_000);
});
