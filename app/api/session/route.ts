import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createSessionValue, verifyAccessToken } from "@/lib/auth";

const COOKIE = "polybot_session";

export async function POST(request: Request) {
  const configured = process.env.DASHBOARD_ACCESS_TOKEN;
  if (!configured) return NextResponse.json({ ok: true, protected: false });
  const body = await request.json() as { token?: string };
  if (!verifyAccessToken(body.token ?? "", configured)) {
    return NextResponse.json({ ok: false, error: "Invalid access token." }, { status: 401 });
  }
  const store = await cookies();
  store.set(COOKIE, createSessionValue(configured), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
  return NextResponse.json({ ok: true, protected: true });
}

export async function DELETE() {
  const store = await cookies();
  store.delete(COOKIE);
  return NextResponse.json({ ok: true });
}
