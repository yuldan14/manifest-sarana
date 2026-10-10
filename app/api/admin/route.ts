import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { isRecord, isSameOrigin } from "@/lib/auth-utils";

const entities = ["buses", "poolings", "shifts"] as const;
type MasterEntity = (typeof entities)[number];

const isUuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

function isValidDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

async function requireAdmin() {
  const session = await getSession();

  if (!session) {
    return {
      error: NextResponse.json(
        { message: "Silakan login terlebih dahulu." },
        { status: 401 },
      ),
    };
  }

  if (session.role !== "admin") {
    return {
      error: NextResponse.json(
        { message: "Akses khusus admin." },
        { status: 403 },
      ),
    };
  }

  return { session };
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const supabase = await createClient();
    const params = request.nextUrl.searchParams;
    const kind = params.get("kind");

    if (kind === "masters") {
      const [buses, poolings, shifts] = await Promise.all([
        supabase.from("buses").select("*").order("code"),
        supabase.from("poolings").select("*").order("name"),
        supabase.from("shifts").select("*").order("name"),
      ]);

      const error = buses.error || poolings.error || shifts.error;
      if (error) throw error;

      return NextResponse.json({
        buses: buses.data ?? [],
        poolings: poolings.data ?? [],
        shifts: shifts.data ?? [],
      });
    }

    if (kind === "buses" || kind === "poolings" || kind === "shifts") {
      const orderBy = kind === "buses" ? "code" : "name";
      const { data, error } = await supabase
        .from(kind)
        .select("*")
        .order(orderBy);
      if (error) throw error;
      return NextResponse.json({ rows: data ?? [] });
    }

    if (kind !== "checkins") {
      return NextResponse.json(
        { message: "Jenis data tidak valid." },
        { status: 400 },
      );
    }

    const date = params.get("date") || "";
    if (!isValidDate(date)) {
      return NextResponse.json(
        { message: "Tanggal tidak valid." },
        { status: 400 },
      );
    }

    let query = supabase
      .from("checkins")
      .select("id,travel_date,checked_in_at,user_id,bus_id,pooling_id,shift_id")
      .eq("travel_date", date)
      .order("checked_in_at", { ascending: false });

    for (const [parameter, column] of [
      ["bus", "bus_id"],
      ["pooling", "pooling_id"],
      ["shift", "shift_id"],
    ] as const) {
      const id = params.get(parameter);
      if (!id) continue;
      if (!isUuid(id)) {
        return NextResponse.json(
          { message: "Filter data tidak valid." },
          { status: 400 },
        );
      }
      query = query.eq(column, id);
    }

    const { data: checkins, error: checkinsError } = await query;
    if (checkinsError) throw checkinsError;

    const rows = checkins ?? [];
    const uniqueIds = (field: "user_id" | "bus_id" | "pooling_id" | "shift_id") =>
      [...new Set(rows.map((row) => row[field]))];
    const userIds = uniqueIds("user_id");
    const busIds = uniqueIds("bus_id");
    const poolingIds = uniqueIds("pooling_id");
    const shiftIds = uniqueIds("shift_id");

    const [users, buses, poolings, shifts] = await Promise.all([
      userIds.length
        ? supabase.from("app_users").select("id,full_name,sid").in("id", userIds)
        : Promise.resolve({ data: [], error: null }),
      busIds.length
        ? supabase.from("buses").select("id,code,name").in("id", busIds)
        : Promise.resolve({ data: [], error: null }),
      poolingIds.length
        ? supabase.from("poolings").select("id,name").in("id", poolingIds)
        : Promise.resolve({ data: [], error: null }),
      shiftIds.length
        ? supabase.from("shifts").select("id,name").in("id", shiftIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    const relatedError = users.error || buses.error || poolings.error || shifts.error;
    if (relatedError) throw relatedError;

    const userById = new Map((users.data ?? []).map((user) => [user.id, user]));
    const busById = new Map((buses.data ?? []).map((bus) => [bus.id, bus]));
    const poolingById = new Map((poolings.data ?? []).map((pooling) => [pooling.id, pooling]));
    const shiftById = new Map((shifts.data ?? []).map((shift) => [shift.id, shift]));

    return NextResponse.json({
      rows: rows.map((row) => ({
        ...row,
        profiles: userById.get(row.user_id) ?? null,
        buses: busById.get(row.bus_id) ?? null,
        poolings: poolingById.get(row.pooling_id) ?? null,
        shifts: shiftById.get(row.shift_id) ?? null,
      })),
    });
  } catch (error) {
    console.error("GET /api/admin:", error);
    return NextResponse.json(
      { message: "Gagal memuat data admin." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json(
      { message: "Permintaan tidak diizinkan." },
      { status: 403 },
    );
  }

  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "Format data tidak valid." },
      { status: 400 },
    );
  }

  if (!isRecord(body) || typeof body.action !== "string") {
    return NextResponse.json(
      { message: "Permintaan tidak valid." },
      { status: 400 },
    );
  }

  try {
    const supabase = await createClient();

    if (body.action === "create") {
      if (!entities.includes(body.entity as MasterEntity) || !isRecord(body.data)) {
        return NextResponse.json(
          { message: "Data master tidak valid." },
          { status: 400 },
        );
      }

      let entity: MasterEntity = body.entity as MasterEntity;
      let record: Record<string, string | number | null>;

      if (entity === "buses") {
        const { code, name, capacity } = body.data;
        if (
          typeof code !== "string" ||
          !/^[A-Z0-9-]{1,20}$/.test(code) ||
          typeof name !== "string" ||
          name.trim().length < 1 ||
          name.trim().length > 100 ||
          typeof capacity !== "number" ||
          !Number.isInteger(capacity) ||
          capacity < 1
        ) {
          return NextResponse.json(
            { message: "Data bus tidak valid." },
            { status: 400 },
          );
        }
        record = { code, name: name.trim(), capacity };
      } else if (entity === "poolings") {
        const { name, location } = body.data;
        if (
          typeof name !== "string" ||
          name.trim().length < 1 ||
          name.trim().length > 100 ||
          (location !== null && typeof location !== "string")
        ) {
          return NextResponse.json(
            { message: "Data pooling tidak valid." },
            { status: 400 },
          );
        }
        record = {
          name: name.trim(),
          location: typeof location === "string" && location.trim() ? location.trim() : null,
        };
      } else {
        const { name, start_time, end_time } = body.data;
        const validTime = (value: unknown): value is string =>
          typeof value === "string" &&
          /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
        if (
          typeof name !== "string" ||
          name.trim().length < 1 ||
          name.trim().length > 100 ||
          !validTime(start_time) ||
          !validTime(end_time)
        ) {
          return NextResponse.json(
            { message: "Data shift tidak valid." },
            { status: 400 },
          );
        }
        record = { name: name.trim(), start_time, end_time };
      }

      const { error } = await supabase.from(entity).insert(record);
      if (error) {
        if (error.code === "23505") {
          return NextResponse.json(
            { message: "Data dengan kode atau nama tersebut sudah ada." },
            { status: 409 },
          );
        }
        throw error;
      }
      return NextResponse.json({ message: "Data berhasil ditambahkan." }, { status: 201 });
    }

    if (body.action === "toggle") {
      if (
        !entities.includes(body.entity as MasterEntity) ||
        !isUuid(body.id) ||
        typeof body.active !== "boolean"
      ) {
        return NextResponse.json(
          { message: "Permintaan perubahan status tidak valid." },
          { status: 400 },
        );
      }
      const { error } = await supabase
        .from(body.entity as MasterEntity)
        .update({ active: body.active })
        .eq("id", body.id);
      if (error) throw error;
      return NextResponse.json({ message: "Status berhasil diperbarui." });
    }

    if (body.action === "deleteCheckin") {
      if (!isUuid(body.id)) {
        return NextResponse.json(
          { message: "ID check-in tidak valid." },
          { status: 400 },
        );
      }
      const { error } = await supabase.from("checkins").delete().eq("id", body.id);
      if (error) throw error;
      return NextResponse.json({ message: "Check-in berhasil dihapus." });
    }

    return NextResponse.json(
      { message: "Aksi tidak dikenal." },
      { status: 400 },
    );
  } catch (error) {
    console.error("POST /api/admin:", error);
    return NextResponse.json(
      { message: "Gagal menyimpan perubahan admin." },
      { status: 500 },
    );
  }
}
