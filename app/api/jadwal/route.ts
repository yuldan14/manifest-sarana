
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";


function isValidDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();

    if (!session) {
      return NextResponse.json(
        { message: "Silakan login terlebih dahulu." },
        { status: 401 }
      );
    }

    if (session.role === "admin") {
      return NextResponse.json(
        { message: "Gunakan halaman admin." },
        { status: 403 }
      );
    }

    const supabase = await createClient();
    const params = request.nextUrl.searchParams;

    const busId = params.get("bus") || "";
    const poolingId = params.get("pooling") || "";
    const shiftId = params.get("shift") || "";
    const date = params.get("date") || "";

    const [busResult, poolingResult, shiftResult] = await Promise.all([
      supabase
        .from("buses")
        .select("id,code,name,capacity")
        .eq("active", true)
        .order("code"),
      supabase
        .from("poolings")
        .select("id,name")
        .eq("active", true)
        .order("name"),
      supabase
        .from("shifts")
        .select("id,name,start_time,end_time")
        .eq("active", true)
        .order("name"),
    ]);

    const masterError =
      busResult.error || poolingResult.error || shiftResult.error;

    if (masterError) {
      throw masterError;
    }

    let passengers: {
      id: string;
      checked_in_at: string;
      profiles: { full_name: string; sid: string } | null;
    }[] = [];

    if (busId && poolingId && shiftId && isValidDate(date)) {
      const { data: checkins, error: checkinError } = await supabase
        .from("checkins")
        .select("id,user_id,checked_in_at")
        .eq("bus_id", busId)
        .eq("pooling_id", poolingId)
        .eq("shift_id", shiftId)
        .eq("travel_date", date)
        .order("checked_in_at", { ascending: true });

      if (checkinError) throw checkinError;

      const userIds = [
        ...new Set((checkins ?? []).map((item) => item.user_id)),
      ];

      let users: { id: string; full_name: string; sid: string }[] = [];

      if (userIds.length > 0) {
        const { data, error: usersError } = await supabase
          .from("app_users")
          .select("id,full_name,sid")
          .in("id", userIds);

        if (usersError) throw usersError;
        users = data ?? [];
      }

      passengers = (checkins ?? []).map((item) => {
        const user = users.find((candidate) => candidate.id === item.user_id);

        return {
          id: item.id,
          checked_in_at: item.checked_in_at,
          profiles: user
            ? { full_name: user.full_name, sid: user.sid }
            : null,
        };
      });
    }

    return NextResponse.json({
      user: {
        id: session.id,
        full_name: session.fullName,
        sid: session.sid,
        role: session.role,
      },
      buses: busResult.data ?? [],
      poolings: poolingResult.data ?? [],
      shifts: shiftResult.data ?? [],
      passengers,
    });
  } catch (error) {
    console.error("GET /api/jadwal:", error);

    return NextResponse.json(
      { message: "Gagal memuat data jadwal." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();

    if (!session) {
      return NextResponse.json(
        { message: "Silakan login terlebih dahulu." },
        { status: 401 }
      );
    }

    if (session.role !== "karyawan") {
      return NextResponse.json(
        { message: "Hanya karyawan yang dapat melakukan check-in." },
        { status: 403 }
      );
    }

    const body: unknown = await request.json();

    if (
      !body ||
      typeof body !== "object" ||
      !("bus" in body) ||
      !("pooling" in body) ||
      !("shift" in body) ||
      !("date" in body) ||
      typeof body.bus !== "string" ||
      typeof body.pooling !== "string" ||
      typeof body.shift !== "string" ||
      typeof body.date !== "string" ||
      !body.bus ||
      !body.pooling ||
      !body.shift ||
      !isValidDate(body.date)
    ) {
      return NextResponse.json(
        { message: "Data check-in tidak valid." },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    const { error } = await supabase.from("checkins").insert({
      user_id: session.id,
      bus_id: body.bus,
      pooling_id: body.pooling,
      shift_id: body.shift,
      travel_date: body.date,
    });

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { message: "Anda sudah check-in untuk jadwal ini." },
          { status: 409 }
        );
      }

      console.error("Check-in error:", error);

      return NextResponse.json(
        { message: "Check-in gagal disimpan." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { message: "Check-in berhasil." },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/jadwal:", error);

    return NextResponse.json(
      { message: "Terjadi kesalahan saat check-in." },
      { status: 500 }
    );
  }
}
