import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { dataDir, dbPath, logsDir } from "./paths";
import type { QueueState, Task, TaskInput, TaskStatus } from "./types";

declare global {
  // eslint-disable-next-line no-var
  var __codexQueueDb: Database.Database | undefined;
}

function ensureDataDirs() {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(logsDir, { recursive: true });
}

function db() {
  ensureDataDirs();

  if (!global.__codexQueueDb) {
    const instance = new Database(dbPath);
    instance.pragma("journal_mode = WAL");
    instance.pragma("busy_timeout = 5000");

    instance.exec(`
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        prompt TEXT NOT NULL,
        cwd TEXT NOT NULL,
        status TEXT NOT NULL,
        speed_mode TEXT NOT NULL DEFAULT 'default',
        priority INTEGER DEFAULT 0,
        pid INTEGER,
        session_id TEXT,
        tokens_used INTEGER,
        exit_code INTEGER,
        log_path TEXT,
        error TEXT,
        clarification TEXT,
        answer TEXT,
        created_at TEXT,
        started_at TEXT,
        finished_at TEXT
      );

      CREATE TABLE IF NOT EXISTS queue_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        paused INTEGER NOT NULL DEFAULT 0
      );

      INSERT OR IGNORE INTO queue_state (id, paused) VALUES (1, 0);
    `);

    const taskTableColumns = instance
      .prepare("PRAGMA table_info(tasks)")
      .all() as Array<{ name: string }>;

    if (!taskTableColumns.some((column) => column.name === "speed_mode")) {
      instance.exec(
        "ALTER TABLE tasks ADD COLUMN speed_mode TEXT NOT NULL DEFAULT 'fast'"
      );
    }

    if (!taskTableColumns.some((column) => column.name === "clarification")) {
      instance.exec("ALTER TABLE tasks ADD COLUMN clarification TEXT");
    }

    if (!taskTableColumns.some((column) => column.name === "answer")) {
      instance.exec("ALTER TABLE tasks ADD COLUMN answer TEXT");
    }

    global.__codexQueueDb = instance;
  }

  return global.__codexQueueDb;
}

const taskColumns = `
  id, prompt, cwd, status, speed_mode, priority, pid, session_id, tokens_used, exit_code,
  log_path, error, clarification, answer, created_at, started_at, finished_at
`;

function normalizeTask(row: Task): Task {
  return {
    ...row,
    speed_mode: row.speed_mode === "fast" ? "fast" : "default",
    priority: Number(row.priority ?? 0),
    pid: row.pid === null ? null : Number(row.pid),
    tokens_used: row.tokens_used === null ? null : Number(row.tokens_used),
    exit_code: row.exit_code === null ? null : Number(row.exit_code)
  };
}

export function createTask(input: TaskInput): Task {
  const id = randomUUID();
  const now = new Date().toISOString();
  const logPath = `${logsDir}/${id}.log`;
  const tailPriority =
    (
      db()
        .prepare("SELECT MIN(priority) AS priority FROM tasks WHERE status = 'queued'")
        .get() as { priority: number | null }
    ).priority ?? 0;
  const priority = input.priority ?? tailPriority - 1;

  db()
    .prepare(
      `
        INSERT INTO tasks (
          id, prompt, cwd, status, speed_mode, priority, pid, session_id, tokens_used,
          exit_code, log_path, error, clarification, answer, created_at, started_at, finished_at
        )
        VALUES (
          @id, @prompt, @cwd, 'queued', @speedMode, @priority, NULL, NULL, NULL,
          NULL, @logPath, NULL, NULL, NULL, @now, NULL, NULL
        )
      `
    )
    .run({
      id,
      prompt: input.prompt,
      cwd: input.cwd,
      speedMode: input.speedMode ?? "default",
      priority,
      logPath,
      now
    });

  fs.writeFileSync(logPath, "", "utf8");
  return getTask(id)!;
}

export function listTasks(): Task[] {
  return db()
    .prepare(
      `
        SELECT ${taskColumns}
        FROM tasks
        ORDER BY
          CASE status
            WHEN 'running' THEN 0
            WHEN 'needs_input' THEN 1
            WHEN 'queued' THEN 2
            WHEN 'failed' THEN 3
            WHEN 'success' THEN 4
            WHEN 'cancelled' THEN 5
            ELSE 5
          END,
          priority DESC,
          created_at DESC
      `
    )
    .all()
    .map((row) => normalizeTask(row as Task));
}

