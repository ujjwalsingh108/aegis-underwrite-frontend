import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { UserRole } from "@/lib/backend";

const COOKIE_NAME = "aegis_session";
const SESSION_TTL_SECONDS = 8 * 60 * 60;

export type Session = {
  username: string;
  role: UserRole;
  expiresAt: number;
};

type Account = {
  username: string;
  password: string;
  role: UserRole;
};

function sessionSecret() {
  const secret = process.env.AEGIS_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AEGIS_SESSION_SECRET must be at least 32 characters.");
  }
  return secret;
}

function parseAccounts(): Account[] {
  const raw = process.env.AEGIS_USERS_JSON;
  if (!raw) throw new Error("AEGIS_USERS_JSON is not configured.");

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("AEGIS_USERS_JSON must be valid JSON.");
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("AEGIS_USERS_JSON must contain at least one account.");
  }

  const accounts: Account[] = [];
  const usernames = new Set<string>();
  for (const item of parsed) {
    if (
      !item ||
      typeof item !== "object" ||
      !("username" in item) ||
      !("password" in item) ||
      !("role" in item) ||
      typeof item.username !== "string" ||
      typeof item.password !== "string" ||
      !["ADMIN", "UNDERWRITER", "AUDITOR"].includes(String(item.role)) ||
      item.username.length < 1 ||
      item.username.length > 100 ||
      item.password.length < 12 ||
      usernames.has(item.username)
    ) {
      throw new Error("AEGIS_USERS_JSON contains an invalid or duplicate account.");
    }
    usernames.add(item.username);
    accounts.push({
      username: item.username,
      password: item.password,
      role: item.role as UserRole,
    });
  }
  return accounts;
}

function equalSecret(actual: string, expected: string) {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  return (
    actualBytes.length === expectedBytes.length &&
    timingSafeEqual(actualBytes, expectedBytes)
  );
}

export function authenticateAccount(username: string, password: string) {
  const accounts = parseAccounts();
  const account = accounts.find((candidate) =>
    equalSecret(candidate.username, username),
  );
  if (!account || !equalSecret(account.password, password)) return null;
  return { username: account.username, role: account.role };
}

function signature(payload: string) {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

export function createSessionToken(username: string, role: UserRole) {
  const session: Session = {
    username,
    role,
    expiresAt: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

export async function readSession(): Promise<Session | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;

  const [payload, receivedSignature, extra] = token.split(".");
  if (!payload || !receivedSignature || extra) return null;
  if (!equalSecret(receivedSignature, signature(payload))) return null;

  try {
    const session = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as Session;
    if (
      typeof session.username !== "string" ||
      !["ADMIN", "UNDERWRITER", "AUDITOR"].includes(session.role) ||
      typeof session.expiresAt !== "number" ||
      session.expiresAt <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export const sessionCookieName = COOKIE_NAME;
