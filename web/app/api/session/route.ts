import { NextRequest, NextResponse } from "next/server";
import { createSession } from "@/lib/agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as { user_id?: string };
    const userId = body.user_id ?? `user-${Math.random().toString(36).slice(2, 10)}`;
    const { id, mode } = await createSession(userId);
    return NextResponse.json({ session_id: id, user_id: userId, mode });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "unknown";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
