import { describe, expect, it } from "vitest";
import type { DeviceRecord } from "./device";
import { isValidDeviceRecord } from "./device";
import { filterDeviceRecords, paginateDeviceRecords } from "./fleet";

describe("large fleet behaviour", () => {
  it("filters and paginates a 100,000-record in-memory inventory without returning the full page", () => {
    const inventory: DeviceRecord[] = Array.from({ length: 100_000 }, (_, index) => ({
      id: "device-" + index,
      serial: "SERIAL-" + index,
      model: index % 2 === 0 ? "Pixel" : "Galaxy",
      connectionState: index % 3 === 0 ? "online" : "offline",
      groupIds: index % 5 === 0 ? ["QA"] : ["General"],
      labels: index % 7 === 0 ? ["bench"] : [],
      firstSeenAt: "2026-01-01T00:00:00.000Z",
      lastSeenAt: "2026-01-02T00:00:00.000Z"
    }));

    const online = filterDeviceRecords(inventory, { status: "online" });
    const page = paginateDeviceRecords(online, 250, 100);

    expect(inventory).toHaveLength(100_000);
    expect(inventory.every(isValidDeviceRecord)).toBe(true);
    expect(online.length).toBeGreaterThan(0);
    expect(page).toHaveLength(100);
    expect(page[0]?.connectionState).toBe("online");
  });
});
