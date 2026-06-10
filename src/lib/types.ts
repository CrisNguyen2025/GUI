export const TASK_STATUSES = [
  "queued",
  "running",
  "needs_input",
  "success",
  "failed",
  "cancelled"
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];
export type SpeedMode = "default" | "fast";

export type Task = {
  id: string;
  prompt: string;
  cwd: string;
  status: TaskStatus;
  speed_mode: SpeedMode;
  priority: number;
  pid: number | null;
  session_id: string | null;
  tokens_used: number | null;
  exit_code: number | null;
  log_path: string | null;
  error: string | null;
  clarification: string | null;
  answer: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
};

export type QueueState = {
  paused: boolean;
  running: boolean;
};

export type TaskInput = {
  prompt: string;
  cwd: string;
  priority?: number;
  speedMode?: SpeedMode;
};
