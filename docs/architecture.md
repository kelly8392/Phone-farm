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
- **Device adapter:** isolates ADB commands behind a typed interface. Future adapters must pass the same safety and capability checks.
- **Task scheduler:** bounded queue, concurrency limit, cancellation, timeout, retry policy, and per-device lock.
- **Local persistence:** SQLite-backed registry, task history, and settings. Sensitive values must not be stored as plaintext.
- **Telemetry and audit:** structured local logs, diagnostic export, and operator-visible task outcomes.

## 100,000 registered-device target

The target concerns stored device records, not 100,000 simultaneous USB connections. Physical connection capacity depends on host controllers, hubs, network topology, device responsiveness, memory, CPU, and operating-system limits.

The application must separate:
- **Registered devices:** records that can be stored and searched.
- **Online devices:** devices currently reachable by the local adapter.
- **Active workers:** devices receiving work at the same time.

Use pagination and indexed queries for large registries. Apply bounded concurrency and back-pressure to all discovery and task operations. Do not claim the target is achieved until repeatable load tests demonstrate it.

## Initial implementation sequence

1. Desktop shell and typed domain models.
2. Local database and fleet registry.
3. ADB discovery and read-only device information.
4. Safe task queue with cancellation and audit events.
5. Fleet filters, grouping, and export.
6. Windows packaging and CI.
7. Hardware-based performance and reliability testing.