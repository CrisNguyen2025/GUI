import { NextRequest, NextResponse } from "next/server";

export function isTokenConfigured() {
  return Boolean(process.env.LOCAL_DASHBOARD_TOKEN);
}

export function requireMutationToken(request: NextRequest) {
  const expected = process.env.LOCAL_DASHBOARD_TOKEN;
  if (!expected) return null;

  const actual = request.headers.get("x-local-dashboard-token");
  if (actual === expected) return null;

  return NextResponse.json({ error: "Missing or invalid dashboard token" }, { status: 401 });
}
