
import "server-only";

import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { createClient } from "@/lib/supabase/server";

export const SESSION_COOKIE = "manifest_sarana_session";
const SESSION_DURATION_SECONDS = 60 * 60 * 8;

type SessionUser = {
  id: string;
  sid: string;
};

export type AppSession = {
  id: string;
  sid: string;
  fullName: string;
  role: "admin" | "karyawan" | "driver";
};

function getSecretKey() {
  const secret = process.env.SESSION_SECRET;

  if (!secret || new TextEncoder().encode(secret).length < 32) {
    throw new Error("SESSION_SECRET harus minimal 32 byte.");
  }

  return new TextEncoder().encode(secret);
}

export async function createSessionToken(user: SessionUser) {
  return new SignJWT({ sid: user.sid })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(getSecretKey());
}

export async function createSession(user: SessionUser) {
  const token = await createSessionToken(user);
  const cookieStore = await cookies();

  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  });
}

export async function getSession(): Promise<AppSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;

  if (!token) return null;

  let userId: string;

  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ["HS256"],
    });

    if (typeof payload.sub !== "string") return null;

    userId = payload.sub;
  } catch {
    return null;
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("app_users")
    .select("id,sid,full_name,role,active")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    console.error("Gagal memvalidasi session:", error.message);
    throw new Error("Gagal memvalidasi sesi pengguna.");
  }

  if (!data || !data.active) return null;

  return {
    id: data.id,
    sid: data.sid,
    fullName: data.full_name,
    role: data.role,
  };
}

export async function destroySession() {
  const cookieStore = await cookies();

  cookieStore.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
