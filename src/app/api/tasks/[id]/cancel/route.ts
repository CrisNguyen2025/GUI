import { NextRequest, NextResponse } from "next/server";
import { requireMutationToken } from "@/lib/auth";
import { getTask } from "@/lib/db";
import { cancelTaskProcess } from "@/lib/worker";

export const runtime = "nodejs";

type Context = {
  params: Promise<{ id: string }>;
};

export async function POST(request: NextRequest, context: Context) {
  const unauthorized = requireMutationToken(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  const task = getTask(id);

  if (!task) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }

  if (!["queued", "running"].includes(task.status)) {
    return NextResponse.json({ error: "Only queued or running tasks can be cancelled" }, { status: 400 });
  }

  cancelTaskProcess(id);

  return NextResponse.json({ ok: true });
}