export function getTask(id: string): Task | null {
  const row = db()
    .prepare(`SELECT ${taskColumns} FROM tasks WHERE id = ?`)
    .get(id);

  return row ? normalizeTask(row as Task) : null;
}

export function getQueueState(): QueueState {
  const row = db().prepare("SELECT paused FROM queue_state WHERE id = 1").get() as
    | { paused: number }
    | undefined;

  return { paused: Boolean(row?.paused), running: Boolean(getRunningTask()) };
}

export function setQueuePaused(paused: boolean) {
  db().prepare("UPDATE queue_state SET paused = ? WHERE id = 1").run(paused ? 1 : 0);
}

export function getNextQueuedTask(): Task | null {
  const row = db()
    .prepare(
      `
        SELECT ${taskColumns}
        FROM tasks
        WHERE status = 'queued'
        ORDER BY priority DESC, created_at ASC
        LIMIT 1
      `
    )
    .get();

  return row ? normalizeTask(row as Task) : null;
}

export function getRunningTask(): Task | null {
  const row = db()
    .prepare(`SELECT ${taskColumns} FROM tasks WHERE status = 'running' LIMIT 1`)
    .get();

  return row ? normalizeTask(row as Task) : null;
}

export function markRunning(id: string, pid: number) {
  db()
    .prepare(
      `
        UPDATE tasks
        SET status = 'running',
          pid = ?,
          started_at = COALESCE(started_at, ?),
          finished_at = NULL,
          exit_code = NULL,
          error = NULL
        WHERE id = ? AND status = 'queued'
      `
    )
    .run(pid, new Date().toISOString(), id);
}

export function updateTaskMetadata(
  id: string,
  fields: Partial<Pick<Task, "session_id" | "tokens_used" | "error" | "clarification" | "answer">>
) {
  const sets: string[] = [];
  const values: Array<string | number | null> = [];

  for (const [key, value] of Object.entries(fields)) {
    sets.push(`${key} = ?`);
    values.push(value ?? null);
  }

  if (!sets.length) return;

  db()
    .prepare(`UPDATE tasks SET ${sets.join(", ")} WHERE id = ?`)
    .run(...values, id);
}

export function finishTask(id: string, status: Exclude<TaskStatus, "queued" | "running">, exitCode: number | null, error?: string | null) {
  db()
    .prepare(
      `
        UPDATE tasks
        SET status = ?,
          pid = NULL,
          exit_code = ?,
          error = ?,
          finished_at = ?
        WHERE id = ?
      `
    )
    .run(status, exitCode, error ?? null, new Date().toISOString(), id);
}

export function markCancelled(id: string) {
  db()
    .prepare(
      `
        UPDATE tasks
        SET status = 'cancelled',
          pid = NULL,
          finished_at = COALESCE(finished_at, ?)
        WHERE id = ? AND status IN ('queued', 'running')
      `
    )
    .run(new Date().toISOString(), id);
}

export function retryTask(id: string): Task | null {
  const current = getTask(id);
  if (!current || current.status === "running" || current.status === "queued") {
    return null;
  }

  db()
    .prepare(
      `
        UPDATE tasks
        SET status = 'queued',
          pid = NULL,
          session_id = NULL,
          tokens_used = NULL,
          exit_code = NULL,
          error = NULL,
          clarification = NULL,
          answer = NULL,
          started_at = NULL,
          finished_at = NULL,
          created_at = ?
        WHERE id = ?
      `
    )
    .run(new Date().toISOString(), id);

  if (current.log_path) {
    fs.writeFileSync(current.log_path, "", "utf8");
  }

  return getTask(id);
}

export function answerTask(id: string, answer: string): Task | null {
  const current = getTask(id);
  if (!current || current.status !== "needs_input" || !current.session_id) {
    return null;
  }

  db()
    .prepare(
      `
        UPDATE tasks
        SET status = 'queued',
          answer = ?,
          pid = NULL,
          exit_code = NULL,
          error = NULL,
          started_at = NULL,
          finished_at = NULL,
          created_at = ?
        WHERE id = ?
      `
    )
    .run(answer, new Date().toISOString(), id);

  return getTask(id);
}

export function appendTaskLog(task: Task, chunk: string) {
  if (!task.log_path) return;
  fs.appendFileSync(task.log_path, chunk, "utf8");
}

export function readTaskLog(task: Task): string {
  if (!task.log_path || !fs.existsSync(task.log_path)) return "";
  return fs.readFileSync(task.log_path, "utf8");
}
