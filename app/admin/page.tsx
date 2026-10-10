
"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Row = Record<string, any>;

const inputClass =
  "mt-1.5 w-full rounded-xl border border-slate-600 bg-[#20242c] px-3.5 py-2.5 text-sm text-gray-600 outline-none transition placeholder:text-slate-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20";

const labelClass = "block text-sm font-medium text-slate-300";

const panelClass =
  "grid gap-4 rounded-2xl border border-slate-700/70 bg-[#292d35] p-4 shadow-lg shadow-black/10 sm:p-6";

const primaryButtonClass =
  "inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-50";

const secondaryButtonClass =
  "inline-flex items-center justify-center rounded-xl border border-slate-600 bg-[#20242c] px-4 py-2.5 text-sm font-semibold text-slate-300 transition hover:border-slate-500 hover:bg-[#343945] hover:text-white";

export default function AdminPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [kind, setKind] = useState<
    "buses" | "poolings" | "shifts" | "checkins"
  >("checkins");

  const [rows, setRows] = useState<Row[]>([]);
  const [date, setDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [busFilter, setBusFilter] = useState("");
  const [poolFilter, setPoolFilter] = useState("");
  const [shiftFilter, setShiftFilter] = useState("");

  const [buses, setBuses] = useState<Row[]>([]);
  const [poolings, setPoolings] = useState<Row[]>([]);
  const [shifts, setShifts] = useState<Row[]>([]);

  const [form, setForm] = useState({
    code: "",
    name: "",
    capacity: "40",
    location: "",
    start_time: "06:00",
    end_time: "18:00",
  });

  async function adminRequest(url: string, init?: RequestInit) {
    const response = await fetch(url, init);
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || "Permintaan gagal.");
    }

    return result;
  }

  async function loadMasters() {
    const result = await adminRequest("/api/admin?kind=masters");

    setBuses(result.buses);
    setPoolings(result.poolings);
    setShifts(result.shifts);
  }

  async function loadRows() {
    setError("");

    try {
      const params = new URLSearchParams({ kind });

      if (kind === "checkins") {
        params.set("date", date);

        if (busFilter) params.set("bus", busFilter);
        if (poolFilter) params.set("pooling", poolFilter);
        if (shiftFilter) params.set("shift", shiftFilter);
      }

      const result = await adminRequest(`/api/admin?${params}`);
      setRows(result.rows);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat data."
      );
      setRows([]);
    }
  }

  useEffect(() => {
    (async () => {
      try {
        await loadMasters();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Gagal memuat data master."
        );
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!loading) void loadRows();
  }, [kind, date, busFilter, poolFilter, shiftFilter, loading]);

  async function addMaster(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    try {
      const data =
        kind === "buses"
          ? {
              code: form.code.trim().toUpperCase(),
              name: form.name.trim(),
              capacity: Number(form.capacity),
            }
          : kind === "poolings"
            ? {
                name: form.name.trim(),
                location: form.location.trim() || null,
              }
            : kind === "shifts"
              ? {
                  name: form.name.trim(),
                  start_time: form.start_time,
                  end_time: form.end_time,
                }
              : null;

      if (!data) return;

      await adminRequest("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          entity: kind,
          data,
        }),
      });

      setForm({
        code: "",
        name: "",
        capacity: "40",
        location: "",
        start_time: "06:00",
        end_time: "18:00",
      });

      await loadMasters();
      await loadRows();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal menambahkan data."
      );
    }
  }

  async function toggleActive(row: Row) {
    if (kind === "checkins") return;

    setError("");

    try {
      await adminRequest("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle",
          entity: kind,
          id: row.id,
          active: !row.active,
        }),
      });

      await loadMasters();
      await loadRows();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal mengubah status."
      );
    }
  }

  async function deleteCheckin(id: string) {
    if (!confirm("Hapus data check-in ini?")) return;

    setError("");

    try {
      await adminRequest("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "deleteCheckin", id }),
      });

      await loadRows();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal menghapus check-in."
      );
    }
  }

  async function signOut() {
    setError("");

    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
      });

      if (!response.ok) {
        const result = await response.json();
        setError(result.message || "Logout gagal.");
        return;
      }

      router.replace("/login");
      router.refresh();
    } catch {
      setError("Tidak dapat menghubungi server untuk logout.");
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#101216] px-4 text-white">
        <div className="flex flex-col items-center gap-4">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-700 border-t-blue-500" />
          <p className="text-sm text-slate-400">
            Memuat dashboard admin...
          </p>
        </div>
      </main>
    );
  }

  const tabs = [
    { value: "checkins", label: "Manifest penumpang" },
    { value: "buses", label: "Data bus" },
    { value: "poolings", label: "Data pooling" },
    { value: "shifts", label: "Data shift" },
  ] as const;

  const sectionTitle =
    kind === "checkins"
      ? "Data penumpang"
      : kind === "buses"
        ? "Master bus"
        : kind === "poolings"
          ? "Master pooling"
          : "Master shift";

  return (
    <main className="min-h-screen bg-[#101216] text-white">
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">

        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl">
              <Image
                src="/logo.png"
                alt="Logo Manifest Sarana"
                width={56}
                height={56}
                priority
                className="h-full w-full object-contain"
              />
            </div>

            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-400">
                Manifest Sarana / Admin
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                Dashboard Admin
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Kelola manifest dan data master.
              </p>
            </div>
          </div>

          <button
            type="button"
            className={secondaryButtonClass}
            onClick={signOut}
          >
            <span className="mr-2">↪</span>
            Keluar
          </button>
        </header>

        {/* Navigasi dan filter */}
        <section className={panelClass}>
          <div className="flex flex-wrap gap-2">
            {tabs.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => setKind(value)}
                className={
                  kind === value
                    ? primaryButtonClass
                    : secondaryButtonClass
                }
              >
                {label}
              </button>
            ))}
          </div>

          <div className="h-px bg-slate-700/80" />

          {kind === "checkins" ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className={labelClass}>
                Tanggal
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={inputClass}
                />
              </label>

              <label className={labelClass}>
                Bus
                <select
                  value={busFilter}
                  onChange={(e) => setBusFilter(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Semua bus</option>
                  {buses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className={labelClass}>
                Pooling
                <select
                  value={poolFilter}
                  onChange={(e) => setPoolFilter(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Semua pooling</option>
                  {poolings.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className={labelClass}>
                Shift
                <select
                  value={shiftFilter}
                  onChange={(e) => setShiftFilter(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Semua shift</option>
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : (
            <form
              onSubmit={addMaster}
              className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              {kind === "buses" && (
                <label className={labelClass}>
                  Kode bus
                  <input
                    value={form.code}
                    onChange={(e) =>
                      setForm({ ...form, code: e.target.value })
                    }
                    required
                    placeholder="BUS-003"
                    className={inputClass}
                  />
                </label>
              )}

              <label className={labelClass}>
                {kind === "buses"
                  ? "Nama bus"
                  : kind === "poolings"
                    ? "Nama pooling"
                    : "Nama shift"}
                <input
                  value={form.name}
                  onChange={(e) =>
                    setForm({ ...form, name: e.target.value })
                  }
                  required
                  className={inputClass}
                />
              </label>

              {kind === "buses" && (
                <label className={labelClass}>
                  Kapasitas
                  <input
                    type="number"
                    min="1"
                    value={form.capacity}
                    onChange={(e) =>
                      setForm({ ...form, capacity: e.target.value })
                    }
                    required
                    className={inputClass}
                  />
                </label>
              )}

              {kind === "poolings" && (
                <label className={labelClass}>
                  Lokasi (opsional)
                  <input
                    value={form.location}
                    onChange={(e) =>
                      setForm({ ...form, location: e.target.value })
                    }
                    className={inputClass}
                  />
                </label>
              )}

              {kind === "shifts" && (
                <>
                  <label className={labelClass}>
                    Jam mulai
                    <input
                      type="time"
                      value={form.start_time}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          start_time: e.target.value,
                        })
                      }
                      required
                      className={inputClass}
                    />
                  </label>

                  <label className={labelClass}>
                    Jam selesai
                    <input
                      type="time"
                      value={form.end_time}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          end_time: e.target.value,
                        })
                      }
                      required
                      className={inputClass}
                    />
                  </label>
                </>
              )}

              <button type="submit" className={primaryButtonClass}>
                + Tambah{" "}
                {kind === "buses"
                  ? "bus"
                  : kind === "poolings"
                    ? "pooling"
                    : "shift"}
              </button>
            </form>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
            >
              {error}
            </div>
          )}
        </section>

        {/* Tabel data */}
        <section className={panelClass}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">{sectionTitle}</h2>
              <p className="mt-1 text-sm text-slate-400">
                Data yang tersedia berdasarkan pilihan Anda.
              </p>
            </div>

            <span className="rounded-full border border-slate-600 bg-[#20242c] px-3 py-1.5 text-sm font-medium text-slate-300">
              {rows.length} data
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-700/80">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead className="bg-[#20242c] text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  {kind === "checkins" ? (
                    <>
                      <th className="px-4 py-3.5">Tanggal</th>
                      <th className="px-4 py-3.5">Nama</th>
                      <th className="px-4 py-3.5">SID</th>
                      <th className="px-4 py-3.5">Bus</th>
                      <th className="px-4 py-3.5">Pooling</th>
                      <th className="px-4 py-3.5">Shift</th>
                      <th className="px-4 py-3.5">Waktu check-in</th>
                      <th className="px-4 py-3.5">Aksi</th>
                    </>
                  ) : kind === "buses" ? (
                    <>
                      <th className="px-4 py-3.5">Kode</th>
                      <th className="px-4 py-3.5">Nama bus</th>
                      <th className="px-4 py-3.5">Kapasitas</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5">Aksi</th>
                    </>
                  ) : kind === "poolings" ? (
                    <>
                      <th className="px-4 py-3.5">Nama</th>
                      <th className="px-4 py-3.5">Lokasi</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5">Aksi</th>
                    </>
                  ) : (
                    <>
                      <th className="px-4 py-3.5">Nama shift</th>
                      <th className="px-4 py-3.5">Mulai</th>
                      <th className="px-4 py-3.5">Selesai</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5">Aksi</th>
                    </>
                  )}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-700/70">
                {rows.map((r) => (
                  <tr
                    key={r.id}
                    className="transition hover:bg-white/[0.025]"
                  >
                    {kind === "checkins" ? (
                      <>
                        <td className="whitespace-nowrap px-4 py-3.5 text-slate-300">
                          {r.travel_date}
                        </td>
                        <td className="px-4 py-3.5 font-medium text-white">
                          {r.profiles?.full_name ?? "—"}
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          {r.profiles?.sid ?? "—"}
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          {r.buses?.code} — {r.buses?.name}
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          {r.poolings?.name}
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          {r.shifts?.name}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-slate-400">
                          {new Date(r.checked_in_at).toLocaleString(
                            "id-ID"
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-400 transition hover:bg-red-500/20"
                            onClick={() => deleteCheckin(r.id)}
                          >
                            Hapus
                          </button>
                        </td>
                      </>
                    ) : kind === "buses" ? (
                      <>
                        <td className="px-4 py-3.5 font-semibold text-blue-300">
                          {r.code}
                        </td>
                        <td className="px-4 py-3.5 text-white">
                          {r.name}
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          {r.capacity}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge active={r.active} />
                        </td>
                        <td className="px-4 py-3.5">
                          <ToggleButton
                            active={r.active}
                            onClick={() => toggleActive(r)}
                          />
                        </td>
                      </>
                    ) : kind === "poolings" ? (
                      <>
                        <td className="px-4 py-3.5 font-medium text-white">
                          {r.name}
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          {r.location ?? "—"}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge active={r.active} />
                        </td>
                        <td className="px-4 py-3.5">
                          <ToggleButton
                            active={r.active}
                            onClick={() => toggleActive(r)}
                          />
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-3.5 font-medium text-white">
                          {r.name}
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          {r.start_time?.slice(0, 5)}
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          {r.end_time?.slice(0, 5)}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge active={r.active} />
                        </td>
                        <td className="px-4 py-3.5">
                          <ToggleButton
                            active={r.active}
                            onClick={() => toggleActive(r)}
                          />
                        </td>
                      </>
                    )}
                  </tr>
                ))}

                {rows.length === 0 && (
                  <tr>
                    <td
                      colSpan={kind === "checkins" ? 8 : 5}
                      className="px-4 py-12 text-center"
                    >
                      <div className="flex flex-col items-center gap-2">
                        <span className="text-2xl text-slate-600">—</span>
                        <p className="font-medium text-slate-300">
                          Tidak ada data.
                        </p>
                        <p className="text-xs text-slate-500">
                          Coba ubah tanggal atau filter yang dipilih.
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {kind !== "checkins" && (
            <p className="text-xs leading-relaxed text-slate-500">
              Untuk menjaga riwayat manifest, master data dinonaktifkan
              alih-alih dihapus permanen. Edit nama atau jam dapat
              ditambahkan sesuai aturan operasional.
            </p>
          )}
        </section>

        <footer className="pb-4 text-center text-xs text-slate-600">
          Manifest Sarana · Sistem Manajemen Transportasi
        </footer>
      </div>
    </main>
  );
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
        active
          ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-400"
          : "border-slate-600 bg-slate-700/40 text-slate-400"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          active ? "bg-emerald-400" : "bg-slate-500"
        }`}
      />
      {active ? "Aktif" : "Nonaktif"}
    </span>
  );
}

function ToggleButton({
  active,
  onClick,
}: {
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
        active
          ? "border-amber-500/20 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20"
          : "border-emerald-500/20 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
      }`}
      onClick={onClick}
    >
      {active ? "Nonaktifkan" : "Aktifkan"}
    </button>
  );
}
