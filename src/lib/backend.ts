import "server-only";

export type UserRole = "ADMIN" | "UNDERWRITER" | "AUDITOR";

export class BackendError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function getBackendBaseUrl() {
  const configured = process.env.AEGIS_API_BASE_URL;
  if (!configured) {
    throw new BackendError("The backend URL is not configured.", 503);
  }

  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    throw new BackendError("The backend URL configuration is invalid.", 503);
  }

  if (
    !["http:", "https:"].includes(url.protocol) ||
    (process.env.NODE_ENV === "production" && url.protocol !== "https:") ||
    url.username ||
    url.password
  ) {
    throw new BackendError("The backend URL configuration is invalid.", 503);
  }

  return url.toString().replace(/\/$/, "");
}

export function getApiKeyForRole(role: UserRole) {
  const variable = {
    ADMIN: "AEGIS_ADMIN_API_KEY",
    UNDERWRITER: "AEGIS_UNDERWRITER_API_KEY",
    AUDITOR: "AEGIS_AUDITOR_API_KEY",
  }[role];
  const key = process.env[variable];
  if (!key) {
    throw new BackendError(`The backend key for ${role} is not configured.`, 503);
  }
  return key;
}

export async function requestBackend(
  path: string,
  role: UserRole,
  init: RequestInit = {},
) {
  const headers = new Headers(init.headers);
  headers.set("X-API-Key", getApiKeyForRole(role));
  headers.set("X-Request-ID", headers.get("X-Request-ID") ?? crypto.randomUUID());

  let response: Response;
  try {
    response = await fetch(`${getBackendBaseUrl()}${path}`, {
      ...init,
      headers,
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(300_000),
    });
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    throw new BackendError(
      timedOut
        ? "The backend request timed out. Please try again."
        : "The backend could not be reached. Check the service and try again.",
      timedOut ? 504 : 502,
    );
  }

  return response;
}

export function backendDetail(payload: unknown, fallback: string) {
  if (payload && typeof payload === "object" && "detail" in payload) {
    const detail = payload.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      return detail
        .map((item) => {
          if (!item || typeof item !== "object") return "";
          const entry = item as { loc?: unknown; msg?: unknown };
          const location = Array.isArray(entry.loc)
            ? entry.loc.filter((part) => typeof part === "string").join(".")
            : "";
          return [location, typeof entry.msg === "string" ? entry.msg : ""]
            .filter(Boolean)
            .join(": ");
        })
        .filter(Boolean)
        .join("; ");
    }
  }
  return fallback;
}
