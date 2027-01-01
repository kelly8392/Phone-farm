import { app, BrowserWindow, ipcMain } from "electron";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { readFile, mkdir, rename, writeFile } from "node:fs/promises";
import { parseAdbDevices } from "../shared/adb";
import { isValidDeviceRecord, isValidDeviceSerial } from "../shared/device";
import { mapWithConcurrency } from "../shared/concurrency";
import { FleetTaskEngine, type FleetTaskSnapshot } from "../shared/task-engine";

const execFileAsync = promisify(execFile);
const deviceStorePath = () => join(app.getPath("userData"), "devices.json");
const activityStorePath = () => join(app.getPath("userData"), "activity.json");
const taskStorePath = () => join(app.getPath("userData"), "tasks.json");
type ActivityRecord = { id: string; kind: "device-diagnostics"; serial: string; status: "success" | "failed"; message: string; createdAt: string };
let activityWriteQueue: Promise<void> = Promise.resolve();
let deviceWriteQueue: Promise<void> = Promise.resolve();
let taskWriteQueue: Promise<void> = Promise.resolve();
const fleetTaskEngine = new FleetTaskEngine(3, 500, 1_000, (tasks) => { void persistTaskHistory(tasks).catch(() => undefined); });

async function readAdbDeviceList(): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const { stdout } = await execFileAsync("adb", ["devices", "-l"], {
        timeout: 10_000,
        maxBuffer: 1024 * 1024,
        windowsHide: true
      });
      return stdout;
    } catch (error) {
      lastError = error;
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") throw error;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw lastError;
}

async function persistTaskHistory(tasks: FleetTaskSnapshot[]): Promise<void> {
  const operation = taskWriteQueue.then(async () => {
    const target = taskStorePath();
    const temporary = target + ".tmp";
    await mkdir(app.getPath("userData"), { recursive: true });
    await writeFile(temporary, JSON.stringify(tasks.slice(-1_000), null, 2), "utf8");
    await rename(temporary, target);
  });
  taskWriteQueue = operation.catch(() => undefined);
  await operation;
}

async function restoreTaskHistory(): Promise<void> {
  await taskWriteQueue;
  try {
    const parsed: unknown = JSON.parse(await readFile(taskStorePath(), "utf8"));
    if (Array.isArray(parsed)) fleetTaskEngine.restore(parsed as FleetTaskSnapshot[]);
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) {
      // Preserve a corrupt history file for inspection; start with an empty in-memory queue.
    }
  }
}

async function appendActivity(records: ActivityRecord[]): Promise<void> {
  const operation = activityWriteQueue.then(async () => {
    let current: ActivityRecord[] = [];
    try {
      const parsed: unknown = JSON.parse(await readFile(activityStorePath(), "utf8"));
      if (Array.isArray(parsed)) current = parsed.filter((item): item is ActivityRecord =>
        Boolean(item && typeof item === "object" && typeof item.id === "string" && item.kind === "device-diagnostics" &&
          typeof item.serial === "string" && (item.status === "success" || item.status === "failed") &&
          typeof item.message === "string" && typeof item.createdAt === "string"));
    } catch { /* Start a fresh bounded log if no readable history exists. */ }
    const next = [...current, ...records].slice(-10_000);
    const target = activityStorePath();
    const temporary = target + ".tmp";
    await mkdir(app.getPath("userData"), { recursive: true });
    await writeFile(temporary, JSON.stringify(next, null, 2), "utf8");
    await rename(temporary, target);
  });
  activityWriteQueue = operation.catch(() => undefined);
  await operation;
}



ipcMain.handle("activity:load", async () => {
  await activityWriteQueue;
  try {
    const parsed: unknown = JSON.parse(await readFile(activityStorePath(), "utf8"));
    if (!Array.isArray(parsed)) return { ok: false as const, records: [], error: "Activity history has an invalid format." };
    const records = parsed.filter((item): item is ActivityRecord =>
      Boolean(item && typeof item === "object" && typeof item.id === "string" && item.kind === "device-diagnostics" &&
        typeof item.serial === "string" && (item.status === "success" || item.status === "failed") &&
        typeof item.message === "string" && typeof item.createdAt === "string"));
    return { ok: true as const, records: records.slice(-500).reverse() };
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return { ok: true as const, records: [] };
    return { ok: false as const, records: [], error: "Could not read activity history." };
  }
});

