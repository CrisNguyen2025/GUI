"use client";

import Link from "next/link";
import { FormEvent, KeyboardEvent, useCallback, useEffect, useMemo, useState } from "react";
import { StatusBadge } from "./StatusBadge";
import type { QueueState, SpeedMode, Task } from "@/lib/types";

type TasksResponse = {
  tasks: Task[];
  queue: QueueState;
  tokenConfigured: boolean;
};

type ConnectionStatus = "connected" | "reconnecting";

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

function shortId(id: string) {
  return id.slice(0, 8);
}

function fmt(value: string | number | null | undefined) {
  return value === null || value === undefined || value === "" ? "-" : value;
}

function formatDuration(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds]
    .map((value) => value.toString().padStart(2, "0"))
    .join(":");
}

function TaskTimer({ task }: { task: Task }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (task.status !== "running") return;

    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [task.status]);

  if (!task.started_at) return <>-</>;

  const startedAt = new Date(task.started_at).getTime();
  const endedAt = task.finished_at ? new Date(task.finished_at).getTime() : now;

  return <>{formatDuration(endedAt - startedAt)}</>;
}

export function DashboardApp({ initialCwd }: { initialCwd: string }) {
  const { token, saveToken } = useDashboardToken();
  const [data, setData] = useState<TasksResponse | null>(null);
  const [cwd, setCwd] = useState(initialCwd);
  const [prompt, setPrompt] = useState("");
  const [priority, setPriority] = useState("");
  const [speedMode, setSpeedMode] = useState<SpeedMode>("default");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("reconnecting");
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [questionAnswers, setQuestionAnswers] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/tasks", { cache: "no-store" });
      if (!response.ok) throw new Error(`API returned ${response.status}`);

      const next = (await response.json()) as TasksResponse;
      setData(next);
      setConnectionStatus("connected");
      setLastSyncedAt(new Date());
    } catch {
      setConnectionStatus("reconnecting");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 1000);
    return () => clearInterval(timer);
  }, [refresh]);

  const grouped = useMemo(() => {
    const tasks = data?.tasks ?? [];
    const questions = tasks
      .filter((task) => task.status === "needs_input" && task.clarification)
      .sort((a, b) => {
        const aTime = new Date(a.finished_at ?? a.created_at).getTime();
        const bTime = new Date(b.finished_at ?? b.created_at).getTime();
        return bTime - aTime;
      });

    return {
      queued: tasks.filter((task) => task.status === "queued"),
      running: tasks.find((task) => task.status === "running") ?? null,
      questions,
      latestQuestion: questions[0] ?? null,
      done: tasks
        .filter((task) => ["success", "failed", "cancelled", "needs_input"].includes(task.status))
        .sort((a, b) => {
          const aTime = new Date(a.finished_at ?? a.created_at).getTime();
          const bTime = new Date(b.finished_at ?? b.created_at).getTime();
          return bTime - aTime;
        })
    };
  }, [data?.tasks]);

  const summary = useMemo(() => {
    const tasks = data?.tasks ?? [];
    const tokens = tasks.reduce((sum, task) => sum + (task.tokens_used ?? 0), 0);
    const sessions = tasks.filter((task) => task.session_id).length;
    return { tokens, sessions, total: tasks.length };
  }, [data?.tasks]);

  async function submitTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");

    const response = await fetch("/api/tasks", {
      method: "POST",
      headers: mutationHeaders(token),
      body: JSON.stringify({
        prompt,
        cwd,
        speedMode,
        priority: priority.trim() === "" ? undefined : Number(priority)
      })
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Unable to create task");
    } else {
      setPrompt("");
      await refresh();
    }

    setSubmitting(false);
  }

  function submitPromptOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;

    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }

  function submitAnswerOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;

    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }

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

  async function answerQuestion(taskId: string) {
    const answer = questionAnswers[taskId]?.trim();
    if (!answer) return;

    setError("");
    const response = await fetch(`/api/tasks/${taskId}/answer`, {
      method: "POST",
      headers: mutationHeaders(token),
      body: JSON.stringify({ answer })
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Unable to submit answer");
    } else {
      setQuestionAnswers((answers) => ({ ...answers, [taskId]: "" }));
      await refresh();
    }
  }

  return (
    <main className="flex min-h-screen w-full flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-medium text-teal-200">Local Codex Queue</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-normal text-white">Dashboard</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${
            connectionStatus === "connected"
              ? "border-emerald-300/30 bg-emerald-300/10 text-emerald-100"
              : "border-amber-300/30 bg-amber-300/10 text-amber-100"
          }`}>
            <span className={`h-2.5 w-2.5 rounded-full ${
              connectionStatus === "connected" ? "bg-emerald-300" : "running-dot bg-amber-300"
            }`} />
            <span>{connectionStatus === "connected" ? "Connected" : "Reconnecting"}</span>
            {lastSyncedAt ? (
              <span className="hidden text-xs opacity-70 sm:inline">
                {lastSyncedAt.toLocaleTimeString()}
              </span>
            ) : null}
          </div>
          <button className="rounded-md border border-white/15 px-3 py-2 text-sm text-white transition-colors duration-200 hover:bg-white/10" onClick={() => void refresh()}>
            Refresh
          </button>
          <button className="rounded-md border border-amber-300/40 px-3 py-2 text-sm text-amber-100 transition-colors duration-200 hover:bg-amber-300/10" onClick={() => void mutate("/api/queue/pause")}>
            Pause Queue
          </button>
          <button className="rounded-md border border-emerald-300/40 px-3 py-2 text-sm text-emerald-100 transition-colors duration-200 hover:bg-emerald-300/10" onClick={() => void mutate("/api/queue/resume")}>
            Resume Queue
          </button>
        </div>
      </header>

      {data && !data.tokenConfigured ? (
        <div className="rounded-md border border-amber-400/30 bg-amber-500/10 p-3 text-sm text-amber-100">
          Security notice: <code>LOCAL_DASHBOARD_TOKEN</code> is not set. The queue still works, but mutation API routes are open on your LAN.
        </div>
      ) : (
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
      )}

      {error ? <div className="rounded-md border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-100">{error}</div> : null}

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_15rem]">
        <form className="flex h-full flex-col rounded-md border border-white/10 bg-panel/80 p-4 shadow-2xl shadow-black/20" onSubmit={submitTask}>
          <h2 className="text-lg font-semibold text-white">Add Task</h2>
          <div className="mt-4 grid gap-4">
            <label className="grid gap-2 text-sm text-zinc-300">
              Repo/CWD
              <input
                className="rounded-md border border-white/10 bg-black/30 px-3 py-2 text-white outline-none focus:border-teal-300"
                value={cwd}
                onChange={(event) => setCwd(event.target.value)}
              />
            </label>
            <label className="grid gap-2 text-sm text-zinc-300">
              Prompt
              <textarea
                className="min-h-40 rounded-md border border-white/10 bg-black/30 px-3 py-2 text-white outline-none focus:border-teal-300"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={submitPromptOnEnter}
                placeholder="Ask Codex to run a local task..."
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
              <fieldset className="grid gap-2 text-sm text-zinc-300">
                <legend>Speed Mode</legend>
                <div className="grid grid-cols-2 rounded-md border border-white/10 bg-black/30 p-1">
                  {(["default", "fast"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`rounded px-3 py-2 text-sm font-medium transition-colors duration-200 ${
                        speedMode === mode
                          ? "bg-teal-400 text-slate-950"
                          : "text-zinc-300 hover:bg-white/10"
                      }`}
                      onClick={() => setSpeedMode(mode)}
                    >
                      {mode === "default" ? "Default" : "Fast"}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="grid gap-2 text-sm text-zinc-300">
                Priority
                <input
                  className="rounded-md border border-white/10 bg-black/30 px-3 py-2 text-white outline-none focus:border-teal-300"
                  type="number"
                  value={priority}
                  placeholder="Last"
                  onChange={(event) => setPriority(event.target.value)}
                />
              </label>
            </div>
          </div>
          <div className="mt-auto flex justify-end pt-4">
            <button
              className="rounded-md bg-teal-400 px-4 py-2 text-sm font-semibold text-slate-950 transition-all duration-200 hover:-translate-y-0.5 hover:bg-teal-300 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
              disabled={submitting || !prompt.trim() || !cwd.trim()}
            >
              {submitting ? "Submitting..." : "Submit"}
            </button>
          </div>
        </form>

        <aside className={`h-full min-h-48 rounded-md border bg-panel/80 p-4 transition-colors duration-300 ${
          grouped.running
            ? "running-panel border-sky-400/20"
            : grouped.latestQuestion
              ? "question-panel border-amber-400/30"
              : "border-sky-400/20"
        }`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
              {grouped.running ? <span className="running-dot h-2.5 w-2.5 rounded-full bg-sky-300" /> : null}
              Running
            </h2>
            {grouped.running ? (
              <StatusBadge status="running" />
            ) : grouped.latestQuestion ? (
              <span className="rounded-md border border-amber-300/30 bg-amber-300/10 px-2 py-1 text-xs font-semibold text-amber-200">
                Needs input
              </span>
            ) : null}
          </div>
          {grouped.running ? (
            <div className="panel-enter mt-3">
              <div className="mb-3 h-1 overflow-hidden rounded-full bg-sky-950/80">
                <div className="running-progress h-full w-1/3 rounded-full bg-sky-300" />
              </div>
              <TaskRow task={grouped.running} showActions token={token} onMutate={mutate} />
            </div>
          ) : (
            <p className="mt-3 text-sm text-zinc-400">No running task.</p>
          )}

          {grouped.latestQuestion ? (
            <article className="panel-enter mt-4 rounded-md border border-amber-300/25 bg-amber-400/[0.07] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase text-amber-300">
                    Codex Question
                    {grouped.questions.length > 1 ? ` · ${grouped.questions.length} total` : ""}
                  </p>
                  <Link className="mt-1 block font-mono text-xs text-amber-200 hover:text-amber-100" href={`/tasks/${grouped.latestQuestion.id}`}>
                    {shortId(grouped.latestQuestion.id)}
                  </Link>
                </div>
                <button
                  className="rounded-md border border-teal-300/40 px-2 py-1 text-xs text-teal-100 transition-colors duration-200 hover:bg-teal-300/10"
                  onClick={() => void mutate(`/api/tasks/${grouped.latestQuestion.id}/retry`)}
                >
                  Retry
                </button>
              </div>
              <p className="mt-3 text-sm font-medium leading-6 text-amber-50">
                {grouped.latestQuestion.clarification}
              </p>
              <p className="mt-2 line-clamp-2 text-xs text-zinc-400">
                Task: {grouped.latestQuestion.prompt}
              </p>
              <form
                className="mt-3 grid gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void answerQuestion(grouped.latestQuestion!.id);
                }}
              >
                <textarea
                  className="min-h-20 rounded-md border border-amber-300/20 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-amber-200"
                  placeholder="Trả lời / confirm cho Codex..."
                  value={questionAnswers[grouped.latestQuestion.id] ?? ""}
                  onKeyDown={submitAnswerOnEnter}
                  onChange={(event) =>
                    setQuestionAnswers((answers) => ({
                      ...answers,
                      [grouped.latestQuestion!.id]: event.target.value
                    }))
                  }
                />
                <button
                  className="rounded-md bg-amber-300 px-3 py-2 text-sm font-semibold text-slate-950 transition-colors duration-200 hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={!questionAnswers[grouped.latestQuestion.id]?.trim()}
                >
                  Send Answer
                </button>
              </form>
            </article>
          ) : null}
        </aside>

        <aside className="h-full rounded-md border border-white/10 bg-panel/80 p-4">
          <h2 className="text-lg font-semibold text-white">Queue</h2>
          <dl className="mt-4 grid gap-1 text-sm">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 py-3">
              <dt className="text-zinc-400">Paused</dt>
              <dd className="font-semibold text-white">{data?.queue.paused ? "Yes" : "No"}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-white/10 py-3">
              <dt className="text-zinc-400">Total</dt>
              <dd className="font-semibold text-white">{summary.total}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-white/10 py-3">
              <dt className="text-zinc-400">Sessions</dt>
              <dd className="font-semibold text-white">{summary.sessions}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-3">
              <dt className="text-zinc-400">Tokens</dt>
              <dd className="font-semibold text-white">{summary.tokens.toLocaleString()}</dd>
            </div>
          </dl>
        </aside>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <TaskList title="Queued" tasks={grouped.queued} token={token} onMutate={mutate} />
        <TaskList title="Completed / Failed" tasks={grouped.done} token={token} onMutate={mutate} />
      </section>
    </main>
  );
}

function TaskList({
  title,
  tasks,
  token,
  onMutate
}: {
  title: string;
  tasks: Task[];
  token: string;
  onMutate: (path: string) => Promise<void>;
}) {
  return (
    <section className="rounded-md border border-white/10 bg-panel/80 p-4">
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      <div className="mt-3 grid gap-3">
        {tasks.length ? tasks.map((task) => <TaskRow key={task.id} task={task} token={token} onMutate={onMutate} />) : <p className="text-sm text-zinc-400">No tasks.</p>}
      </div>
    </section>
  );
}

function TaskRow({
  task,
  onMutate
}: {
  task: Task;
  showActions?: boolean;
  token: string;
  onMutate: (path: string) => Promise<void>;
}) {
  const canCancel = task.status === "queued" || task.status === "running";
  const canRetry = ["failed", "cancelled", "needs_input"].includes(task.status);

  return (
    <article className="panel-enter rounded-md border border-white/10 bg-black/20 p-3 transition-colors duration-200 hover:border-white/20 hover:bg-black/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <StatusBadge status={task.status} />
          <Link className="font-mono text-sm text-teal-200 hover:text-teal-100" href={`/tasks/${task.id}`}>
            {shortId(task.id)}
          </Link>
        </div>
        <div className="flex items-center gap-2">
          {canCancel ? (
            <button className="rounded-md border border-rose-300/40 px-2 py-1 text-xs text-rose-100 transition-colors duration-200 hover:bg-rose-300/10" onClick={() => void onMutate(`/api/tasks/${task.id}/cancel`)}>
              Cancel
            </button>
          ) : null}
          {canRetry ? (
            <button className="rounded-md border border-teal-300/40 px-2 py-1 text-xs text-teal-100 transition-colors duration-200 hover:bg-teal-300/10" onClick={() => void onMutate(`/api/tasks/${task.id}/retry`)}>
              Retry
            </button>
          ) : null}
        </div>
      </div>
      <p className="mt-2 line-clamp-2 text-sm text-zinc-200">{task.prompt}</p>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs text-zinc-400 sm:grid-cols-6">
        <div>
          <dt>Speed</dt>
          <dd className={task.speed_mode === "fast" ? "text-amber-200" : "text-zinc-200"}>
            {task.speed_mode === "fast" ? "Fast" : "Default"}
          </dd>
        </div>
        <div>
          <dt>Priority</dt>
          <dd className="text-zinc-200">{task.priority}</dd>
        </div>
        <div>
          <dt>Exit</dt>
          <dd className="text-zinc-200">{fmt(task.exit_code)}</dd>
        </div>
        <div>
          <dt>Tokens</dt>
          <dd className="text-zinc-200">{task.tokens_used?.toLocaleString() ?? "-"}</dd>
        </div>
        <div>
          <dt>Session</dt>
          <dd className="truncate text-zinc-200">{fmt(task.session_id)}</dd>
        </div>
        <div>
          <dt>Timer</dt>
          <dd className={`font-mono ${task.status === "running" ? "text-sky-200" : "text-zinc-200"}`}>
            <TaskTimer task={task} />
          </dd>
        </div>
      </dl>
    </article>
  );
}
