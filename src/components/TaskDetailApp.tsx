"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { StatusBadge } from "./StatusBadge";
import type { Task } from "@/lib/types";

function useDashboardToken() {
  const [token, setToken] = useState("");

  useEffect(() => {
    setToken(localStorage.getItem("LOCAL_DASHBOARD_TOKEN") ?? "");
  }, []);

  const saveToken = (next: string) => {
    setToken(next);
    localStorage.setItem("LOCAL_DASHBOARD_TOKEN", next);
  };

  return { token, saveToken };
}

function mutationHeaders(token: string) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers["x-local-dashboard-token"] = token;
  return headers;
}

function fmt(value: string | number | null | undefined) {
  return value === null || value === undefined || value === "" ? "-" : value;
}

export function TaskDetailApp({ taskId }: { taskId: string }) {
  const { token, saveToken } = useDashboardToken();
  const [task, setTask] = useState<Task | null>(null);
  const [logs, setLogs] = useState("");
  const [error, setError] = useState("");
  const logRef = useRef<HTMLPreElement | null>(null);

  const refresh = useCallback(async () => {
    const [taskResponse, logsResponse] = await Promise.all([
      fetch(`/api/tasks/${taskId}`, { cache: "no-store" }),
      fetch(`/api/tasks/${taskId}/logs`, { cache: "no-store" })
    ]);

    if (taskResponse.ok) {
      const body = (await taskResponse.json()) as { task: Task };
      setTask(body.task);
    }

    if (logsResponse.ok) {
      const body = (await logsResponse.json()) as { logs: string };
      setLogs(body.logs);
    }
  }, [taskId]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 1000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [logs]);

  async function mutate(path: string) {
    setError("");
    const response = await fetch(path, {
      method: "POST",
      headers: mutationHeaders(token)
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? `Request failed: ${path}`);
    }

    await refresh();
  }

  const canCancel = task?.status === "queued" || task?.status === "running";
  const canRetry = task ? ["failed", "cancelled"].includes(task.status) : false;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link className="text-sm text-teal-200 hover:text-teal-100" href="/">
            Back to dashboard
          </Link>
          <h1 className="mt-2 text-3xl font-semibold text-white">Task Detail</h1>
          <p className="mt-1 font-mono text-sm text-zinc-400">{taskId}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="rounded-md border border-white/15 px-3 py-2 text-sm text-white hover:bg-white/10" onClick={() => void refresh()}>
            Refresh
          </button>
          {canCancel ? (
            <button className="rounded-md border border-rose-300/40 px-3 py-2 text-sm text-rose-100 hover:bg-rose-300/10" onClick={() => void mutate(`/api/tasks/${taskId}/cancel`)}>
              Cancel
            </button>
          ) : null}
          {canRetry ? (
            <button className="rounded-md border border-teal-300/40 px-3 py-2 text-sm text-teal-100 hover:bg-teal-300/10" onClick={() => void mutate(`/api/tasks/${taskId}/retry`)}>
              Retry
            </button>
          ) : null}
        </div>
      </header>

      <div className="rounded-md border border-white/10 bg-white/[0.04] p-3">
        <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-400">API token</label>
        <input
          className="mt-2 w-full rounded-md border border-white/10 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-teal-300"
          placeholder="LOCAL_DASHBOARD_TOKEN"
          type="password"
          value={token}
          onChange={(event) => saveToken(event.target.value)}
        />
      </div>

      {error ? <div className="rounded-md border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-100">{error}</div> : null}

      {task ? (
        <section className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <aside className="rounded-md border border-white/10 bg-panel/80 p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-white">Status</h2>
              <StatusBadge status={task.status} />
            </div>
            <dl className="mt-4 grid gap-3 text-sm">
              <Info label="CWD" value={task.cwd} />
              <Info label="Speed Mode" value={task.speed_mode === "fast" ? "Fast" : "Default"} />
              <Info label="Codex Question" value={task.clarification} />
              <Info label="Session ID" value={task.session_id} />
              <Info label="Tokens Used" value={task.tokens_used?.toLocaleString()} />
              <Info label="Exit Code" value={task.exit_code} />
              <Info label="PID" value={task.pid} />
              <Info label="Created" value={task.created_at} />
              <Info label="Started" value={task.started_at} />
              <Info label="Finished" value={task.finished_at} />
              <Info label="Error" value={task.error} />
            </dl>
          </aside>

          <section className="grid gap-4">
            <div className="rounded-md border border-white/10 bg-panel/80 p-4">
              <h2 className="text-lg font-semibold text-white">Prompt</h2>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-zinc-200">{task.prompt}</p>
            </div>
            <div className="rounded-md border border-white/10 bg-black/70 p-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-white">Realtime Logs</h2>
                <span className="text-xs text-zinc-500">polling every 1s</span>
              </div>
              <pre ref={logRef} className="mt-3 max-h-[34rem] overflow-auto rounded-md border border-white/10 bg-black p-3 font-mono text-xs leading-5 text-zinc-100">
                {logs || "No logs yet."}
              </pre>
            </div>
          </section>
        </section>
      ) : (
        <div className="rounded-md border border-white/10 bg-panel/80 p-4 text-sm text-zinc-300">Loading task...</div>
      )}
    </main>
  );
}

function Info({ label, value }: { label: string; value: string | number | null | undefined }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-zinc-500">{label}</dt>
      <dd className="mt-1 break-words text-zinc-200">{fmt(value)}</dd>
    </div>
  );
}
