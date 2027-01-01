import { describe, expect, it } from "vitest";
import type { DeviceRecord } from "./device";
import { deviceRecordsToCsv, filterDeviceRecords, hasDeviceInventoryChanges, mergeDiscoveredDevices, paginateDeviceRecords } from "./fleet";

const devices: DeviceRecord[] = [
  { id: "a", serial: "USB-001", model: "Pixel 8", connectionState: "online", groupIds: ["QA"], labels: ["test", "owner"], firstSeenAt: "2026-01-01", lastSeenAt: "2026-01-02" },
  { id: "b", serial: "USB-002", model: "Galaxy S24", connectionState: "offline", groupIds: ["Lab"], labels: ["spare"], firstSeenAt: "2026-01-01", lastSeenAt: "2026-01-02" },
  { id: "c", serial: "USB-003", model: "Pixel 6", connectionState: "unauthorised", groupIds: ["QA"], labels: [], firstSeenAt: "2026-01-01", lastSeenAt: "2026-01-02" }
];

describe("fleet helpers", () => {
  it("filters by search, status and group", () => {
    expect(filterDeviceRecords(devices, { search: "pixel", status: "online" })).toHaveLength(1);
    expect(filterDeviceRecords(devices, { group: "QA" })).toHaveLength(2);
    expect(filterDeviceRecords(devices, { search: "spare", status: "offline", group: "Lab" })).toHaveLength(1);
  });

  it("hides archived devices unless explicitly requested", () => {
    const archived = { ...devices[0], archived: true, displayName: "Old test phone" };
    expect(filterDeviceRecords([devices[0], archived], {})).toEqual([devices[0]]);
    expect(filterDeviceRecords([devices[0], archived], { search: "old test" })).toEqual([]);
    expect(filterDeviceRecords([devices[0], archived], { search: "old test", includeArchived: true })).toEqual([archived]);
  });

  it("paginates without returning more than the requested page size", () => {
    expect(paginateDeviceRecords(devices, 1, 2)).toEqual([devices[2]]);
    expect(paginateDeviceRecords(devices, -1, 2)).toEqual(devices.slice(0, 2));
    expect(paginateDeviceRecords(devices, 0, 0)).toEqual([devices[0]]);
  });

  it("neutralises spreadsheet formula prefixes in exported values", () => {
    const csv = deviceRecordsToCsv([{ ...devices[0], model: "=HYPERLINK(\"https://example.com\")" }]);
    expect(csv).toContain('"\'=HYPERLINK(""https://example.com"")"');
  });

  it("preserves operator metadata and marks missing devices offline", () => {
    const current = [{ ...devices[0], displayName: "QA phone", archived: true, androidVersion: "14" }, devices[1]];
    const discovered = [{ ...devices[0], model: "Pixel 8", connectionState: "online" as const }];
    const merged = mergeDiscoveredDevices(current, discovered, "2027-01-01T10:00:00.000Z", false);
    expect(merged[0]).toMatchObject({ displayName: "QA phone", archived: true, groupIds: ["QA"], labels: ["test", "owner"], androidVersion: "14" });
    expect(merged[1]).toMatchObject({ serial: "USB-002", connectionState: "offline" });
  });

  it("keeps last-seen stable during unchanged background monitoring", () => {
    const current = [{ ...devices[0], lastSeenAt: "2026-12-31T08:00:00.000Z" }];
    const discovered = [{ ...devices[0], lastSeenAt: "2027-01-01T10:00:00.000Z" }];
    const merged = mergeDiscoveredDevices(current, discovered, "2027-01-01T10:00:00.000Z", false);
    expect(merged[0]?.lastSeenAt).toBe("2026-12-31T08:00:00.000Z");
    expect(hasDeviceInventoryChanges(current, merged)).toBe(false);
  });

  it("detects reconnection and refreshes last-seen time", () => {
    const current = [{ ...devices[1], connectionState: "offline" as const }];
    const discovered = [{ ...devices[1], connectionState: "online" as const }];
    const merged = mergeDiscoveredDevices(current, discovered, "2027-01-01T10:00:00.000Z", false);
    expect(merged[0]).toMatchObject({ connectionState: "online", lastSeenAt: "2027-01-01T10:00:00.000Z" });
    expect(hasDeviceInventoryChanges(current, merged)).toBe(true);
  });

  it("exports CSV with escaped quotes and stable headers", () => {
    const csv = deviceRecordsToCsv([{ ...devices[0], model: 'Pixel "Pro"' }]);
    expect(csv.split("\r\n")[0]).toBe('"Display name","Model","Serial","Connection","Archived","Groups","Labels","First seen","Last seen"');
    expect(csv).toContain('"Pixel ""Pro"""');
    expect(csv).toContain('"QA","test; owner"');
  });
});
