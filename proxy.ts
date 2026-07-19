import { NextRequest, NextResponse } from "next/server";
import { verifySessionValue } from "@/lib/auth";

export function proxy(request: NextRequest) {
  const secret = process.env.DASHBOARD_ACCESS_TOKEN;
  if (!secret) return NextResponse.next();
  const session = request.cookies.get("polybot_session")?.value;
  if (verifySessionValue(session, secret)) return NextResponse.next();
  const loginUrl = new URL("/login", request.url);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!login|api/session|_next/static|_next/image|favicon.ico).*)"],
};
