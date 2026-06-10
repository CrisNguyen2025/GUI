import { NextRequest, NextResponse } from "next/server";
import { requireMutationToken } from "@/lib/auth";
import { retryTask } from "@/lib/db";
import { ensureWorker } from "@/lib/worker";

export const runtime = "nodejs";

type Context = {
  params: Promise<{ id: string }>;
};

export async function POST(request: NextRequest, context: Context) {
  const unauthorized = requireMutationToken(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  const task = retryTask(id);

  if (!task) {
    return NextResponse.json({ error: "Task not found or cannot be retried" }, { status: 400 });
  }

  ensureWorker();

  return NextResponse.json({ task });
}
