# Codex Queue Dashboard

All-in-one local Next.js dashboard for queueing and running Codex CLI tasks sequentially.

## Setup

```bash
pnpm install
```

If `better-sqlite3` reports a missing native binding after install, approve and build it:

```bash
pnpm approve-builds
pnpm rebuild better-sqlite3
```

Optional API guard for mutation routes:

```bash
export LOCAL_DASHBOARD_TOKEN="change-me"
```

Run on all interfaces for LAN access:

```bash
pnpm dev --host 0.0.0.0 --port 8787
```

Open from this machine:

```text
http://localhost:8787
```

Open from another LAN device:

```text
http://<this-machine-lan-ip>:8787
```

## What It Does

- Adds tasks with `cwd`, prompt, and priority.
- Supports per-task `Default` and `Fast` speed modes.
- Stores task history in `./data/codex-queue.db`.
- Writes logs to `./data/logs/<taskId>.log`.
- Runs one task at a time with:

```bash
codex exec "<prompt>"
```

`Default` ignores the user's Codex config while retaining authentication and
uses the `workspace-write` sandbox. `Fast` adds `service_tier="fast"`. This
avoids invalid local `service_tier` values from breaking queued tasks.

- Picks queued tasks by highest priority first, then oldest `created_at`.
- Tracks `queued`, `running`, `success`, `failed`, and `cancelled`.
- Polls task/log APIs every second for realtime-ish updates.
- Parses Codex output for `session id: ...` and `tokens used: 13,887` when available.

## API Token

If `LOCAL_DASHBOARD_TOKEN` is set, all mutation routes require:

```text
x-local-dashboard-token: <token>
```

The dashboard stores this token in browser `localStorage` after you enter it in the API token field.

If `LOCAL_DASHBOARD_TOKEN` is missing, the dashboard shows a warning banner and mutation APIs are open to anyone who can reach the host.

## API Routes

- `GET /api/health`
- `GET /api/tasks`
- `POST /api/tasks`
- `GET /api/tasks/[id]`
- `POST /api/tasks/[id]/cancel`
- `POST /api/tasks/[id]/retry`
- `GET /api/tasks/[id]/logs`
- `POST /api/queue/pause`
- `POST /api/queue/resume`

## MVP Test Checklist

1. Start the app with `pnpm dev --host 0.0.0.0 --port 8787`.
2. Create a task from `/`.
3. Confirm it appears as queued.
4. Confirm the worker changes it to running.
5. Open the task detail page and watch logs update.
6. Confirm the task becomes success when `codex exec` exits `0`.
7. Retry a failed or cancelled task.
8. Cancel a queued or running task.
9. Visit `http://<lan-ip>:8787` from another device on the same LAN.
