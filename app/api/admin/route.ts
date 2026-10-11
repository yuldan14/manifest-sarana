import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { isRecord, isSameOrigin } from "@/lib/auth-utils";
import ExcelJS from "exceljs";

// exceljs membutuhkan runtime Node.js

const entities = ["buses", "poolings", "shifts"] as const;
type MasterEntity = (typeof entities)[number];

type MasterRecord = Record<string, string | number | null>;

const isUuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

function isValidDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/**
 * Validasi + normalisasi data master (dipakai oleh create dan update).
 */
function buildMasterRecord(
  entity: MasterEntity,
  data: Record<string, unknown>,
): { record?: MasterRecord; message?: string } {
  const validTime = (value: unknown): value is string =>
    typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  const validName = (value: unknown): value is string =>
    typeof value === "string" &&
    value.trim().length >= 1 &&
    value.trim().length <= 100;

  if (entity === "buses") {
    const { code, name, capacity } = data;
    if (
      typeof code !== "string" ||
      !/^[A-Z0-9-]{1,20}$/.test(code) ||
      !validName(name) ||
      typeof capacity !== "number" ||
      !Number.isInteger(capacity) ||
      capacity < 1
    ) {
      return { message: "Data bus tidak valid." };
    }
    return { record: { code, name: name.trim(), capacity } };
  }

  if (entity === "poolings") {
    const { name, location } = data;
    if (!validName(name) || (location !== null && typeof location !== "string")) {
      return { message: "Data pooling tidak valid." };
    }
    return {
      record: {
        name: name.trim(),
        location:
          typeof location === "string" && location.trim()
            ? location.trim()
            : null,
      },
    };
  }

  const { name, start_time, end_time } = data;
  if (!validName(name) || !validTime(start_time) || !validTime(end_time)) {
    return { message: "Data shift tidak valid." };
  }
  return { record: { name: name.trim(), start_time, end_time } };
}

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRow = Record<string, any>;

/**
 * Ambil SEMUA check-in (semua tanggal). Supabase membatasi 1000 baris per
 * permintaan, jadi data diambil bertahap.
 */
async function fetchAllCheckins(supabase: SupabaseClient): Promise<AnyRow[]> {
  const pageSize = 1000;
  const all: AnyRow[] = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("checkins")
      .select("id,travel_date,checked_in_at,user_id,bus_id,pooling_id,shift_id")
      .order("travel_date", { ascending: false })
      .order("checked_in_at", { ascending: false })
      .order("id")
      .range(from, from + pageSize - 1);

    if (error) throw error;

    all.push(...((data ?? []) as AnyRow[]));
    if (!data || data.length < pageSize) break;
  }

  return all;
}

/**
 * Ambil baris tabel berdasarkan daftar id, dipecah per 100 agar URL tidak
 * terlalu panjang.
 */
