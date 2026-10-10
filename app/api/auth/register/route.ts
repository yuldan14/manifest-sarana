import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { createClient } from "@/lib/supabase/server";
import { allowAuthAttempt, isRecord, isSameOrigin } from "@/lib/auth-utils";
import { createSession } from "@/lib/session";


export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ message: "Permintaan tidak diizinkan." }, { status: 403 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ message: "Format data tidak valid." }, { status: 400 });
  }
  if (!isRecord(raw)) {
    return NextResponse.json({ message: "Format data tidak valid." }, { status: 400 });
  }

  const fullName = typeof raw.fullName === "string" ? raw.fullName.trim() : "";
  const sid = typeof raw.sid === "string" ? raw.sid.trim().toUpperCase() : "";
  const password = typeof raw.password === "string" ? raw.password : "";
  const requestedRole = raw.role;
  const role = requestedRole === "driver" ? "driver" : "karyawan";

  if (fullName.length < 2 || fullName.length > 100) {
    return NextResponse.json({ message: "Nama harus 2–100 karakter." }, { status: 400 });
  }
  if (!/^[A-Z0-9-]{3,32}$/.test(sid)) {
    return NextResponse.json({ message: "Format SID tidak valid." }, { status: 400 });
  }
  if (password.length < 8 || new TextEncoder().encode(password).length > 72) {
    return NextResponse.json({ message: "Password harus minimal 8 karakter dan maksimal 72 byte." }, { status: 400 });
  }

  try {
    if (!(await allowAuthAttempt(request, sid, 5))) {
      return NextResponse.json({ message: "Terlalu banyak percobaan. Coba lagi 15 menit kemudian." }, { status: 429 });
    }

    const supabase = await createClient();
    const { data: existing, error: lookupError } = await supabase
      .from("app_users")
      .select("id")
      .eq("sid", sid)
      .maybeSingle();

    if (lookupError) throw lookupError;
    if (existing) {
      return NextResponse.json({ message: "SID sudah terdaftar." }, { status: 409 });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const { data: user, error: insertError } = await supabase
      .from("app_users")
      .insert({
        full_name: fullName,
        sid,
        password_hash: passwordHash,
        role,
        active: true,
      })
      .select("id, sid, full_name, role, active")
      .single();

    if (insertError) {
      if (insertError.code === "23505") {
        return NextResponse.json({ message: "SID sudah terdaftar." }, { status: 409 });
      }
      throw insertError;
    }

    await createSession({ id: user.id, sid: user.sid });
    return NextResponse.json({ message: "Pendaftaran berhasil.", user: { fullName: user.full_name, sid: user.sid, role: user.role } }, { status: 201 });
  } catch (error) {
    console.error("Register error:", error);
    return NextResponse.json({ message: "Pendaftaran gagal karena masalah server. Periksa konfigurasi dan log server." }, { status: 500 });
  }
}
