import Database from "better-sqlite3";
import { readFile } from "node:fs/promises";
import { isValidDeviceRecord, type DeviceRecord } from "../shared/device";

type InventoryDatabase = InstanceType<typeof Database>;

export interface InventoryStoreOptions {
  databasePath: string;
  legacyJsonPath: string;
}

/**
 * Local SQLite inventory with a non-destructive one-time import from devices.json.
 * The JSON source is deliberately retained as a recovery copy after migration.
 */
export class InventoryStore {
  private readonly db: InventoryDatabase;
  private startupError: Error | null = null;

  constructor(options: InventoryStoreOptions) {
    this.db = new Database(options.databasePath);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS devices (
        id TEXT PRIMARY KEY NOT NULL,
        serial TEXT NOT NULL UNIQUE,
        connection_state TEXT NOT NULL,
        archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
        model TEXT,
        display_name TEXT,
        record_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_devices_connection_state ON devices(connection_state);
      CREATE INDEX IF NOT EXISTS idx_devices_archived ON devices(archived);
      CREATE INDEX IF NOT EXISTS idx_devices_model ON devices(model);
      CREATE INDEX IF NOT EXISTS idx_devices_display_name ON devices(display_name);
    `);
    try {
      this.migrateLegacyJson(options.legacyJsonPath);
    } catch (error) {
      this.startupError = error instanceof Error ? error : new Error("Inventory migration failed.");
    }
  }

  private migrateLegacyJson(legacyJsonPath: string): void {
    const count = this.db.prepare("SELECT COUNT(*) AS count FROM devices").get() as { count: number };
    if (count.count > 0) return;

    let source: string;
    try {
      // Constructor is synchronous, so use the synchronous filesystem API only for this small startup import.
      const fs = require("node:fs") as typeof import("node:fs");
      source = fs.readFileSync(legacyJsonPath, "utf8");
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return;
      throw error;
    }

    const parsed: unknown = JSON.parse(source);
    if (!Array.isArray(parsed) || parsed.length > 100_000 || !parsed.every(isValidDeviceRecord)) {
      throw new Error("Legacy device inventory is invalid. The original JSON file was preserved and was not imported.");
    }

    const insert = this.db.prepare(`
      INSERT INTO devices (id, serial, connection_state, archived, model, display_name, record_json, updated_at)
      VALUES (@id, @serial, @connectionState, @archived, @model, @displayName, @recordJson, @updatedAt)
    `);
    const importAll = this.db.transaction((records: DeviceRecord[]) => {
      for (const record of records) {
        insert.run({
          id: record.id,
          serial: record.serial,
          connectionState: record.connectionState,
          archived: record.archived ? 1 : 0,
          model: record.model ?? null,
          displayName: record.displayName ?? null,
          recordJson: JSON.stringify(record),
          updatedAt: new Date().toISOString()
        });
      }
    });
    importAll(parsed);
  }

  load(): DeviceRecord[] {
    if (this.startupError) throw this.startupError;
    const rows = this.db.prepare("SELECT record_json FROM devices ORDER BY rowid").all() as Array<{ record_json: string }>;
    const records = rows.map((row) => JSON.parse(row.record_json) as unknown);
    if (records.length > 100_000 || !records.every(isValidDeviceRecord)) {
      throw new Error("The SQLite device inventory failed validation. No records were changed.");
    }
    return records;
  }

  save(records: DeviceRecord[]): void {
    if (this.startupError) throw this.startupError;
    if (records.length > 100_000 || !records.every(isValidDeviceRecord)) {
      throw new Error("Invalid device inventory; nothing was saved.");
    }
    const clear = this.db.prepare("DELETE FROM devices");
    const insert = this.db.prepare(`
      INSERT INTO devices (id, serial, connection_state, archived, model, display_name, record_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const replaceAll = this.db.transaction((items: DeviceRecord[]) => {
      clear.run();
      const updatedAt = new Date().toISOString();
      for (const record of items) {
        insert.run(
          record.id, record.serial, record.connectionState, record.archived ? 1 : 0,
          record.model ?? null, record.displayName ?? null, JSON.stringify(record), updatedAt
        );
      }
    });
    replaceAll(records);
  }

  close(): void {
    this.db.close();
  }
}
