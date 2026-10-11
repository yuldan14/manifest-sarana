"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import Footer from "@/components/Footer";

type Row = Record<string, any>;

type Kind = "buses" | "poolings" | "shifts" | "checkins";

type FormState = {
  code: string;
  name: string;
  capacity: string;
  location: string;
  start_time: string;
  end_time: string;
};

const emptyForm: FormState = {
  code: "",
  name: "",
  capacity: "40",
  location: "",
  start_time: "06:00",
  end_time: "18:00",
};

// Kata yang harus diketik untuk mengonfirmasi hapus semua data penumpang
const DELETE_ALL_KEYWORD = "HAPUS";

// Durasi minimum animasi loading saat pindah tab (ms),
// supaya animasi tetap terlihat walau data datang sangat cepat
const MIN_LOADING_MS = 450;

// Nama tabel check-in di Supabase (sesuaikan bila berbeda)
const CHECKINS_TABLE = "checkins";

// Jeda singkat untuk menggabungkan banyak event beruntun menjadi 1 refresh
const REFETCH_DEBOUNCE_MS = 150;

// Polling cadangan: lambat saat realtime aktif, cepat saat realtime putus
const FALLBACK_POLL_LIVE_MS = 30000;
const FALLBACK_POLL_OFFLINE_MS = 5000;

type RealtimeStatus = "connecting" | "live" | "offline";

// Client Supabase khusus untuk Realtime (satu instance untuk seluruh halaman)
let supabaseClient: SupabaseClient | null = null;

function getSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) return null;

  if (!supabaseClient) {
    supabaseClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  return supabaseClient;
}

const inputClass =
  "mt-1.5 w-full rounded-xl border border-slate-600 bg-[#20242c] px-3.5 py-2.5 text-sm text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20";

const labelClass = "block text-sm font-medium text-slate-300";

const panelClass =
  "grid gap-4 rounded-2xl border border-slate-700/70 bg-[#292d35] p-4 shadow-lg shadow-black/10 sm:p-6";

const primaryButtonClass =
  "inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-50";

const secondaryButtonClass =
  "inline-flex items-center justify-center rounded-xl border border-slate-600 bg-[#20242c] px-4 py-2.5 text-sm font-semibold text-slate-300 transition hover:border-slate-500 hover:bg-[#343945] hover:text-white disabled:cursor-not-allowed disabled:opacity-50";

const dangerButtonClass =
  "inline-flex items-center justify-center rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 focus:outline-none focus:ring-2 focus:ring-red-400 disabled:cursor-not-allowed disabled:opacity-50";

const successButtonClass =
  "inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 ";

const dangerOutlineButtonClass =
  "inline-flex items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm font-semibold text-red-400 transition hover:bg-red-500/20 focus:outline-none focus:ring-2 focus:ring-red-400 disabled:cursor-not-allowed disabled:opacity-50";

