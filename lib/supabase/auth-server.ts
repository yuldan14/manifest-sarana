
import "server-only";

import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  throw new Error("Konfigurasi Supabase server belum lengkap");
}

export const adminSupabase = createClient(url, serviceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

// Format SID dibatasi agar tidak dapat menyisipkan karakter email.
export function normalizeSid(value: string): string {
  return value.trim().toUpperCase();
}

export function isValidSid(sid: string): boolean {
  return /^[A-Z0-9-]{3,32}$/.test(sid);
}

export function internalEmail(sid: string): string {
  // Domain ini hanya identitas internal Supabase Auth,
  // bukan alamat email untuk menerima pesan.
  return `sid-${sid.toLowerCase()}@manifest-sarana.com`;
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export async function allowAttempt(
  scope: string,
  identifier: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const key = digest(`${scope}:${identifier}`);

  const { data, error } = await adminSupabase.rpc(
    "consume_auth_attempt",
    {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    },
  );

  if (error) {
    // Jika rate limit gagal diperiksa, gagalkan permintaan.
    console.error("Rate-limit check failed:", error.message);
    return false;
  }

  return data === true;
}

export function getRequestIp(request: Request): string {
  // Pada hosting produksi, pastikan proxy/hosting Anda
  // mengatur header IP ini dengan benar.
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");

  return (forwarded?.split(",")[0]?.trim() || realIp || "unknown")
    .slice(0, 100);
}