ipcMain.handle("devices:load", async () => {
  try {
    const raw = await readFile(deviceStorePath(), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length > 100_000 || !parsed.every(isValidDeviceRecord)) {
      return { ok: false as const, devices: [], error: "The local device inventory is invalid. The original file was left untouched." };
    }
    return { ok: true as const, devices: parsed };
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return { ok: true as const, devices: [] };
    }
    return { ok: false as const, devices: [], error: "Could not read the local device inventory." };
  }
});

ipcMain.handle("devices:save", async (_event, input: unknown) => {
  if (!Array.isArray(input) || input.length > 100_000 || !input.every(isValidDeviceRecord)) {
    return { ok: false as const, error: "Invalid device inventory; nothing was saved." };
  }
  const operation = deviceWriteQueue.then(async () => {
    const target = deviceStorePath();
    const temporary = target + ".tmp";
    await mkdir(app.getPath("userData"), { recursive: true });
    await writeFile(temporary, JSON.stringify(input, null, 2), "utf8");
    await rename(temporary, target);
  });
  deviceWriteQueue = operation.catch(() => undefined);
  try {
    await operation;
    return { ok: true as const };
  } catch {
    return { ok: false as const, error: "Could not save the local device inventory." };
  }
});

ipcMain.handle("devices:diagnose", async (_event, input: unknown) => {
  if (!Array.isArray(input) || input.length > 100 || !input.every((serial) => typeof serial === "string" && isValidDeviceSerial(serial))) {
    return { ok: false as const, error: "Select up to 100 valid device serials for diagnostics.", results: [] };
  }

  try {
    const { stdout } = await execFileAsync("adb", ["devices", "-l"], {
      timeout: 10_000,
      maxBuffer: 1024 * 1024,
      windowsHide: true
    });
    const onlineSerials = new Set(parseAdbDevices(stdout)
      .filter((device) => device.connectionState === "online")
      .map((device) => device.serial));
    const serials = Array.from(new Set(input as string[]));

    const results = await mapWithConcurrency(serials, 3, async (serial) => {
      if (!onlineSerials.has(serial)) {
        return { serial, ok: false as const, error: "Device is not currently authorised and online." };
      }
      try {
        const options = { timeout: 8_000, maxBuffer: 64 * 1024, windowsHide: true };
        const [modelResult, versionResult] = await Promise.all([
          execFileAsync("adb", ["-s", serial, "shell", "getprop", "ro.product.model"], options),
          execFileAsync("adb", ["-s", serial, "shell", "getprop", "ro.build.version.release"], options)
        ]);
        return {
          serial,
          ok: true as const,
          model: modelResult.stdout.trim().slice(0, 160),
          androidVersion: versionResult.stdout.trim().slice(0, 40)
        };
      } catch {
        return { serial, ok: false as const, error: "Read-only device diagnostics failed or timed out." };
      }
    });
    try {
      const createdAt = new Date().toISOString();
      await appendActivity(results.map((item) => ({
        id: randomUUID(),
        kind: "device-diagnostics" as const,
        serial: item.serial,
        status: item.ok ? "success" as const : "failed" as const,
        message: item.ok ? [item.model, item.androidVersion ? "Android " + item.androidVersion : ""].filter(Boolean).join(" · ") : item.error,
        createdAt
      })));
    } catch { /* Device results remain available if local audit storage fails. */ }
    return { ok: true as const, results };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown ADB error";
    return {
      ok: false as const,
      results: [],
      error: message.includes("ENOENT")
        ? "ADB was not found. Install Android Platform Tools and add adb to your PATH."
        : "Could not refresh the authorised online device list."
    };
  }
});

