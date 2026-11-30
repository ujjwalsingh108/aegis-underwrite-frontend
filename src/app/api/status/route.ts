import { NextResponse } from "next/server";
import { BackendError, getBackendBaseUrl } from "@/lib/backend";

export async function GET() {
  try {
    const baseUrl = getBackendBaseUrl();
    const [healthResponse, readyResponse] = await Promise.all([
      fetch(`${baseUrl}/health`, { cache: "no-store", signal: AbortSignal.timeout(5_000) }),
      fetch(`${baseUrl}/ready`, { cache: "no-store", signal: AbortSignal.timeout(5_000) }),
    ]);
    const health = await healthResponse.json().catch(() => null);
    const ready = await readyResponse.json().catch(() => null);
    return NextResponse.json({
      online: healthResponse.ok,
      ready: readyResponse.ok,
      environment: health?.environment ?? "unknown",
      independentVerification: ready?.independent_verification ?? "unavailable",
      detail:
        readyResponse.ok
          ? null
          : typeof ready?.detail === "string"
            ? ready.detail
            : "The backend readiness check failed.",
    });
  } catch (error) {
    const status = error instanceof BackendError ? error.status : 503;
    return NextResponse.json(
      { online: false, ready: false, detail: "The backend status could not be reached." },
      { status },
    );
  }
}
