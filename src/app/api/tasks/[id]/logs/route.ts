import { NextResponse } from "next/server";
import { getTask, readTaskLog } from "@/lib/db";

export const runtime = "nodejs";

type Context = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: Context) {
  const { id } = await context.params;
  const task = getTask(id);

  if (!task) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }

  return NextResponse.json({
    taskId: id,
    logPath: task.log_path,
    logs: readTaskLog(task)
  });
}
