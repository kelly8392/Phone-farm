# Security and responsible operation

## Authorisation

- Enrol and operate only devices owned by the operator or covered by explicit administrative permission.
- Show the device identity before running any state-changing operation.
- Require an explicit operator action for destructive, privacy-sensitive, or externally visible actions.
- Do not provide mechanisms for bypassing platform verification, rate limits, account safeguards, or anti-abuse systems.

## Secrets and local data

- Never commit API keys, passwords, access tokens, signing keys, or personal device data.
- Keep secrets out of logs and exported diagnostics.
- Prefer operating-system protected credential storage for future secrets.
- Restrict local database and log file permissions to the current user where supported.
- Provide a clear data-export and data-deletion process.

## Task execution

- Use an allowlist of supported diagnostic operations.
- Apply timeouts, cancellation, bounded concurrency, and per-device locks.
- Record who initiated a task, its target device, start/end time, and outcome.
- Do not silently retry operations that may have side effects.

## Release security

- Run dependency and code checks in CI.
- Pin or constrain build tool versions.
- Publish release artifacts only from reviewed, reproducible workflow runs.
- Never store signing secrets in source control.