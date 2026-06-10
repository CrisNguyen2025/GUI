import { spawn, type ChildProcess } from "node:child_process";
import {
  appendTaskLog,
  finishTask,
  getNextQueuedTask,
  getQueueState,
  getTask,
  markCancelled,
  markRunning,
  updateTaskMetadata
} from "./db";
import { parseCodexMetadata } from "./parser";
import type { Task } from "./types";

type WorkerState = {
  active: boolean;
  currentTaskId: string | null;
  currentProcess: ChildProcess | null;
  cancelled: Set<string>;
};

declare global {
  // eslint-disable-next-line no-var
  var __codexQueueWorker: WorkerState | undefined;
}

function state(): WorkerState {
  if (!global.__codexQueueWorker) {
    global.__codexQueueWorker = {
      active: false,
      currentTaskId: null,
      currentProcess: null,
      cancelled: new Set()
    };
  }

  return global.__codexQueueWorker;
}

function parseAndPersist(task: Task, chunk: string) {
  const parsed = parseCodexMetadata(chunk);
  const fields: Parameters<typeof updateTaskMetadata>[1] = {};

  if (parsed.sessionId) fields.session_id = parsed.sessionId;
  if (parsed.tokensUsed !== null) fields.tokens_used = parsed.tokensUsed;

  updateTaskMetadata(task.id, fields);
}

function buildExecutionPrompt(prompt: string) {
  return [
    "Complete the user's task autonomously in the current working directory.",
    "Do not ask a follow-up question when a reasonable default is available.",
    "If asked to create a file without specified contents, create an empty file.",
    "",
    prompt
  ].join("\n");
}

function buildAnswerPrompt(answer: string) {
  return [
    "Continue from the previous question using this user answer.",
    "Complete the task now. If the answer is enough, do not ask another follow-up.",
    "",
    answer
  ].join("\n");
}

function extractClarification(output: string) {
  const finalLine =
    output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .at(-1) ?? "";
  const normalized = finalLine.toLowerCase();

  if (!finalLine.endsWith("?")) return null;

  const isToolQuestion =
    normalized.startsWith("$ ") ||
    normalized.startsWith("exec ") ||
    normalized.startsWith("warning") ||
    normalized.startsWith("error");

  return isToolQuestion ? null : finalLine;
}

async function runTask(task: Task) {
  const worker = state();

  return new Promise<void>((resolve) => {
    let outputBuffer = "";
    let spawnFailed = false;
    const speedArgs =
      task.speed_mode === "fast"
        ? ["-c", 'service_tier="fast"']
        : ["--ignore-user-config", "--sandbox", "workspace-write"];
    const args =
      task.answer && task.session_id
        ? [
            "exec",
            "resume",
            ...speedArgs,
            "--skip-git-repo-check",
            task.session_id,
            buildAnswerPrompt(task.answer)
          ]
        : [
            "exec",
            ...speedArgs,
            "--skip-git-repo-check",
            buildExecutionPrompt(task.prompt)
          ];
    const child = spawn("codex", args, {
      cwd: task.cwd,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"]
    });

    worker.currentProcess = child;
    worker.currentTaskId = task.id;
    markRunning(task.id, child.pid ?? 0);

    const startedTask = getTask(task.id) ?? task;
    appendTaskLog(
      startedTask,
      `$ codex ${args.map((arg) => JSON.stringify(arg)).join(" ")}\n`
    );

    child.stdout?.on("data", (data: Buffer) => {
      const chunk = data.toString();
      outputBuffer += chunk;
      const latest = getTask(task.id) ?? startedTask;
      appendTaskLog(latest, chunk);
      parseAndPersist(latest, outputBuffer);
    });

    child.stderr?.on("data", (data: Buffer) => {
      const chunk = data.toString();
      outputBuffer += chunk;
      const latest = getTask(task.id) ?? startedTask;
      appendTaskLog(latest, chunk);
      parseAndPersist(latest, outputBuffer);
    });

    child.on("error", (error) => {
      spawnFailed = true;
      const latest = getTask(task.id) ?? startedTask;
      appendTaskLog(latest, `\n[worker] Failed to start codex: ${error.message}\n`);
      finishTask(task.id, "failed", null, error.message);
    });

    child.on("close", (code) => {
      const latest = getTask(task.id) ?? startedTask;
      const clarification = extractClarification(outputBuffer);
      appendTaskLog(latest, `\n[worker] Process closed with exit code ${code ?? "null"}\n`);

      if (spawnFailed) {
        worker.cancelled.delete(task.id);
      } else if (worker.cancelled.has(task.id)) {
        worker.cancelled.delete(task.id);
        finishTask(task.id, "cancelled", code ?? null);
      } else if (code === 0 && clarification) {
        updateTaskMetadata(task.id, { clarification });
        finishTask(
          task.id,
          "needs_input",
          code,
          null
        );
      } else {
        if (code === 0) {
          updateTaskMetadata(task.id, { clarification: null, answer: null });
        }
        finishTask(task.id, code === 0 ? "success" : "failed", code ?? null);
      }

      worker.currentProcess = null;
      worker.currentTaskId = null;
      resolve();
    });
  });
}

async function loop() {
  const worker = state();
  if (worker.active) return;

  worker.active = true;

  try {
    while (!getQueueState().paused) {
      const task = getNextQueuedTask();
      if (!task) break;
      await runTask(task);
    }
  } finally {
    worker.active = false;
  }
}

export function ensureWorker() {
  void loop();
}

export function cancelTaskProcess(id: string) {
  const worker = state();

  if (worker.currentTaskId === id && worker.currentProcess) {
    worker.cancelled.add(id);
    worker.currentProcess.kill("SIGTERM");
    setTimeout(() => {
      if (worker.currentTaskId === id && worker.currentProcess && !worker.currentProcess.killed) {
        worker.currentProcess.kill("SIGKILL");
      }
    }, 5000);
    return true;
  }

  markCancelled(id);
  return false;
}