export default function AdminPage() {
  const router = useRouter();

  // Loading awal halaman (memuat data master)
  const [loading, setLoading] = useState(true);
  // Loading konten tabel setiap pindah tab / ganti filter
  const [tableLoading, setTableLoading] = useState(false);

  const [error, setError] = useState("");
  const [kind, setKind] = useState<Kind>("checkins");

  const [rows, setRows] = useState<Row[]>([]);
  const [date, setDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [busFilter, setBusFilter] = useState("");
  const [poolFilter, setPoolFilter] = useState("");
  const [shiftFilter, setShiftFilter] = useState("");

  const [buses, setBuses] = useState<Row[]>([]);
  const [poolings, setPoolings] = useState<Row[]>([]);
  const [shifts, setShifts] = useState<Row[]>([]);

  const [form, setForm] = useState<FormState>(emptyForm);

  // Penanda request terbaru, agar respons lama tidak menimpa data tab baru
  const requestId = useRef(0);

  // Real-time: status koneksi & penjaga request ganda
  const pollInFlight = useRef(false);
  const [liveOffline, setLiveOffline] = useState(false);
  const [realtime, setRealtime] = useState<RealtimeStatus>("connecting");

  // Edit
  const [editing, setEditing] = useState<Row | null>(null);
  const [editForm, setEditForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);

  // Hapus
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Hapus semua data penumpang
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [deleteAllText, setDeleteAllText] = useState("");
  const [deletingAll, setDeletingAll] = useState(false);

  // Download Excel
  const [exporting, setExporting] = useState(false);

  // Error di dalam modal & popup sukses
  const [modalError, setModalError] = useState("");
  const [success, setSuccess] = useState("");

  const entityLabel =
    kind === "buses" ? "bus" : kind === "poolings" ? "pooling" : "shift";

  async function adminRequest(url: string, init?: RequestInit) {
    // no-store: pastikan selalu mengambil data terbaru, bukan dari cache
    const response = await fetch(url, { cache: "no-store", ...init });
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

  /**
   * Memuat isi tabel.
   * - silent = false (default): tampilkan animasi loading
   * - silent = true: refresh diam-diam (setelah tambah/ubah/hapus data)
   * - background = true: refresh otomatis (polling). Error diabaikan,
   *   data lama tetap tampil, dan tidak ada loading/error yang mengganggu.
   */
  async function loadRows(options?: {
    silent?: boolean;
    background?: boolean;
  }) {
    const background = options?.background ?? false;
    const silent = (options?.silent ?? false) || background;
    const id = ++requestId.current;
    const startedAt = Date.now();

    if (!background) setError("");
    if (!silent) setTableLoading(true);

    try {
      const params = new URLSearchParams({ kind });

      if (kind === "checkins") {
        params.set("date", date);

        if (busFilter) params.set("bus", busFilter);
        if (poolFilter) params.set("pooling", poolFilter);
        if (shiftFilter) params.set("shift", shiftFilter);
      }

      const result = await adminRequest(`/api/admin?${params}`);

      // Pastikan animasi loading tampil minimal beberapa saat
      if (!silent) {
        const remaining = MIN_LOADING_MS - (Date.now() - startedAt);
        if (remaining > 0) {
          await new Promise((resolve) => setTimeout(resolve, remaining));
        }
      }

      // Ada request yang lebih baru, abaikan hasil ini
      if (id !== requestId.current) return;

      // Hanya update state bila data benar-benar berubah
      setRows((prev) =>
        JSON.stringify(prev) === JSON.stringify(result.rows)
          ? prev
          : result.rows,
      );
      setLiveOffline(false);
    } catch (err) {
      if (id !== requestId.current) return;

      if (background) {
        // Polling gagal: pertahankan data lama, cukup tandai offline
        setLiveOffline(true);
        return;
      }

      setError(err instanceof Error ? err.message : "Gagal memuat data.");
      setRows([]);
    } finally {
      if (id === requestId.current) setTableLoading(false);
    }
  }

  function switchTab(next: Kind) {
    if (next === kind) return;

    // Kosongkan data lama agar tidak tampil dengan kolom tab yang salah,
    // lalu tampilkan loading sampai data tab baru selesai dimuat
    setRows([]);
    setError("");
    setForm(emptyForm);
    setTableLoading(true);
    setLiveOffline(false);
    setKind(next);
  }

  // Selalu menunjuk ke versi terbaru loadRows (filter terkini) tanpa
  // perlu membuat ulang koneksi realtime setiap filter berubah
  const loadRowsRef = useRef(loadRows);
  loadRowsRef.current = loadRows;

  useEffect(() => {
    (async () => {
      try {
        await loadMasters();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Gagal memuat data master.",
        );
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!loading) void loadRows();
  }, [kind, date, busFilter, poolFilter, shiftFilter, loading]);

  // REAL-TIME (tanpa jeda): dengarkan perubahan tabel check-in di Supabase.
  // Event hanya dipakai sebagai sinyal; datanya tetap diambil lewat
  // /api/admin agar format & filter tabel selalu konsisten.
  useEffect(() => {
    if (loading || kind !== "checkins") return;

    const supabase = getSupabase();

    if (!supabase) {
      // Env Supabase belum diset: andalkan polling cadangan
      setRealtime("offline");
      return;
    }

    setRealtime("connecting");

    let timer: ReturnType<typeof setTimeout> | null = null;

    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void loadRowsRef.current({ background: true });
      }, REFETCH_DEBOUNCE_MS);
    };

    const channel = supabase
      .channel("admin-checkins-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: CHECKINS_TABLE },
        refresh,
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setRealtime("live");
          // Kejar data yang mungkin terlewat saat koneksi baru tersambung
          refresh();
        } else if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          setRealtime("offline");
        }
      });

    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [kind, loading]);

  // Polling cadangan: jaring pengaman bila realtime terputus / belum aktif
  useEffect(() => {
    if (loading || kind !== "checkins") return;

    const tick = () => {
      // Lewati bila tab browser tidak terlihat atau request sebelumnya belum selesai
      if (document.hidden || pollInFlight.current) return;

      pollInFlight.current = true;
      loadRows({ background: true }).finally(() => {
        pollInFlight.current = false;
      });
    };

    const interval = setInterval(
      tick,
      realtime === "live" ? FALLBACK_POLL_LIVE_MS : FALLBACK_POLL_OFFLINE_MS,
    );

    // Saat user kembali ke tab / jendela, langsung ambil data terbaru
    const onVisibility = () => {
      if (!document.hidden) tick();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", tick);
    window.addEventListener("online", tick);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", tick);
      window.removeEventListener("online", tick);
    };
  }, [kind, date, busFilter, poolFilter, shiftFilter, loading, realtime]);

  // Popup sukses hilang otomatis
  useEffect(() => {
    if (!success) return;

    const timer = setTimeout(() => setSuccess(""), 1800);
    return () => clearTimeout(timer);
  }, [success]);

  // Tutup modal dengan tombol Escape
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;

      if (editing && !saving) closeEdit();
      if (deleteTarget && !deleting) closeDelete();
      if (deleteAllOpen && !deletingAll) closeDeleteAll();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editing, saving, deleteTarget, deleting, deleteAllOpen, deletingAll]);

  async function addMaster(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    try {
      const data = buildPayload(kind, form);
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

      setForm(emptyForm);

      await loadMasters();
      await loadRows({ silent: true });
      setSuccess("Data berhasil ditambahkan");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menambahkan data.");
    }
  }

  /* ---------- Edit ---------- */

  function openEdit(row: Row) {
    setModalError("");
    setEditing(row);
    setEditForm({
      code: row.code ?? "",
      name: row.name ?? "",
      capacity: String(row.capacity ?? "40"),
      location: row.location ?? "",
      start_time: row.start_time?.slice(0, 5) ?? "06:00",
      end_time: row.end_time?.slice(0, 5) ?? "18:00",
    });
  }

  function closeEdit() {
    setEditing(null);
    setModalError("");
  }

  async function submitEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing || saving) return;

    setModalError("");
    setSaving(true);

    try {
      const data = buildPayload(kind, editForm);
      if (!data) return;

      await adminRequest("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          entity: kind,
          id: editing.id,
          data,
        }),
      });

      closeEdit();
      await loadMasters();
      await loadRows({ silent: true });
      setSuccess("Data berhasil diperbarui");
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : "Gagal memperbarui data.",
      );
    } finally {
      setSaving(false);
    }
  }

  /* ---------- Hapus ---------- */

  function openDelete(id: string, label: string) {
    setModalError("");
    setDeleteTarget({ id, label });
  }

  function closeDelete() {
    setDeleteTarget(null);
    setModalError("");
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;

    setModalError("");
    setDeleting(true);

    try {
      const body =
        kind === "checkins"
          ? { action: "deleteCheckin", id: deleteTarget.id }
          : { action: "delete", entity: kind, id: deleteTarget.id };

      await adminRequest("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      closeDelete();
      await loadMasters();
      await loadRows({ silent: true });
      setSuccess("Data berhasil dihapus");
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : "Gagal menghapus data.",
      );
    } finally {
      setDeleting(false);
    }
  }

  /* ---------- Hapus semua data penumpang ---------- */

  function openDeleteAll() {
    setModalError("");
    setDeleteAllText("");
    setDeleteAllOpen(true);
  }

  function closeDeleteAll() {
    setDeleteAllOpen(false);
    setDeleteAllText("");
    setModalError("");
  }

  async function confirmDeleteAll() {
    if (deletingAll) return;

    if (deleteAllText.trim().toUpperCase() !== DELETE_ALL_KEYWORD) {
      setModalError(`Ketik ${DELETE_ALL_KEYWORD} untuk melanjutkan.`);
      return;
    }

    setModalError("");
    setDeletingAll(true);

    try {
      const result = await adminRequest("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "deleteAllCheckins",
          confirm: DELETE_ALL_KEYWORD,
        }),
      });

      closeDeleteAll();
      await loadRows({ silent: true });
      setSuccess(result.message || "Semua data penumpang dihapus");
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : "Gagal menghapus semua data penumpang.",
      );
    } finally {
      setDeletingAll(false);
    }
  }

  /* ---------- Download Excel ---------- */

  async function downloadExcel() {
    if (exporting) return;

    setError("");
    setExporting(true);

    try {
      const response = await fetch("/api/admin?kind=export", {
        cache: "no-store",
      });

      if (!response.ok) {
        let message = "Gagal mengunduh Excel.";

        try {
          const result = await response.json();
          message = result.message || message;
        } catch {
          // respons bukan JSON, pakai pesan bawaan
        }

        throw new Error(message);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = `manifest-penumpang-${new Date().toLocaleDateString(
        "en-CA",
      )}.xlsx`;

      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setSuccess("Excel berhasil diunduh");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengunduh Excel.");
    } finally {
      setExporting(false);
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
          <p className="text-sm text-slate-400">Memuat dashboard admin...</p>
        </div>
      </main>
    );
  }

  const tabs = [
    { value: "checkins", label: "Manifest", title: "Manifest penumpang" },
    { value: "buses", label: "Bus", title: "Data bus" },
    { value: "poolings", label: "Pooling", title: "Data pooling" },
    { value: "shifts", label: "Shift", title: "Data shift" },
  ] as const;

  const sectionTitle =
    kind === "checkins"
      ? "Data penumpang"
      : kind === "buses"
        ? "Data bus"
        : kind === "poolings"
          ? "Data pooling"
          : "Data shift";

  const deleteAllReady =
    deleteAllText.trim().toUpperCase() === DELETE_ALL_KEYWORD;

  const columnCount = kind === "checkins" ? 8 : kind === "poolings" ? 3 : 4;

  return (
    <main className="flex min-h-screen flex-col bg-black text-white">
      <style>{animationCss}</style>

      <div className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-6 px-4 pb-32 pt-20 sm:px-6 sm:pt-20 sm:pb-36 lg:px-8">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl">
              <Image
                src="/logo.png"
                alt="Logo Sarana Go"
                width={56}
                height={56}
                priority
                className="h-full w-full object-contain"
              />
            </div>

            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-400">
                Sarana Go
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                Admin
              </h1>
            </div>
          </div>

          <button
            type="button"
            className="inline-flex items-center justify-center rounded-xl border border-red-500 bg-red-700 px-4 py-2.5 text-sm font-semibold text-slate-300 transition hover:border-red-500 hover:bg-red-800 hover:text-gray-300 disabled:cursor-not-allowed disabled:opacity-50"
            onClick={signOut}
          >
            <svg
              className=" h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M10 17l5-5-5-5m5 5H3m9-9h6a2 2 0 012 2v14a2 2 0 01-2 2h-6"
              />
            </svg>
          </button>
        </header>

        {/* Filter / form tambah data */}
        <section key={`filter-${kind}`} className={`${panelClass} sg-fade-in`}>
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
              <MasterFields
                kind={kind}
                form={form}
                setForm={setForm}
                showCodePlaceholder
              />

              <button type="submit" className={primaryButtonClass}>
                + Tambah {entityLabel}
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
        <section className={panelClass} aria-busy={tableLoading}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">{sectionTitle}</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex min-w-[4.5rem] items-center justify-center rounded-full border border-slate-600 bg-[#20242c] px-3 py-1.5 text-sm font-medium text-slate-300 ">
                {tableLoading ? (
                  <span className="h-3 w-10 animate-pulse rounded bg-slate-600" />
                ) : (
                  `${rows.length} data`
                )}
              </span>

              {kind === "checkins" && (
                <>
                  <button
                    type="button"
                    className={successButtonClass}
                    onClick={downloadExcel}
                    disabled={exporting}
                    aria-label="Unduh Excel"
                    title="Unduh seluruh data penumpang (semua tanggal) dalam format Excel"
                  >
                    {exporting ? <MiniSpinner /> : <DownloadIcon />}
                  </button>

                  <button
                    type="button"
                    className={dangerOutlineButtonClass}
                    onClick={openDeleteAll}
                    disabled={exporting}
                    aria-label="Hapus semua data penumpang"
                    title="Hapus seluruh data penumpang (semua tanggal)"
                  >
                    <TrashIcon />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-700/80">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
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
                      <th className="px-4 py-3.5">Aksi</th>
                    </>
                  ) : kind === "poolings" ? (
                    <>
                      <th className="px-4 py-3.5">Nama</th>
                      <th className="px-4 py-3.5">Lokasi</th>
                      <th className="px-4 py-3.5">Aksi</th>
                    </>
                  ) : (
                    <>
                      <th className="px-4 py-3.5">Nama shift</th>
                      <th className="px-4 py-3.5">Mulai</th>
                      <th className="px-4 py-3.5">Selesai</th>
                      <th className="px-4 py-3.5">Aksi</th>
                    </>
                  )}
                </tr>
              </thead>

              {tableLoading ? (
                <tbody key={`loading-${kind}`} className="sg-fade-in">
                  <tr>
                    <td colSpan={columnCount} className="p-0">
                      <TableLoading columns={columnCount} />
                    </td>
                  </tr>
                </tbody>
              ) : (
                <tbody
                  key={`rows-${kind}`}
                  className="sg-fade-in divide-y divide-slate-700/70"
                >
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
                            {new Date(r.checked_in_at).toLocaleString("id-ID")}
                          </td>
                          <td className="px-4 py-3.5">
                            <DeleteButton
                              onClick={() =>
                                openDelete(
                                  r.id,
                                  r.profiles?.full_name ?? "check-in ini",
                                )
                              }
                            />
                          </td>
                        </>
                      ) : kind === "buses" ? (
                        <>
                          <td className="px-4 py-3.5 font-semibold text-blue-300">
                            {r.code}
                          </td>
                          <td className="px-4 py-3.5 text-white">{r.name}</td>
                          <td className="px-4 py-3.5 text-slate-300">
                            {r.capacity}
                          </td>
                          <td className="px-4 py-3.5">
                            <RowActions
                              onEdit={() => openEdit(r)}
                              onDelete={() =>
                                openDelete(r.id, `${r.code} — ${r.name}`)
                              }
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
                            <RowActions
                              onEdit={() => openEdit(r)}
                              onDelete={() => openDelete(r.id, r.name)}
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
                            <RowActions
                              onEdit={() => openEdit(r)}
                              onDelete={() => openDelete(r.id, r.name)}
                            />
                          </td>
                        </>
                      )}
                    </tr>
                  ))}

                  {rows.length === 0 && (
                    <tr>
                      <td
                        colSpan={columnCount}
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
              )}
            </table>
          </div>
        </section>
      </div>

      <Footer />

      {/* Navigasi bawah (floating) */}
      <nav
        aria-label="Navigasi dashboard"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-4 sm:pb-6"
      >
        <div className="pointer-events-auto grid w-full max-w-xl grid-cols-4 gap-1 rounded-full border border-white/15 bg-[#3b3b3d]/90 p-2 shadow-2xl shadow-black/60 backdrop-blur-xl">
          {tabs.map(({ value, label, title }) => {
            const active = kind === value;

            return (
              <button
                key={value}
                type="button"
                title={title}
                aria-label={title}
                aria-current={active ? "page" : undefined}
                onClick={() => switchTab(value)}
                className={`flex flex-col items-center justify-center gap-1 rounded-full px-2 py-2.5 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                  active
                    ? "bg-white/10 text-blue-400"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                <TabIcon kind={value} />
                <span className="text-xs font-medium leading-none sm:text-sm">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modal edit */}
      {editing && (
        <Modal onClose={saving ? undefined : closeEdit}>
          <form onSubmit={submitEdit} className="grid gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                Edit data
              </p>
              <h3 className="mt-1 text-lg font-bold text-white">
                Ubah data {entityLabel}
              </h3>
            </div>

            <div className="grid gap-4">
              <MasterFields kind={kind} form={editForm} setForm={setEditForm} />
            </div>

            {modalError && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
              >
                {modalError}
              </div>
            )}

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={closeEdit}
                disabled={saving}
              >
                Batal
              </button>
              <button
                type="submit"
                className={primaryButtonClass}
                disabled={saving}
              >
                {saving ? "Menyimpan..." : "Simpan perubahan"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal konfirmasi hapus */}
      {deleteTarget && (
        <Modal onClose={deleting ? undefined : closeDelete}>
          <div className="grid gap-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-500/15 text-red-400">
              <svg
                className="h-7 w-7"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 6h18M8 6V4h8v2m-9 0l1 14h8l1-14M10 11v6M14 11v6" />
              </svg>
            </div>

            <div className="text-center">
              <h3 className="text-lg font-bold text-white">Hapus data ini?</h3>
              <p className="mt-2 text-sm text-slate-400">
                Anda akan menghapus{" "}
                <span className="font-semibold text-slate-200">
                  {deleteTarget.label}
                </span>
                . Tindakan ini tidak dapat dibatalkan.
              </p>
            </div>

            {modalError && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
              >
                {modalError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={closeDelete}
                disabled={deleting}
              >
                Batal
              </button>
              <button
                type="button"
                className={dangerButtonClass}
                onClick={confirmDelete}
                disabled={deleting}
              >
                {deleting ? "Menghapus..." : "Ya, hapus"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal konfirmasi hapus SEMUA data penumpang */}
      {deleteAllOpen && (
        <Modal onClose={deletingAll ? undefined : closeDeleteAll}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void confirmDeleteAll();
            }}
            className="grid gap-4"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-500/15 text-red-400">
              <svg
                className="h-7 w-7"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 9v4M12 17h.01" />
                <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
            </div>

            <div className="text-center">
              <h3 className="text-lg font-bold text-white">
                Hapus semua data penumpang?
              </h3>
              <p className="mt-2 text-sm text-slate-400">
                Seluruh data check-in penumpang di{" "}
                <span className="font-semibold text-slate-200">
                  semua tanggal
                </span>
                , bukan hanya yang tampil di tabel, akan dihapus permanen dan
                tidak dapat dikembalikan. Unduh Excel terlebih dahulu bila Anda
                masih memerlukan arsipnya.
              </p>
            </div>

            <button
              type="button"
              className={secondaryButtonClass}
              onClick={downloadExcel}
              disabled={exporting || deletingAll}
            >
              {exporting ? <MiniSpinner /> : <DownloadIcon />}
              <span className="ml-2">
                {exporting ? "Menyiapkan..." : "Download Excel dulu"}
              </span>
            </button>

            <label className={labelClass}>
              Ketik{" "}
              <span className="font-bold text-red-400">
                {DELETE_ALL_KEYWORD}
              </span>{" "}
              untuk mengonfirmasi
              <input
                value={deleteAllText}
                onChange={(e) => setDeleteAllText(e.target.value)}
                placeholder={DELETE_ALL_KEYWORD}
                autoComplete="off"
                autoFocus
                className={inputClass}
              />
            </label>

            {modalError && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
              >
                {modalError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={closeDeleteAll}
                disabled={deletingAll}
              >
                Batal
              </button>
              <button
                type="submit"
                className={dangerButtonClass}
                disabled={deletingAll || !deleteAllReady}
              >
                {deletingAll ? "Menghapus..." : "Ya, hapus semua"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Popup sukses animasi ceklis */}
      {success && <SuccessPopup message={success} />}
    </main>
  );
}

/* ---------- Helper ---------- */

function buildPayload(kind: Kind, f: FormState) {
  if (kind === "buses") {
    return {
      code: f.code.trim().toUpperCase(),
      name: f.name.trim(),
      capacity: Number(f.capacity),
    };
  }

  if (kind === "poolings") {
    return {
      name: f.name.trim(),
      location: f.location.trim() || null,
    };
  }

  if (kind === "shifts") {
    return {
      name: f.name.trim(),
      start_time: f.start_time,
      end_time: f.end_time,
    };
  }

  return null;
}

const animationCss = `
@keyframes sg-fade-in { from { opacity: 0 } to { opacity: 1 } }
@keyframes sg-pop-in {
  0% { opacity: 0; transform: scale(.85) translateY(8px) }
  100% { opacity: 1; transform: scale(1) translateY(0) }
}
@keyframes sg-draw { to { stroke-dashoffset: 0 } }
@keyframes sg-shimmer {
  0% { background-position: -400px 0 }
  100% { background-position: 400px 0 }
}
.sg-fade-in { animation: sg-fade-in .18s ease-out both }
.sg-pop-in { animation: sg-pop-in .25s cubic-bezier(.2,.9,.3,1.2) both }
.sg-circle {
  stroke-dasharray: 164; stroke-dashoffset: 164;
  animation: sg-draw .55s ease-out .1s forwards;
}
.sg-check {
  stroke-dasharray: 40; stroke-dashoffset: 40;
  animation: sg-draw .35s ease-out .55s forwards;
}
.sg-skeleton {
  background: linear-gradient(90deg, #2a2f39 25%, #3a4050 50%, #2a2f39 75%);
  background-size: 800px 100%;
  animation: sg-shimmer 1.3s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  .sg-fade-in, .sg-pop-in, .sg-skeleton { animation: none }
}
`;

/* ---------- Loading tabel ---------- */

function TableLoading({ columns }: { columns: number }) {
  const skeletonRows = 5;

  return (
    <div role="status" aria-live="polite" className="relative">
      <span className="sr-only">Memuat data...</span>

      {/* Baris skeleton */}
      <div className="divide-y divide-slate-700/70" aria-hidden="true">
        {Array.from({ length: skeletonRows }).map((_, rowIndex) => (
          <div
            key={rowIndex}
            className="grid gap-4 px-4 py-4"
            style={{
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: columns }).map((__, colIndex) => (
              <div
                key={colIndex}
                className="sg-skeleton h-4 rounded-md"
                style={{
                  width: `${60 + ((rowIndex * 7 + colIndex * 13) % 35)}%`,
                  animationDelay: `${(rowIndex + colIndex) * 60}ms`,
                }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function MiniSpinner() {
  return (
    <span
      className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
      aria-hidden="true"
    />
  );
}

function MasterFields({
  kind,
  form,
  setForm,
  showCodePlaceholder,
}: {
  kind: Kind;
  form: FormState;
  setForm: (value: FormState) => void;
  showCodePlaceholder?: boolean;
}) {
  return (
    <>
      {kind === "buses" && (
        <label className={labelClass}>
          Kode bus
          <input
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
            required
            placeholder={showCodePlaceholder ? "BUS-003" : undefined}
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
          onChange={(e) => setForm({ ...form, name: e.target.value })}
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
            onChange={(e) => setForm({ ...form, capacity: e.target.value })}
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
            onChange={(e) => setForm({ ...form, location: e.target.value })}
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
              onChange={(e) => setForm({ ...form, start_time: e.target.value })}
              required
              className={inputClass}
            />
          </label>

          <label className={labelClass}>
            Jam selesai
            <input
              type="time"
              value={form.end_time}
              onChange={(e) => setForm({ ...form, end_time: e.target.value })}
              required
              className={inputClass}
            />
          </label>
        </>
      )}
    </>
  );
}

function Modal({
  children,
  onClose,
}: {
  children: React.ReactNode;
  onClose?: () => void;
}) {
  return (
    <div
      className="sg-fade-in fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="sg-pop-in max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-700/70 bg-[#292d35] p-5 shadow-2xl shadow-black/50 sm:p-6"
      >
        {children}
      </div>
    </div>
  );
}

function SuccessPopup({ message }: { message: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="sg-fade-in pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm"
    >
      <div className="sg-pop-in flex w-full max-w-xs flex-col items-center gap-4 rounded-2xl border border-emerald-500/20 bg-[#292d35] px-6 py-8 text-center shadow-2xl shadow-black/50">
        <svg
          className="h-20 w-20"
          viewBox="0 0 64 64"
          fill="none"
          stroke="#34d399"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle className="sg-circle" cx="32" cy="32" r="26" />
          <path className="sg-check" d="M20 33l8 8 16-17" />
        </svg>

        <p className="text-base font-bold text-white">{message}</p>
      </div>
    </div>
  );
}

function RowActions({
  onEdit,
  onDelete,
}: {
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className="rounded-lg border border-blue-500/20 bg-blue-500/10 px-3 py-1.5 text-xs font-semibold text-blue-300 transition hover:bg-blue-500/20"
        onClick={onEdit}
      >
        Edit
      </button>
      <DeleteButton onClick={onDelete} />
    </div>
  );
}

function DeleteButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-400 transition hover:bg-red-500/20"
      onClick={onClick}
    >
      Hapus
    </button>
  );
}

function DownloadIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 6h18M8 6V4h8v2m-9 0l1 14h8l1-14M10 11v6M14 11v6" />
    </svg>
  );
}

function TabIcon({ kind }: { kind: Kind }) {
  const common = {
    className: "h-6 w-6 sm:h-7 sm:w-7",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  if (kind === "checkins") {
    // Manifest penumpang: ikon pengguna
    return (
      <svg {...common}>
        <path d="M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
        <circle cx="10" cy="7" r="4" />
        <path d="M20 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
      </svg>
    );
  }

  if (kind === "buses") {
    // Data bus: ikon bus
    return (
      <svg {...common}>
        <rect x="4" y="3" width="16" height="14" rx="2" />
        <path d="M4 11h16M8 21v-4M16 21v-4" />
        <circle cx="8" cy="14" r="0.5" />
        <circle cx="16" cy="14" r="0.5" />
      </svg>
    );
  }

  if (kind === "poolings") {
    // Data pooling: ikon lokasi
    return (
      <svg {...common}>
        <path d="M12 21s7-6.1 7-11a7 7 0 10-14 0c0 4.9 7 11 7 11z" />
        <circle cx="12" cy="10" r="2.5" />
      </svg>
    );
  }

  // Data shift: ikon jam
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}
