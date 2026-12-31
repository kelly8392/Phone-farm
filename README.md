# PHONE FARM

A Windows-first desktop control centre for **authorised Android device management, testing, and fleet operations**.

## Project status

This repository is the source of truth. Development, CI, build artifacts, and releases are managed through GitHub. The desktop application is designed to run locally on the operator's Windows computer; GitHub is not used as a 24/7 device-control server.

> **Capacity target:** the data model is designed with a long-term goal of registering up to 100,000 device records. This is an architectural target, not a claim that one PC can connect to or operate 100,000 physical devices simultaneously. Concurrent control capacity must be measured on real hardware.

## Scope

- Register and organise authorised Android devices.
- Discover connected devices through Android Debug Bridge (ADB).
- Display connection and basic device-health status.
- Organise devices into groups and label them.
- Queue safe, operator-approved diagnostic and maintenance tasks.
- Keep an auditable local activity log.
- Export fleet inventory and diagnostic reports.
- Build a downloadable Windows installer through GitHub Actions.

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

See [docs/architecture.md](docs/architecture.md), [docs/security.md](docs/security.md), and [docs/roadmap.md](docs/roadmap.md).

## Current limitations

The initial repository foundation does not yet provide a production-ready device-control engine or a validated 100,000-device deployment. ADB discovery, local persistence, task execution, and performance limits will be implemented and tested in phases.