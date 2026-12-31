import { app, BrowserWindow, ipcMain } from "electron";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { parseAdbDevices } from "../shared/adb";

const execFileAsync = promisify(execFile);

ipcMain.handle("devices:discover", async () => {
  try {
    const { stdout } = await execFileAsync("adb", ["devices", "-l"], {
      timeout: 10_000,
      maxBuffer: 1024 * 1024,
      windowsHide: true
    });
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

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});