ipcMain.handle("tasks:list", () => ({ ok: true as const, tasks: fleetTaskEngine.list() }));

ipcMain.handle("tasks:cancel", (_event, input: unknown) => {
  if (typeof input !== "string" || input.length > 160) {
    return { ok: false as const, error: "Invalid task identifier." };
  }
  const cancelled = fleetTaskEngine.cancel(input);
  return cancelled
    ? { ok: true as const, tasks: fleetTaskEngine.list() }
    : { ok: false as const, error: "Task could not be cancelled; it may already be finished." };
});

ipcMain.handle("tasks:diagnose", async (_event, input: unknown) => {
  if (!Array.isArray(input) || input.length < 1 || input.length > 100 ||
      !input.every((serial) => typeof serial === "string" && isValidDeviceSerial(serial))) {
    return { ok: false as const, error: "Select between 1 and 100 valid device serials." };
  }

  try {
    const serials = Array.from(new Set(input as string[]));
    const activeTasks = fleetTaskEngine.list().filter((task) => task.status === "queued" || task.status === "running");
    if (activeTasks.length + serials.length > 500) {
      return { ok: false as const, error: "The task queue has insufficient free capacity for this batch." };
    }
    const activeLabels = new Set(activeTasks.map((task) => task.label));
    if (serials.some((serial) => activeLabels.has("Read-only diagnostics · " + serial))) {
      return { ok: false as const, error: "A diagnostics task is already queued or running for one of these devices." };
    }
    const created = serials.map((serial) => fleetTaskEngine.enqueue(
      "Read-only diagnostics · " + serial,
      async (signal) => {
        try {
          if (signal.aborted) throw new Error("Task cancelled.");
          const { stdout } = await execFileAsync("adb", ["devices", "-l"], {
            timeout: 10_000, maxBuffer: 1024 * 1024, windowsHide: true, signal
          });
          const online = parseAdbDevices(stdout).some((device) =>
            device.serial === serial && device.connectionState === "online");
          if (!online) throw new Error("Device is not currently authorised and online.");

          const options = { timeout: 8_000, maxBuffer: 64 * 1024, windowsHide: true, signal };
          const [modelResult, versionResult] = await Promise.all([
            execFileAsync("adb", ["-s", serial, "shell", "getprop", "ro.product.model"], options),
            execFileAsync("adb", ["-s", serial, "shell", "getprop", "ro.build.version.release"], options)
          ]);
          await appendActivity([{
            id: randomUUID(), kind: "device-diagnostics", serial, status: "success",
            message: [modelResult.stdout.trim().slice(0, 160), versionResult.stdout.trim() ? "Android " + versionResult.stdout.trim().slice(0, 40) : ""].filter(Boolean).join(" · "),
            createdAt: new Date().toISOString()
          }]);
        } catch (error) {
          if (!signal.aborted) {
            await appendActivity([{
              id: randomUUID(), kind: "device-diagnostics", serial, status: "failed",
              message: error instanceof Error ? error.message.slice(0, 300) : "Read-only diagnostics failed.",
              createdAt: new Date().toISOString()
            }]).catch(() => undefined);
          }
          throw error;
        }
      },
      serial
    ));
    return { ok: true as const, tasks: created, allTasks: fleetTaskEngine.list() };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Could not queue diagnostics." };
  }
});

ipcMain.handle("devices:discover", async () => {
  try {
    const stdout = await readAdbDeviceList();
    return { ok: true as const, devices: parseAdbDevices(stdout) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown ADB error";
    return {
      ok: false as const,
      devices: [],
      error: message.includes("ENOENT")
        ? "ADB was not found. Install Android Platform Tools and add adb to your PATH."
        : message
    };
  }
});

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: "#0b1220",
    title: "PHONE FARM",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void window.loadFile(join(__dirname, "../renderer/index.html"));
  }
}

app.whenReady().then(async () => {
  await restoreTaskHistory();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
