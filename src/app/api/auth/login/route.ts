import { NextResponse } from "next/server";
import {
  BackendError,
  backendDetail,
  requestBackend,
} from "@/lib/backend";
import {
  authenticateAccount,
  createSessionToken,
  sessionCookieName,
  sessionCookieOptions,
} from "@/lib/auth";

export async function POST(request: Request) {
  let credentials: unknown;
  try {
    credentials = await request.json();
  } catch {
    return NextResponse.json({ detail: "Enter a valid username and password." }, { status: 400 });
  }

  if (
    !credentials ||
    typeof credentials !== "object" ||
    !("username" in credentials) ||
    !("password" in credentials) ||
    typeof credentials.username !== "string" ||
    typeof credentials.password !== "string" ||
    credentials.username.length > 100 ||
    credentials.password.length > 200
  ) {
    return NextResponse.json({ detail: "Enter a valid username and password." }, { status: 400 });
  }

  try {
    const account = authenticateAccount(credentials.username, credentials.password);
    if (!account) {
      return NextResponse.json({ detail: "Invalid username or password." }, { status: 401 });
    }

    const response = await requestBackend("/auth/me", account.role);
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      return NextResponse.json(
        { detail: backendDetail(payload, "The backend could not verify this role.") },
        { status: response.status },
      );
    }
    if (!payload || payload.role !== account.role) {
      return NextResponse.json(
        { detail: "The configured frontend role does not match the backend role key." },
        { status: 503 },
      );
    }

    const result = NextResponse.json({
      user: { username: account.username, role: account.role },
    });
    result.cookies.set(
      sessionCookieName,
      createSessionToken(account.username, account.role),
      sessionCookieOptions(),
    );
    return result;
  } catch (error) {
    const message =
      error instanceof BackendError
        ? error.message
        : error instanceof Error
          ? error.message
          : "Login is not configured.";
    const status = error instanceof BackendError ? error.status : 503;
    return NextResponse.json({ detail: message }, { status });
  }
}
