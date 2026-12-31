# Windows installation and first run

## Download PHONE FARM

1. Open the repository's [Actions page](https://github.com/kelly8392/Phone-farm/actions).
2. Open the latest successful **Windows desktop build**.
3. Download the `phone-farm-windows-installer` artifact and extract the ZIP.
4. Run the included Windows installer.

GitHub Actions artifacts expire after the retention period configured by the workflow. A versioned GitHub Release will be used for longer-term distribution after release signing and release checks are established.

## Install Android Platform Tools

PHONE FARM uses Android Debug Bridge (ADB) for device discovery and read-only diagnostics.

1. Download the official [Android SDK Platform-Tools for Windows](https://developer.android.com/tools/releases/platform-tools).
2. Extract the folder to a stable location, for example `C:\\Android\\platform-tools`.
3. Add that folder to the Windows user or system `PATH`.
4. Open a new terminal and run `adb version` to verify that Windows can find ADB.
5. Enable USB debugging only on Android devices you own or are authorised to administer.
6. Connect a device and approve its USB debugging prompt on the device itself.
7. Open PHONE FARM and choose **Discover Android devices**.

## Diagnostics safety

The diagnostics action refreshes the live ADB device list before it runs. It only targets devices reported as authorised and online, uses fixed read-only `getprop` queries, has per-command timeouts, processes at most 100 devices per batch, and limits concurrency to three devices. It does not execute arbitrary shell commands or modify device settings.

## Data location

The device inventory and diagnostics audit history are stored locally in Electron's per-user application data directory. They are not uploaded to a PHONE FARM server. Back up the local application data directory if you need to preserve the inventory across Windows reinstalls.

## Current limitations

The current registry uses validated JSON files. A migration to indexed SQLite storage is required before claiming production readiness for 100,000 records. The 100,000-record automated test currently covers in-memory filtering and pagination, not long-term disk performance or simultaneous physical-device control.
