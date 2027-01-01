# Architecture

## Design principles

1. **Local-first runtime:** the Windows desktop app and its local services operate on the user's computer.
2. **GitHub-only project lifecycle:** source, issue tracking, CI, build artifacts, and releases live in this repository.
3. **Explicit device authority:** only devices the operator owns or is authorised to manage may be enrolled.
4. **Bounded concurrency:** discovery and task execution use configurable worker pools. Never launch an unbounded job across the entire fleet.
5. **Observable operations:** every task has a state, timestamps, result, and audit record.

## Logical components

- **Desktop shell:** application window, navigation, settings, and operator workflows.
- **Fleet registry:** stable device IDs, serial aliases, labels, groups, last-seen timestamps, and connection state.
- **Device adapter:** isolates ADB commands behind a typed interface. The renderer performs a read-only device scan every 10 seconds, preserves registered metadata, marks missing devices offline, and avoids writes when status is unchanged. Discovery retries once after a transient ADB failure with a 500 ms delay; persistent failures are surfaced to manual discovery without overwriting the last known inventory. Future adapters must pass the same safety and capability checks.
- **Task scheduler:** an in-process queue is wired through typed preload IPC to the desktop task queue. It enforces a maximum of three workers, caps pending work, rejects duplicate active diagnostics per device, supports queued/running/completed/failed/cancelled states, and passes abort signals to bounded ADB child processes, and enforces a 60-second task deadline so stalled jobs are aborted and reported as timed out. Diagnostic success/failure is written to the bounded local audit log. Task lifecycle snapshots are persisted locally with a 1,000-record retention bound; queued or running jobs are restored as cancelled after an interrupted session rather than automatically resumed. Per-device locks and a single bounded retry for transient read-only ADB discovery failures are implemented. Broader maintenance workflows remain outstanding.
- **Local persistence:** the device registry now uses a local SQLite database (`phone-farm.sqlite`) under Electron's per-user application data directory. On first launch with an existing `devices.json`, the app validates and imports the complete inventory in one transaction; the original JSON file is retained unchanged as a recovery copy. SQLite writes replace the inventory transactionally and use indexes for connection state, archive state, model, and display name. The JSON-to-SQLite migration and 10,000-record round-trip tests pass in CI. The packaged Electron app was launched on a Windows runner and created its SQLite database successfully. Physical-device testing remains separate. Task history and diagnostic audit records remain separate bounded JSON stores. Sensitive values must not be stored as plaintext.
- **Telemetry and audit:** the current app persists a bounded JSON audit trail for read-only device diagnostics. General task lifecycle events, structured logging, and diagnostic report export remain planned.

## 100,000 registered-device target

The target concerns stored device records, not 100,000 simultaneous USB connections. Physical connection capacity depends on host controllers, hubs, network topology, device responsiveness, memory, CPU, and operating-system limits.

The application must separate:
- **Registered devices:** records that can be stored and searched.
- **Online devices:** devices currently reachable by the local adapter.
- **Active workers:** devices receiving work at the same time.

Use pagination and indexed queries for large registries. Apply bounded concurrency and back-pressure to all discovery and task operations. Do not claim the target is achieved until repeatable load tests demonstrate it.

## Initial implementation sequence

1. Desktop shell and typed domain models. **Implemented foundation.**
2. Local device inventory persistence. **SQLite implementation added with transactional writes and non-destructive legacy JSON import; CI verification pending.**
3. ADB discovery and read-only device information. **Basic discovery implemented.**
4. Safe task queue, typed IPC, live desktop queue, cancellation, per-device locks, and diagnostic audit records. **Implemented for read-only diagnostics with bounded local task-history persistence and interrupted-session recovery.**
5. Fleet filters, grouping, and export.
6. Windows packaging and CI. **Windows installer artifact builds and uploads successfully.**
7. Hardware-based performance and reliability testing.