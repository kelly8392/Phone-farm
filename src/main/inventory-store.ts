import Database from "better-sqlite3";
import { existsSync, readFileSync } from "node:fs";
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
    const databaseAlreadyExisted = existsSync(options.databasePath);
    this.db = new Database(options.databasePath);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");
    const inventoryTableAlreadyExisted = databaseAlreadyExisted &&
      Boolean(this.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'devices'").get());
    const initialiseSchema = this.db.transaction(() => {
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
        CREATE TABLE IF NOT EXISTS inventory_metadata (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
      `);
      if (!inventoryTableAlreadyExisted) {
        this.db.prepare("INSERT OR REPLACE INTO inventory_metadata (key, value) VALUES (?, '1')").run("legacy_json_migration_pending");
      }
    });
    initialiseSchema();
    try {
      this.migrateLegacyJson(options.legacyJsonPath, inventoryTableAlreadyExisted);
    } catch (error) {
      this.startupError = error instanceof Error ? error : new Error("Inventory migration failed.");
      try {
        this.db.prepare("INSERT OR REPLACE INTO inventory_metadata (key, value) VALUES (?, '1')").run("legacy_json_migration_failed");
      } catch { /* Preserve the original startup error if metadata cannot be written. */ }
    }
  }

  private migrateLegacyJson(legacyJsonPath: string, inventoryTableAlreadyExisted: boolean): void {
    const marker = this.db.prepare("SELECT value FROM inventory_metadata WHERE key = ?").get("legacy_json_imported") as { value: string } | undefined;
    if (marker?.value === "1") return;
    const pending = this.db.prepare("SELECT value FROM inventory_metadata WHERE key = ?").get("legacy_json_migration_pending") as { value: string } | undefined;
    const previousFailure = this.db.prepare("SELECT value FROM inventory_metadata WHERE key = ?").get("legacy_json_migration_failed") as { value: string } | undefined;

    // A database created by an earlier SQLite build may be intentionally empty.
    // Never resurrect records from the retained JSON recovery copy in that case.
    if (inventoryTableAlreadyExisted && pending?.value !== "1" && previousFailure?.value !== "1") {
      this.db.prepare("INSERT OR REPLACE INTO inventory_metadata (key, value) VALUES (?, '1')").run("legacy_json_imported");
      return;
    }

    let source: string;
    try {
      source = readFileSync(legacyJsonPath, "utf8");
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
        this.db.prepare("INSERT OR REPLACE INTO inventory_metadata (key, value) VALUES (?, '1')").run("legacy_json_imported");
        this.db.prepare("DELETE FROM inventory_metadata WHERE key IN (?, ?)").run("legacy_json_migration_pending", "legacy_json_migration_failed");
        return;
      }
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
      this.db.prepare("INSERT OR REPLACE INTO inventory_metadata (key, value) VALUES (?, '1')").run("legacy_json_imported");
      this.db.prepare("DELETE FROM inventory_metadata WHERE key IN (?, ?)").run("legacy_json_migration_pending", "legacy_json_migration_failed");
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
