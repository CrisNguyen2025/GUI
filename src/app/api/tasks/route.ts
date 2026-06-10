import { NextRequest, NextResponse } from "next/server";
import { isTokenConfigured, requireMutationToken } from "@/lib/auth";
import { createTask, getQueueState, listTasks } from "@/lib/db";
import { ensureWorker } from "@/lib/worker";
import type { SpeedMode } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    tasks: listTasks(),
    queue: getQueueState(),
    tokenConfigured: isTokenConfigured()
  });
}

export async function POST(request: NextRequest) {
  const unauthorized = requireMutationToken(request);
  if (unauthorized) return unauthorized;

  const body = (await request.json().catch(() => null)) as
    | { prompt?: string; cwd?: string; priority?: number; speedMode?: SpeedMode }
    | null;

  const prompt = body?.prompt?.trim();
  const cwd = body?.cwd?.trim();
  const speedMode = body?.speedMode ?? "default";
  const priority =
    body?.priority === undefined || body.priority === null
      ? undefined
      : Number(body.priority);

  if (!prompt || !cwd) {
    return NextResponse.json({ error: "prompt and cwd are required" }, { status: 400 });
  }

  if (priority !== undefined && !Number.isFinite(priority)) {
    return NextResponse.json({ error: "priority must be a number" }, { status: 400 });
  }

  if (!["default", "fast"].includes(speedMode)) {
    return NextResponse.json({ error: "speedMode must be default or fast" }, { status: 400 });
  }

  const task = createTask({
    prompt,
    cwd,
    priority,
    speedMode
  });

  ensureWorker();

  return NextResponse.json({ task }, { status: 201 });
}
