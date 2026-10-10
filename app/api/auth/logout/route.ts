import { NextRequest, NextResponse } from "next/server";
import { destroySession } from "@/lib/session";
import { isSameOrigin } from "@/lib/auth-utils";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ message: "Permintaan tidak diizinkan." }, { status: 403 });
  }
  await destroySession();
  return NextResponse.json({ message: "Logout berhasil." });
}
