
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { createClient } from "@/lib/supabase/server";
import {
  allowAuthAttempt,
  isRecord,
  isSameOrigin,
} from "@/lib/auth-utils";
import {
  createSessionToken,
  SESSION_COOKIE,
} from "@/lib/session";

const SESSION_DURATION_SECONDS = 60 * 60 * 8;


export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json(
      { message: "Permintaan tidak diizinkan." },
      { status: 403 }
    );
  }

  let raw: unknown;

  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { message: "Format data tidak valid." },
      { status: 400 }
    );
  }

  if (!isRecord(raw)) {
    return NextResponse.json(
      { message: "Format data tidak valid." },
      { status: 400 }
    );
  }

  const sid =
    typeof raw.sid === "string"
      ? raw.sid.trim().toUpperCase()
      : "";

  const password =
    typeof raw.password === "string" ? raw.password : "";

  if (
    !/^[A-Z0-9-]{3,32}$/.test(sid) ||
    password.length < 1 ||
    new TextEncoder().encode(password).length > 72
  ) {
    return NextResponse.json(
      { message: "SID atau password tidak valid." },
      { status: 400 }
    );
  }

  try {
    if (!(await allowAuthAttempt(request, sid, 10))) {
      return NextResponse.json(
        {
          message:
            "Terlalu banyak percobaan login. Coba lagi 15 menit kemudian.",
        },
        { status: 429 }
      );
    }

    const supabase = await createClient();

    const { data: user, error } = await supabase
      .from("app_users")
      .select("id,sid,full_name,password_hash,role,active")
      .eq("sid", sid)
      .maybeSingle();

    if (error) throw error;

    const passwordMatches = user
      ? await bcrypt.compare(password, user.password_hash)
      : false;

    if (!user || !user.active || !passwordMatches) {
      return NextResponse.json(
        {
          message:
            "SID atau password salah, atau akun tidak aktif.",
        },
        { status: 401 }
      );
    }

    const token = await createSessionToken({
      id: user.id,
      sid: user.sid,
    });

    const response = NextResponse.json(
      {
        message: "Login berhasil.",
        user: {
          fullName: user.full_name,
          sid: user.sid,
          role: user.role,
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );

    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_DURATION_SECONDS,
    });

    return response;
  } catch (error) {
    console.error("Login error:", error);

    return NextResponse.json(
      {
        message:
          "Login gagal karena masalah server. Periksa konfigurasi dan log server.",
      },
      { status: 500 }
    );
  }
}
