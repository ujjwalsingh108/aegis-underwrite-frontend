import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";

export async function GET() {
  const session = await readSession();
  if (!session) {
    return NextResponse.json({ detail: "Sign in to continue." }, { status: 401 });
  }
  return NextResponse.json({
    user: { username: session.username, role: session.role },
  });
}