async function fetchByIds(
  supabase: SupabaseClient,
  table: "app_users" | "buses" | "poolings" | "shifts",
  columns: string,
  ids: string[],
): Promise<AnyRow[]> {
  const result: AnyRow[] = [];

  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .in("id", ids.slice(i, i + 100));

    if (error) throw error;
    result.push(...((data ?? []) as unknown as AnyRow[]));
  }

  return result;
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

    /* ---------- Export Excel (semua data penumpang) ---------- */
    if (kind === "export") {
      const checkins = await fetchAllCheckins(supabase);

      const uniq = (field: string) =>
        [...new Set(checkins.map((row) => row[field]).filter(Boolean))] as string[];

      const [users, buses, poolings, shifts] = await Promise.all([
        fetchByIds(supabase, "app_users", "id,full_name,sid", uniq("user_id")),
        fetchByIds(supabase, "buses", "id,code,name", uniq("bus_id")),
        fetchByIds(supabase, "poolings", "id,name", uniq("pooling_id")),
        fetchByIds(supabase, "shifts", "id,name", uniq("shift_id")),
      ]);

      const byId = (list: AnyRow[]) => new Map(list.map((item) => [item.id, item]));
      const userById = byId(users);
      const busById = byId(buses);
      const poolingById = byId(poolings);
      const shiftById = byId(shifts);

      const formatTime = (value: string | null) =>
        value
          ? new Intl.DateTimeFormat("id-ID", {
              dateStyle: "medium",
              timeStyle: "medium",
              timeZone: "Asia/Makassar",
            }).format(new Date(value))
          : "";

      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Sarana Go";
      workbook.created = new Date();

      const sheet = workbook.addWorksheet("Manifest Penumpang");
      sheet.columns = [
        { header: "No", key: "no", width: 6 },
        { header: "Tanggal", key: "date", width: 14 },
        { header: "Nama", key: "name", width: 28 },
        { header: "SID", key: "sid", width: 16 },
        { header: "Kode Bus", key: "busCode", width: 14 },
        { header: "Nama Bus", key: "busName", width: 24 },
        { header: "Pooling", key: "pooling", width: 24 },
        { header: "Shift", key: "shift", width: 20 },
        { header: "Waktu Check-in (WITA)", key: "time", width: 26 },
      ];

      checkins.forEach((row, index) => {
        const user = userById.get(row.user_id);
        const bus = busById.get(row.bus_id);

        sheet.addRow({
          no: index + 1,
          date: row.travel_date ?? "",
          name: user?.full_name ?? "",
          sid: user?.sid != null ? String(user.sid) : "",
          busCode: bus?.code ?? "",
          busName: bus?.name ?? "",
          pooling: poolingById.get(row.pooling_id)?.name ?? "",
          shift: shiftById.get(row.shift_id)?.name ?? "",
          time: formatTime(row.checked_in_at),
        });
      });

      const header = sheet.getRow(1);
      header.font = { bold: true, color: { argb: "FFFFFFFF" } };
      header.alignment = { vertical: "middle", horizontal: "center" };
      header.height = 22;
      header.eachCell((cell) => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF2563EB" },
        };
      });

      sheet.views = [{ state: "frozen", ySplit: 1 }];
      sheet.autoFilter = { from: "A1", to: "I1" };

      const buffer = await workbook.xlsx.writeBuffer();
      const today = new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Makassar",
      });

      return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="manifest-penumpang-${today}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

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

    /* ---------- Tambah ---------- */
    if (body.action === "create") {
      if (!entities.includes(body.entity as MasterEntity) || !isRecord(body.data)) {
        return NextResponse.json(
          { message: "Data master tidak valid." },
          { status: 400 },
        );
      }

      const entity = body.entity as MasterEntity;
      const { record, message } = buildMasterRecord(entity, body.data);
      if (!record) {
        return NextResponse.json({ message }, { status: 400 });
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
      return NextResponse.json(
        { message: "Data berhasil ditambahkan." },
        { status: 201 },
      );
    }

    /* ---------- Edit ---------- */
    if (body.action === "update") {
      if (
        !entities.includes(body.entity as MasterEntity) ||
        !isUuid(body.id) ||
        !isRecord(body.data)
      ) {
        return NextResponse.json(
          { message: "Data master tidak valid." },
          { status: 400 },
        );
      }

      const entity = body.entity as MasterEntity;
      const { record, message } = buildMasterRecord(entity, body.data);
      if (!record) {
        return NextResponse.json({ message }, { status: 400 });
      }

      const { data, error } = await supabase
        .from(entity)
        .update(record)
        .eq("id", body.id)
        .select("id");

      if (error) {
        if (error.code === "23505") {
          return NextResponse.json(
            { message: "Data dengan kode atau nama tersebut sudah ada." },
            { status: 409 },
          );
        }
        throw error;
      }

      if (!data?.length) {
        return NextResponse.json(
          { message: "Data tidak ditemukan atau tidak ada izin mengubah." },
          { status: 404 },
        );
      }

      return NextResponse.json({ message: "Data berhasil diperbarui." });
    }

    /* ---------- Hapus data master ---------- */
    if (body.action === "delete") {
      if (!entities.includes(body.entity as MasterEntity) || !isUuid(body.id)) {
        return NextResponse.json(
          { message: "Permintaan hapus tidak valid." },
          { status: 400 },
        );
      }

      const { data, error } = await supabase
        .from(body.entity as MasterEntity)
        .delete()
        .eq("id", body.id)
        .select("id");

      if (error) {
        if (error.code === "23503") {
          return NextResponse.json(
            {
              message:
                "Data masih dipakai oleh data check-in, sehingga tidak bisa dihapus.",
            },
            { status: 409 },
          );
        }
        throw error;
      }

      if (!data?.length) {
        return NextResponse.json(
          { message: "Data tidak ditemukan atau tidak ada izin menghapus." },
          { status: 404 },
        );
      }

      return NextResponse.json({ message: "Data berhasil dihapus." });
    }

    /* ---------- Toggle aktif ---------- */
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

    /* ---------- Hapus SEMUA check-in ---------- */
    if (body.action === "deleteAllCheckins") {
      if (body.confirm !== "HAPUS") {
        return NextResponse.json(
          { message: "Konfirmasi hapus semua tidak valid." },
          { status: 400 },
        );
      }

      const { error, count } = await supabase
        .from("checkins")
        .delete({ count: "exact" })
        .not("id", "is", null);
      if (error) throw error;

      return NextResponse.json({
        message: `${count ?? 0} data penumpang berhasil dihapus`,
        count: count ?? 0,
      });
    }

    /* ---------- Hapus check-in ---------- */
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