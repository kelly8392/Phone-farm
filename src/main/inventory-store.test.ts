import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { InventoryStore } from "./inventory-store";
import type { DeviceRecord } from "../shared/device";

const folders: string[] = [];
function setup() {
  const folder = mkdtempSync(join(tmpdir(), "phone-farm-inventory-"));
  folders.push(folder);
  return { folder, databasePath: join(folder, "devices.sqlite"), legacyJsonPath: join(folder, "devices.json") };
}
function record(index: number): DeviceRecord {
  return {
    id: "device-" + index,
    serial: "USB-" + index,
    connectionState: index % 2 ? "online" : "offline",
    groupIds: index % 2 ? ["QA"] : ["Lab"],
    labels: ["test"],
    firstSeenAt: "2027-01-01T00:00:00.000Z",
    lastSeenAt: "2027-01-01T00:00:00.000Z",
    model: index % 2 ? "Pixel" : "Galaxy"
  };
}
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

describe("SQLite inventory store", () => {
  it("imports valid legacy JSON once and leaves the source file unchanged", () => {
    const paths = setup();
    const legacy = [record(1), record(2)];
    const original = JSON.stringify(legacy, null, 2);
    writeFileSync(paths.legacyJsonPath, original, "utf8");

    const store = new InventoryStore(paths);
    expect(store.load()).toEqual(legacy);
    expect(readFileSync(paths.legacyJsonPath, "utf8")).toBe(original);
    store.close();
  });

  it("does not resurrect a retained JSON backup after the SQLite inventory is intentionally emptied", () => {
    const paths = setup();
    writeFileSync(paths.legacyJsonPath, JSON.stringify([record(1)]), "utf8");
    const first = new InventoryStore(paths);
    expect(first.load()).toHaveLength(1);
    first.save([]);
    first.close();

    const second = new InventoryStore(paths);
    expect(second.load()).toEqual([]);
    second.close();
  });

  it("retries a failed legacy migration after the source JSON is repaired", () => {
    const paths = setup();
    writeFileSync(paths.legacyJsonPath, JSON.stringify([{ id: "invalid" }]), "utf8");
    const first = new InventoryStore(paths);
    expect(() => first.load()).toThrow(/Legacy device inventory is invalid/);
    first.close();

    writeFileSync(paths.legacyJsonPath, JSON.stringify([record(7)]), "utf8");
    const second = new InventoryStore(paths);
    expect(second.load()).toEqual([record(7)]);
    second.close();
  });

  it("imports the JSON backup when an interrupted first startup left an empty SQLite file", () => {
    const paths = setup();
    writeFileSync(paths.databasePath, "");
    const legacy = [record(9)];
    writeFileSync(paths.legacyJsonPath, JSON.stringify(legacy), "utf8");

    const store = new InventoryStore(paths);
    expect(store.load()).toEqual(legacy);
    store.close();
  });

  it("does not overwrite a populated database from a stale JSON backup", () => {
    const paths = setup();
    writeFileSync(paths.legacyJsonPath, JSON.stringify([record(1)]), "utf8");
    const first = new InventoryStore(paths);
    first.save([record(2)]);
    first.close();

    const second = new InventoryStore(paths);
    expect(second.load()).toEqual([record(2)]);
    second.close();
  });

  it("rejects invalid legacy data without deleting or modifying the source", () => {
    const paths = setup();
    const original = JSON.stringify([{ id: "broken" }]);
    writeFileSync(paths.legacyJsonPath, original, "utf8");
    const store = new InventoryStore(paths);
    expect(() => store.load()).toThrow(/Legacy device inventory is invalid/);
    expect(() => store.save([record(3)])).toThrow(/Legacy device inventory is invalid/);
    expect(readFileSync(paths.legacyJsonPath, "utf8")).toBe(original);
    store.close();
  });

  it("round-trips a large inventory transactionally", () => {
    const paths = setup();
    const records = Array.from({ length: 10_000 }, (_, index) => record(index));
    const store = new InventoryStore(paths);
    store.save(records);
    expect(store.load()).toEqual(records);
    store.close();
  });

  it("rolls back a failed save and preserves the previous inventory", () => {
    const paths = setup();
    const store = new InventoryStore(paths);
    store.save([record(1)]);
    const duplicateSerial = { ...record(2), serial: record(1).serial };
    expect(() => store.save([record(2), duplicateSerial])).toThrow();
    expect(store.load()).toEqual([record(1)]);
    store.close();
  });
});
