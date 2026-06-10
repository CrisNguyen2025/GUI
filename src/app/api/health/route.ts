import { NextResponse } from "next/server";
import { getQueueState } from "@/lib/db";
import { isTokenConfigured } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    ok: true,
    queue: getQueueState(),
    tokenConfigured: isTokenConfigured()
  });
}
