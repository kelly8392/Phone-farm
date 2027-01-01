# PHONE FARM

**Current development version: 0.2.1**

A Windows-first desktop control centre for **authorised Android device management, testing, and fleet operations**.

## Project status

This repository is the source of truth. Development, CI, build artifacts, and releases are managed through GitHub. The desktop application is designed to run locally on the operator's Windows computer; GitHub is not used as a 24/7 device-control server.

> **Capacity target:** the data model is designed with a long-term goal of registering up to 100,000 device records. This is an architectural target, not a claim that one PC can connect to or operate 100,000 physical devices simultaneously. Concurrent control capacity must be measured on real hardware.

## Scope

- Register and organise authorised Android devices.
- Discover connected devices through Android Debug Bridge (ADB), with automatic 10-second connection monitoring, disconnect/reconnect detection, and one bounded retry for transient discovery failures.
- Display connection and basic device-health status.
- Run allowlisted, read-only model and Android-version diagnostics on authorised online devices, with a maximum of three concurrent device workers and a 100-device batch cap.
- Rename devices, archive or restore records, organise groups and labels, then search and filter the fleet.
- Display large inventories in pages of 100 records.
- Queue operator-approved, read-only diagnostic tasks with live queued/running/completed/failed/cancelled states, cancellation, and a maximum of three concurrent workers.
- Keep a bounded local audit trail of read-only diagnostic results (up to 10,000 stored records).
- Export the filtered device inventory to CSV.
- Build a downloadable Windows installer and portable ZIP through GitHub Actions, then publish both to a versioned GitHub Release.

## Responsible-use boundary

PHONE FARM is for devices and accounts the operator owns or is authorised to administer. It will not implement fake engagement, artificial views/likes/followers, bulk creation of platform accounts, OTP or CAPTCHA bypass, platform anti-abuse evasion, or unauthorised publishing.

## Development

Requirements: Node.js 22 or the version specified by the project toolchain, npm, and Windows for native device integration testing.

```bash
npm install
npm run dev
npm run typecheck
npm run build
```

See [Windows installation](docs/installation.md), [architecture](docs/architecture.md), [security](docs/security.md), and the [roadmap](docs/roadmap.md).

## Current limitations

The current foundation includes ADB discovery, a local SQLite device inventory with transactional writes and a non-destructive one-time import from the previous devices.json file, device groups and labels, search and status/group filters, paginated inventory display, CSV export, a Windows installer and portable package workflow, and automated type-checks/tests. The inventory survives app restarts and retains previously registered devices when they are temporarily disconnected. The local task queue supports read-only diagnostic jobs, live status display, cancellation, queue back-pressure, and up to three concurrent workers. Task lifecycle snapshots are persisted locally (bounded to 1,000 records); queued or running jobs are marked cancelled after an interrupted app session rather than silently resumed. Windows CI has passed the native SQLite rebuild, migration tests, type-check, unit tests, Windows packaging, and packaged-app startup/SQLite smoke test for v0.2.1. Physical Android-device testing remains outstanding. Broader authorised maintenance workflows and hardware performance testing remain future phases. Automatic connection monitoring and bounded ADB discovery retry are implemented and covered by automated tests. The task engine now serialises work per device while allowing separate devices to use independent workers. Automated tests now round-trip 100,000 records through local JSON storage and exercise in-memory filtering/pagination, but full desktop-app performance and real-world hardware capacity are not yet benchmarked; the 100,000-record target is not certified.