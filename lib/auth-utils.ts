import "server-only";

import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export function isSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === request.nextUrl.origin;
  } catch {
    return false;
  }
}

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function getClientIp(request: NextRequest) {
  // Configure your hosting proxy to overwrite these headers; do not trust
  // client-supplied forwarding headers on a server without a trusted proxy.
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown-ip";
}

export async function allowAuthAttempt(
  request: NextRequest,
  sid: string,
  limit: number
): Promise<boolean> {
  const supabase = await createClient();
  const windowSeconds = 15 * 60;
  const ipKey = `ip:${digest(getClientIp(request))}`;
  const sidKey = `sid:${digest(sid.toUpperCase())}`;

  const [ipResult, sidResult] = await Promise.all([
    supabase.rpc("consume_auth_attempt", {
      p_key: ipKey,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    }),
    supabase.rpc("consume_auth_attempt", {
      p_key: sidKey,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    }),
  ]);

  if (ipResult.error || sidResult.error) {
    throw new Error("Gagal memeriksa batas percobaan autentikasi.");
  }

  return ipResult.data === true && sidResult.data === true;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
