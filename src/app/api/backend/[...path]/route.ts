import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import {
  BackendError,
  requestBackend,
} from "@/lib/backend";

export const maxDuration = 300;

type RouteContext = { params: Promise<{ path: string[] }> };

function isAllowed(method: string, path: string[]) {
  const joined = `/${path.join("/")}`;
  const id = "[0-9a-fA-F-]{36}";
  if (method === "POST" && joined === "/cases") return true;
  if (method === "GET" && joined === "/decisions") return true;
  if (method === "GET" && new RegExp(`^/decisions/${id}$`).test(joined)) return true;
  if (
    method === "GET" &&
    new RegExp(`^/decisions/${id}/document$`).test(joined)
  ) return true;
  if (
    method === "GET" &&
    new RegExp(`^/cases/${id}$`).test(joined)
  ) return true;
  if (
    method === "POST" &&
    new RegExp(`^/cases/${id}/(documents|confirm|evaluate|finalize|reopen)$`).test(joined)
  ) return true;
  if (
    method === "GET" &&
    new RegExp(`^/cases/${id}/(documents|snapshot|evaluation)$`).test(joined)
  ) return true;
  if (
    method === "POST" &&
    new RegExp(`^/cases/${id}/documents/link$`).test(joined)
  ) return true;
  if (
    method === "GET" &&
    new RegExp(`^/cases/${id}/documents/${id}/(content)?$`).test(joined)
  ) return true;
  if (
    method === "DELETE" &&
    new RegExp(`^/cases/${id}/documents/${id}$`).test(joined)
  ) return true;
  if (method === "POST" && joined === "/documents/extract") return true;
  if (
    method === "GET" &&
    new RegExp(`^/documents/${id}$`).test(joined)
  ) return true;
  return false;
}

async function forward(request: Request, context: RouteContext) {
  const session = await readSession();
  if (!session) {
    return NextResponse.json({ detail: "Sign in to continue." }, { status: 401 });
  }

  const { path } = await context.params;
  const method = request.method;
  if (method !== "GET") {
    const origin = request.headers.get("origin");
    let sameOrigin = false;
    try {
      const requestHost =
        request.headers.get("x-forwarded-host") ?? request.headers.get("host");
      const forwardedProtocol = request.headers
        .get("x-forwarded-proto")
        ?.split(",")[0]
        .trim()
        .toLowerCase();
      const requestProtocol =
        forwardedProtocol ?? new URL(request.url).protocol.replace(/:$/, "");
      if (origin && requestHost) {
        const originUrl = new URL(origin);
        sameOrigin =
          originUrl.host === requestHost &&
          originUrl.protocol === `${requestProtocol}:`;
      }
    } catch {
      sameOrigin = false;
    }
    if (!sameOrigin) {
      return NextResponse.json({ detail: "Request origin was not accepted." }, { status: 403 });
    }
  }
  if (!isAllowed(method, path)) {
    return NextResponse.json({ detail: "This backend route is not available." }, { status: 404 });
  }
  if (session.role === "AUDITOR" && method !== "GET") {
    return NextResponse.json({ detail: "Auditor access is read-only." }, { status: 403 });
  }

  const contentType = request.headers.get("content-type") ?? "";
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  const upload = contentType.toLowerCase().startsWith("multipart/form-data");
  const maxBytes = upload ? 11 * 1024 * 1024 : 2 * 1024 * 1024;
  if (contentLength > maxBytes) {
    return NextResponse.json({ detail: "The request is larger than the allowed limit." }, { status: 413 });
  }

  const url = new URL(request.url);
  const upstreamPath = `/${path.map(encodeURIComponent).join("/")}${url.search}`;
  const headers = new Headers();
  if (contentType) headers.set("content-type", contentType);
  const requestId = request.headers.get("X-Request-ID") ?? crypto.randomUUID();
  headers.set("X-Request-ID", requestId);

  let body: ArrayBuffer | undefined;
  if (method !== "GET" && method !== "HEAD") {
    body = await request.arrayBuffer();
    if (body.byteLength > maxBytes) {
      return NextResponse.json({ detail: "The request is larger than the allowed limit." }, { status: 413 });
    }
  }

  try {
    const upstream = await requestBackend(upstreamPath, session.role, {
      method,
      headers,
      body,
    });
    if (upstream.status >= 500) {
      console.error("Backend returned a service error", {
        requestId,
        status: upstream.status,
      });
    }
    const responseHeaders = new Headers({ "Cache-Control": "no-store" });
    for (const name of ["content-type", "content-disposition", "x-request-id"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (error) {
    if (error instanceof BackendError) {
      console.error("Backend request could not be completed", {
        requestId,
        status: error.status,
      });
      return NextResponse.json({ detail: error.message }, { status: error.status });
    }
    console.error("Backend proxy request failed", { requestId, error });
    return NextResponse.json(
      { detail: "The backend request failed unexpectedly.", request_id: requestId },
      { status: 502 },
    );
  }
}

export const GET = forward;
export const POST = forward;
export const DELETE = forward;
