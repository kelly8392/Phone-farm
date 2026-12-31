import { describe, expect, it } from "vitest";
import type { DeviceRecord } from "./device";
import { deviceRecordsToCsv, filterDeviceRecords, paginateDeviceRecords } from "./fleet";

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

  it("exports CSV with escaped quotes and stable headers", () => {
    const csv = deviceRecordsToCsv([{ ...devices[0], model: 'Pixel "Pro"' }]);
    expect(csv.split("\r\n")[0]).toBe('"Display name","Model","Serial","Connection","Archived","Groups","Labels","First seen","Last seen"');
    expect(csv).toContain('"Pixel ""Pro"""');
    expect(csv).toContain('"QA","test; owner"');
  });
});
