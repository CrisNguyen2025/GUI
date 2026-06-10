import { NextRequest, NextResponse } from "next/server";
import { requireMutationToken } from "@/lib/auth";
import { answerTask } from "@/lib/db";
import { ensureWorker } from "@/lib/worker";

export const runtime = "nodejs";

type Context = {
  params: Promise<{ id: string }>;
};

export async function POST(request: NextRequest, context: Context) {
  const unauthorized = requireMutationToken(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as { answer?: string } | null;
  const answer = body?.answer?.trim();

  if (!answer) {
    return NextResponse.json({ error: "answer is required" }, { status: 400 });
  }

  const task = answerTask(id, answer);

  if (!task) {
    return NextResponse.json(
      { error: "Task not found or cannot accept an answer" },
      { status: 400 }
    );
  }

  ensureWorker();

  return NextResponse.json({ task });
}
