import type { TaskStatus } from "@/lib/types";

const styles: Record<TaskStatus, string> = {
  queued: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  running: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  needs_input: "border-amber-300/50 bg-amber-300/10 text-amber-100",
  success: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  failed: "border-rose-400/40 bg-rose-400/10 text-rose-200",
  cancelled: "border-zinc-400/40 bg-zinc-400/10 text-zinc-200"
};

export function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-1 text-xs font-semibold ${styles[status]}`}>
      {status}
    </span>
  );
}
