import { NextRequest, NextResponse } from "next/server";
import { requireMutationToken } from "@/lib/auth";
import { getQueueState, setQueuePaused } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const unauthorized = requireMutationToken(request);
  if (unauthorized) return unauthorized;

  setQueuePaused(true);

  return NextResponse.json({ queue: getQueueState() });
}
