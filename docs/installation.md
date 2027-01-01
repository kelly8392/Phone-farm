# Windows installation and first run

## Download PHONE FARM

1. Open the [latest PHONE FARM GitHub Release](https://github.com/kelly8392/Phone-farm/releases/latest).
2. Download the Windows Setup executable to install the desktop app, or download `PHONE-FARM-Portable-Windows-x64.zip` for the portable version.
3. For the installer, run the Setup executable and follow the prompts. For the portable version, extract the ZIP and launch the included executable.

Release assets are versioned and remain available from the Releases page. Do not use temporary Actions artifacts as the normal download route.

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

The device inventory is stored in `phone-farm.sqlite` under Electron's per-user application data directory. If you are upgrading from an older build, the app imports the validated `devices.json` inventory once and keeps that original JSON file unchanged as a recovery copy. Task history and diagnostic audit history remain separate bounded JSON files. These files are not uploaded to a PHONE FARM server. Back up the complete local application data directory before Windows reinstalls.

## Current limitations

The SQLite inventory implementation uses transactional writes and indexed connection-state, archive-state, model, and display-name fields. Windows CI has passed the native Electron rebuild, migration and persistence tests, and a packaged-app startup smoke test that confirms SQLite initialisation. Actual device discovery and diagnostics still require an authorised Android phone connected to the target PC. The 100,000-record target is not certified: hardware and repeatable load testing are still required. The 100,000-record automated test currently covers in-memory filtering and pagination, not long-term disk performance or simultaneous physical-device control.
