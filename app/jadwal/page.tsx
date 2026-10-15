"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  createClient,
  type RealtimeChannel,
  type SupabaseClient,
} from "@supabase/supabase-js";
import Footer from "@/components/Footer";

type Master = {
  id: string;
  name: string;
  code?: string;
  capacity?: number;
  start_time?: string;
  end_time?: string;
};

type Profile = {
  id: string;
  full_name: string;
  sid: string;
  role: "admin" | "karyawan" | "driver";
};

type Passenger = {
  id: string;
  checked_in_at: string;
  profiles: { full_name: string; sid: string } | null;
};

type Tab = "jadwal" | "penumpang";

type RealtimeStatus = "connecting" | "live" | "offline";

type PopupState = { type: "success" | "error"; message: string };

// Set true untuk melihat log status realtime di Console browser (F12)
const DEBUG_REALTIME = true;

function debug(...args: unknown[]) {
  if (DEBUG_REALTIME) console.log("[realtime]", ...args);
}

// Nama tabel check-in di Supabase (sesuaikan bila berbeda)
const CHECKINS_TABLE = "checkins";

// Jeda singkat untuk menggabungkan banyak event beruntun menjadi 1 refresh
const REFETCH_DEBOUNCE_MS = 150;

// Channel & event broadcast: sinyal "ada perubahan check-in" antar pengguna.
// Tidak bergantung pada RLS / publication database, jadi pasti sampai.
const LIVE_CHANNEL = "manifest-live";
const BROADCAST_EVENT = "checkin-changed";

// Polling cadangan: jaring pengaman bila ada perubahan yang tidak ter-broadcast
const FALLBACK_POLL_LIVE_MS = 5000;
const FALLBACK_POLL_OFFLINE_MS = 3000;

// Zona waktu acuan untuk "hari ini" (WITA, sesuai Balikpapan)
const TIME_ZONE = "Asia/Makassar";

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

// Tanggal hari ini (YYYY-MM-DD) dengan zona waktu WITA, tidak bergantung
// pada zona waktu perangkat pengguna
function getToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
  }).format(new Date());
}

const inputClass =
  "mt-2 h-11 w-full rounded-xl border border-white/10 bg-[#3b404b] px-3.5 text-sm text-white shadow-sm shadow-black/20 outline-none transition-all duration-200 placeholder:text-gray-400 hover:border-white/25 hover:bg-[#434956] focus:border-blue-500 focus:bg-[#434956] focus:ring-4 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-50 [color-scheme:dark] [&>option]:bg-[#3b404b] [&>option]:text-white";

const buttonPrimary =
  "inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40";

const buttonSecondary =
  "inline-flex items-center justify-center rounded-xl border border-[#414753] bg-[#343943] px-4 py-2.5 text-sm font-semibold text-gray-200 transition hover:bg-[#414753] disabled:cursor-not-allowed disabled:opacity-40";

export default function JadwalPage() {
  const router = useRouter();

  const [tab, setTab] = useState<Tab>("jadwal");

  const [profile, setProfile] = useState<Profile | null>(null);
  const [buses, setBuses] = useState<Master[]>([]);
  const [poolings, setPoolings] = useState<Master[]>([]);
  const [shifts, setShifts] = useState<Master[]>([]);

  const [bus, setBus] = useState("");
  const [pooling, setPooling] = useState("");
  const [shift, setShift] = useState("");
  // Tanggal selalu hari ini dan tidak bisa diubah oleh pengguna
  const [date, setDate] = useState(getToday());
  const dateRef = useRef(date);

  const [passengers, setPassengers] = useState<Passenger[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [popup, setPopup] = useState<PopupState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingManifest, setLoadingManifest] = useState(false);

  // Real-time: status koneksi & penjaga request ganda
  const [realtime, setRealtime] = useState<RealtimeStatus>("connecting");
  const pollInFlight = useRef(false);

  const scheduleIncomplete = !bus || !shift || !pooling || !date;

  const selectedBus = useMemo(
    () => buses.find((item) => item.id === bus),
    [buses, bus]
  );

  const requestManifest = useCallback(
    async (options?: {
      bus?: string;
      pooling?: string;
      shift?: string;
      date?: string;
    }) => {
      const selected = {
        bus: options?.bus ?? bus,
        pooling: options?.pooling ?? pooling,
        shift: options?.shift ?? shift,
        date: options?.date ?? date,
      };

      if (
        !selected.bus ||
        !selected.pooling ||
        !selected.shift ||
        !selected.date
      ) {
        setPassengers([]);
        return;
      }

      const params = new URLSearchParams(selected);

      const response = await fetch(`/api/jadwal?${params.toString()}`, {
        method: "GET",
        cache: "no-store",
      });

      const result = await response.json();

      if (response.status === 401) {
        router.replace("/login");
        return;
      }

      if (!response.ok) {
        throw new Error(result.message || "Gagal memuat manifest.");
      }

      const next: Passenger[] = result.passengers ?? [];

      // Hanya update state bila data benar-benar berubah
      setPassengers((prev) =>
        JSON.stringify(prev) === JSON.stringify(next) ? prev : next
      );
    },
    [bus, pooling, shift, date, router]
  );

  // Selalu menunjuk ke versi terbaru requestManifest (jadwal terkini) tanpa
  // perlu membuat ulang koneksi realtime setiap pilihan jadwal berubah
  const requestManifestRef = useRef(requestManifest);

  // Tab & kelengkapan jadwal terkini, dibaca oleh listener realtime
  const viewRef = useRef({ tab, incomplete: scheduleIncomplete });

  // Perbarui ref setelah setiap render (bukan saat render) agar selalu
  // menunjuk ke nilai terbaru dan aman dengan React Compiler
  useEffect(() => {
    requestManifestRef.current = requestManifest;
    viewRef.current = { tab, incomplete: scheduleIncomplete };
  });

  // Channel broadcast, dipakai juga untuk mengirim sinyal setelah check-in
  const channelRef = useRef<RealtimeChannel | null>(null);

  const loadInitialData = useCallback(async () => {
    try {
      setError("");

      const response = await fetch("/api/jadwal", {
        method: "GET",
        cache: "no-store",
      });

      const result = await response.json();

      if (response.status === 401) {
        router.replace("/login");
        return;
      }

      if (!response.ok) {
        throw new Error(result.message || "Gagal memuat data.");
      }

      setProfile(result.user);
      setBuses(result.buses ?? []);
      setPoolings(result.poolings ?? []);
      setShifts(result.shifts ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat data jadwal."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadInitialData();
  }, [loadInitialData]);

  // Jaga agar tanggal selalu hari ini, termasuk saat halaman dibiarkan
  // terbuka melewati pergantian hari (00:00 WITA)
  useEffect(() => {
    const sync = () => {
      const today = getToday();

      if (dateRef.current === today) return;

      dateRef.current = today;
      setDate(today);
      setPassengers([]);
    };

    const interval = setInterval(sync, 60_000);
    document.addEventListener("visibilitychange", sync);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  // Popup hasil check-in hilang otomatis (gagal tampil sedikit lebih lama
  // agar pesannya sempat terbaca)
  useEffect(() => {
    if (!popup) return;

    const timer = setTimeout(
      () => setPopup(null),
      popup.type === "error" ? 2800 : 1800
    );
    return () => clearTimeout(timer);
  }, [popup]);

  // REAL-TIME — dua jalur sekaligus:
  //  #1 Perubahan langsung di tabel check-in (sama seperti halaman admin)
  //  #2 Broadcast antar pengguna (sinyal setelah seseorang check-in)
  // Keduanya hanya menjadi sinyal; datanya diambil ulang lewat /api/jadwal.
  useEffect(() => {
    if (loading) return;

    const supabase = getSupabase();

    if (!supabase) {
      // Env Supabase belum diset: andalkan polling cadangan
      setRealtime("offline");
      return;
    }

    setRealtime("connecting");

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let dbChannel: RealtimeChannel | null = null;
    let bcChannel: RealtimeChannel | null = null;

    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        // Ambil data selama jadwal lengkap, di tab mana pun
        if (viewRef.current.incomplete) {
          debug("sinyal diterima, tapi jadwal belum lengkap → dilewati");
          return;
        }

        debug("sinyal diterima → ambil ulang daftar penumpang");

        requestManifestRef.current().catch(() => {
          // Refresh latar belakang: abaikan error, data lama tetap tampil
        });
      }, REFETCH_DEBOUNCE_MS);
    };

    (async () => {
      // Bersihkan channel sisa (mis. dari render ganda Strict Mode) sebelum
      // membuat yang baru, supaya listener tidak gagal terpasang
      const stale = supabase
        .getChannels()
        .filter(
          (c) =>
            c.topic === `realtime:${LIVE_CHANNEL}` ||
            c.topic === `realtime:${LIVE_CHANNEL}-db`
        );

      await Promise.all(stale.map((c) => supabase.removeChannel(c)));

      if (cancelled) return;

      // #1 Perubahan database
      dbChannel = supabase
        .channel(`${LIVE_CHANNEL}-db`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: CHECKINS_TABLE },
          (payload) => {
            debug("event database:", payload.eventType);
            refresh();
          }
        )
        .subscribe((status, err) => {
          debug("channel database:", status, err ?? "");
        });

      // #2 Broadcast
      bcChannel = supabase
        .channel(LIVE_CHANNEL)
        .on("broadcast", { event: BROADCAST_EVENT }, () => {
          debug("event broadcast diterima");
          refresh();
        })
        .subscribe((status) => {
          debug("channel broadcast:", status);
          if (cancelled) return;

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

      channelRef.current = bcChannel;
    })();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      channelRef.current = null;
      if (dbChannel) void supabase.removeChannel(dbChannel);
      if (bcChannel) void supabase.removeChannel(bcChannel);
    };
  }, [loading]);

  // Ambil data terbaru begitu tab Penumpang dibuka / jadwal berubah
  useEffect(() => {
    if (loading || tab !== "penumpang" || scheduleIncomplete) return;

    requestManifestRef.current().catch(() => {
      // abaikan error latar belakang
    });
  }, [loading, tab, scheduleIncomplete]);

  // Polling cadangan: jaring pengaman bila realtime terputus / ada perubahan
  // yang tidak sempat ter-broadcast (mis. data diubah langsung di database)
  useEffect(() => {
    if (loading || tab !== "penumpang" || scheduleIncomplete) return;

    const tick = () => {
      // Lewati bila tab browser tidak terlihat atau request sebelumnya belum selesai
      if (document.hidden || pollInFlight.current) return;

      debug("polling cadangan");
      pollInFlight.current = true;
      requestManifestRef
        .current()
        .catch(() => {
          // abaikan error saat polling latar belakang
        })
        .finally(() => {
          pollInFlight.current = false;
        });
    };

    const interval = setInterval(
      tick,
      realtime === "live" ? FALLBACK_POLL_LIVE_MS : FALLBACK_POLL_OFFLINE_MS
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
  }, [loading, tab, scheduleIncomplete, realtime]);

  async function loadManifest() {
    try {
      setError("");
      setLoadingManifest(true);
      await requestManifest();
      // Setelah manifest dimuat, langsung tampilkan tab data penumpang
      setTab("penumpang");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat manifest."
      );
    } finally {
      setLoadingManifest(false);
    }
  }

  async function submitCheckin() {
    if (!profile || profile.role !== "karyawan" || submitting) return;

    if (!bus || !pooling || !shift || !date) {
      setPopup({
        type: "error",
        message: "Lengkapi tanggal, bus, shift, dan pooling.",
      });
      return;
    }

    setError("");
    setPopup(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/jadwal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bus, pooling, shift, date }),
      });

      const result = await response.json();

      if (response.status === 401) {
        router.replace("/login");
        return;
      }

      if (!response.ok) {
        throw new Error(result.message || "Check-in gagal.");
      }

      setPopup({ type: "success", message: "Check-in berhasil!" });

      // Beri tahu semua halaman yang sedang terbuka agar daftar langsung diperbarui
      void channelRef.current?.send({
        type: "broadcast",
        event: BROADCAST_EVENT,
        payload: { at: Date.now() },
      });

      // Gagal memuat ulang daftar tidak berarti check-in gagal
      await requestManifest().catch(() => {});
    } catch (err) {
      setPopup({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat check-in.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function signOut() {
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
      });

      if (!response.ok) {
        setError("Gagal keluar. Silakan coba kembali.");
        return;
      }

      router.replace("/login");
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server saat keluar.");
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#101216] p-6 text-gray-300">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#414753] border-t-blue-500" />
          <p className="text-sm">Memuat data jadwal...</p>
        </div>
      </main>
    );
  }

  // Header hanya menampilkan kata pertama dari nama lengkap
  const firstName =
    profile?.full_name?.trim().split(/\s+/)[0] || "Pengguna";

  const tabs = [
    {
      value: "jadwal",
      label: "Jadwal",
      title: "Jadwal perjalanan",
    },
    {
      value: "penumpang",
      label: "Penumpang",
      title: "Data penumpang",
    },
  ] as const;

  return (
    <main className="flex min-h-screen flex-col bg-black text-gray-100">
      <style>{animationCss}</style>

      <div className="mx-auto grid w-full max-w-6xl flex-1 content-start gap-5 px-4 pb-32 pt-20 md:px-8 md:pt-20 md:pb-36">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#343943] bg-[#292d35] p-4 shadow-lg shadow-black/10 md:p-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl">
              <Image
                src="/logo.png"
                alt="Logo Manifest Sarana"
                width={48}
                height={48}
                className="h-full w-full object-contain"
                priority
              />
            </div>

            <div className="min-w-0">
              <p className="text-xs font-bold tracking-[0.18em] text-blue-400">
                Sarana Go
              </p>
              <h1 className="mt-1 truncate text-xl font-bold md:text-2xl">
                Halo, {firstName}
              </h1>
            </div>
          </div>

          <button className="inline-flex items-center justify-center rounded-xl border border-red-500 bg-red-700 px-4 py-2.5 text-sm font-semibold text-slate-300 transition hover:border-red-500 hover:bg-red-800 hover:text-gray-300 disabled:cursor-not-allowed disabled:opacity-50" onClick={signOut}>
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

        {/* Tab: Jadwal perjalanan */}
        {tab === "jadwal" && (
          <section className="grid gap-5 rounded-2xl border border-[#343943] bg-[#292d35] p-4 shadow-lg shadow-black/10 md:p-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                Jadwal perjalanan
              </p>
              <h2 className="mt-1 text-lg font-bold md:text-xl">
                {profile?.role === "driver"
                  ? "Pilih manifest bus"
                  : "Check-in penumpang"}
              </h2>
              <p className="mt-1 text-sm text-gray-400">
                Pilih bus, shift, dan pooling untuk melihat daftar penumpang
                hari ini.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <label className="block text-sm font-medium text-gray-300">
                Tanggal
                <input
                  type="date"
                  className={`${inputClass} cursor-not-allowed opacity-70`}
                  value={date}
                  readOnly
                  tabIndex={-1}
                  aria-readonly="true"
                  onKeyDown={(event) => event.preventDefault()}
                  onClick={(event) => event.preventDefault()}
                />
              </label>

              <label className="block text-sm font-medium text-gray-300">
                Bus
                <select
                  className={inputClass}
                  value={bus}
                  onChange={(event) => {
                    setBus(event.target.value);
                    setPassengers([]);
                  }}
                >
                  <option value="">Pilih bus</option>
                  {buses.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} — {item.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium text-gray-300">
                Shift
                <select
                  className={inputClass}
                  value={shift}
                  onChange={(event) => {
                    setShift(event.target.value);
                    setPassengers([]);
                  }}
                >
                  <option value="">Pilih shift</option>
                  {shifts.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.start_time?.slice(0, 5)}–
                      {item.end_time?.slice(0, 5)})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium text-gray-300">
                Pooling
                <select
                  className={inputClass}
                  value={pooling}
                  onChange={(event) => {
                    setPooling(event.target.value);
                    setPassengers([]);
                  }}
                >
                  <option value="">Pilih pooling</option>
                  {poolings.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-wrap gap-3">
              {profile?.role === "karyawan" && (
                <button
                  className={buttonPrimary}
                  disabled={scheduleIncomplete || submitting}
                  onClick={submitCheckin}
                >
                  {submitting ? (
                    <>
                      <span className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                      Memproses...
                    </>
                  ) : (
                    <>
                      <svg
                        className="mr-2 h-4 w-4"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M5 12l4 4L19 6"
                        />
                      </svg>
                      Check-in
                    </>
                  )}
                </button>
              )}

              <button
                className={buttonSecondary}
                disabled={scheduleIncomplete || loadingManifest}
                onClick={loadManifest}
              >
                {loadingManifest ? (
                  <>
                    <span className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-gray-400/40 border-t-gray-200" />
                    Memuat...
                  </>
                ) : (
                  <>
                    <svg
                      className="mr-2 h-4 w-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"
                      />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                    Manifest
                  </>
                )}
              </button>
            </div>

            {selectedBus && (
              <div className="rounded-xl border border-blue-500/20 bg-blue-500/10 p-3">
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-blue-500/15 p-2 text-blue-400">
                    <svg
                      className="h-5 w-5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M5 17h14l-1-9H6l-1 9zm3 0v2m8-2v2M7 8l1-3h8l1 3M7 12h.01M17 12h.01"
                      />
                    </svg>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-blue-300">
                      Kapasitas Bus: {selectedBus.capacity ?? "—"} penumpang
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-gray-400">
                      Kapasitas ini hanya informasi. Pembatasan kapasitas belum
                      diterapkan pada transaksi check-in.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div
                className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300"
                role="alert"
              >
                <svg
                  className="mt-0.5 h-5 w-5 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 8v4m0 4h.01"
                  />
                </svg>
                <p>{error}</p>
              </div>
            )}
          </section>
        )}

        {/* Tab: Data penumpang */}
        {tab === "penumpang" && (
          <section className="grid gap-4 rounded-2xl border border-[#343943] bg-[#292d35] p-4 shadow-lg shadow-black/10 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                  Data penumpang
                </p>
                <h2 className="mt-1 text-lg font-bold md:text-xl">
                  Daftar penumpang
                </h2>
              </div>

              <div className="rounded-xl border border-[#414753] bg-[#20242c] px-3 py-2">
                <span className="text-lg font-bold text-blue-400">
                  {passengers.length}
                </span>
                <span className="ml-1.5 text-sm text-gray-400">orang</span>
              </div>
            </div>

            {error && (
              <div
                className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300"
                role="alert"
              >
                <p>{error}</p>
              </div>
            )}

            {scheduleIncomplete ? (
              <div className="rounded-xl border border-dashed border-[#414753] bg-[#20242c]/60 px-4 py-10 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#343943] text-gray-400">
                  <svg
                    className="h-6 w-6"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"
                    />
                  </svg>
                </div>
                <p className="mt-3 font-medium text-gray-300">
                  Jadwal belum dipilih
                </p>
                <p className="mt-1 text-sm text-gray-500">
                  Buka tab Jadwal, pilih bus, shift, dan pooling, lalu tekan
                  “Manifest”.
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-[#414753]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] border-collapse text-left text-sm">
                    <thead className="bg-[#20242c] text-xs uppercase tracking-wider text-gray-400">
                      <tr>
                        <th className="px-4 py-3.5 font-semibold">No.</th>
                        <th className="px-4 py-3.5 font-semibold">Nama</th>
                        <th className="px-4 py-3.5 font-semibold">
                          Nomor SID
                        </th>
                        <th className="px-4 py-3.5 font-semibold">
                          Waktu check-in
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-[#414753]/70">
                      {passengers.map((passenger, index) => (
                        <tr
                          key={passenger.id}
                          className="transition hover:bg-[#343943]/60"
                        >
                          <td className="px-4 py-3.5 text-gray-500">
                            {index + 1}
                          </td>
                          <td className="px-4 py-3.5 font-medium text-gray-200">
                            {passenger.profiles?.full_name ?? "—"}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-gray-400">
                            {passenger.profiles?.sid ?? "—"}
                          </td>
                          <td className="px-4 py-3.5 text-gray-400">
                            {passenger.checked_in_at
                              ? new Date(
                                  passenger.checked_in_at
                                ).toLocaleString("id-ID", {
                                  timeZone: TIME_ZONE,
                                })
                              : "—"}
                          </td>
                        </tr>
                      ))}

                      {passengers.length === 0 && (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-4 py-12 text-center text-gray-500"
                          >
                            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#343943]">
                              <svg
                                className="h-5 w-5"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.7"
                                aria-hidden="true"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  d="M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2m6-10a4 4 0 100-8 4 4 0 000 8zm10 10v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"
                                />
                              </svg>
                            </div>
                            <p className="mt-3 font-medium text-gray-300">
                              Belum ada penumpang
                            </p>
                            <p className="mt-1 text-xs">
                              Belum ada penumpang check-in pada jadwal ini.
                            </p>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      <Footer />

      {/* Navigasi bawah (floating) */}
      <nav
        aria-label="Navigasi jadwal"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-4 sm:pb-6"
      >
        <div className="pointer-events-auto grid w-full max-w-sm grid-cols-2 gap-1 rounded-full border border-white/15 bg-[#3b3b3d]/90 p-2 shadow-2xl shadow-black/60 backdrop-blur-xl">
          {tabs.map(({ value, label, title }) => {
            const active = tab === value;

            return (
              <button
                key={value}
                type="button"
                title={title}
                aria-label={title}
                aria-current={active ? "page" : undefined}
                onClick={() => setTab(value)}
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

      {/* Popup sukses animasi ceklis */}
      {popup && <ResultPopup type={popup.type} message={popup.message} />}
    </main>
  );
}

/* ---------- Animasi & popup ---------- */

const animationCss = `
@keyframes sg-fade-in { from { opacity: 0 } to { opacity: 1 } }
@keyframes sg-pop-in {
  0% { opacity: 0; transform: scale(.85) translateY(8px) }
  100% { opacity: 1; transform: scale(1) translateY(0) }
}
@keyframes sg-draw { to { stroke-dashoffset: 0 } }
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
.sg-cross-1 {
  stroke-dasharray: 30; stroke-dashoffset: 30;
  animation: sg-draw .25s ease-out .55s forwards;
}
.sg-cross-2 {
  stroke-dasharray: 30; stroke-dashoffset: 30;
  animation: sg-draw .25s ease-out .75s forwards;
}
@keyframes sg-shake {
  0%, 100% { transform: translateX(0) }
  20% { transform: translateX(-6px) }
  40% { transform: translateX(6px) }
  60% { transform: translateX(-4px) }
  80% { transform: translateX(4px) }
}
.sg-shake { animation: sg-shake .4s ease-in-out .55s both }
@media (prefers-reduced-motion: reduce) {
  .sg-fade-in, .sg-pop-in, .sg-shake { animation: none }
  .sg-circle, .sg-check, .sg-cross-1, .sg-cross-2 {
    animation: none; stroke-dashoffset: 0
  }
}
`;

function ResultPopup({
  type,
  message,
}: {
  type: "success" | "error";
  message: string;
}) {
  const isSuccess = type === "success";

  return (
    <div
      role={isSuccess ? "status" : "alert"}
      aria-live={isSuccess ? "polite" : "assertive"}
      className="sg-fade-in pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm"
    >
      <div
        className={`sg-pop-in flex w-full max-w-xs flex-col items-center gap-4 rounded-2xl border bg-[#292d35] px-6 py-8 text-center shadow-2xl shadow-black/50 ${
          isSuccess ? "border-emerald-500/20" : "border-red-500/20"
        }`}
      >
        <svg
          className={`h-20 w-20 ${isSuccess ? "" : "sg-shake"}`}
          viewBox="0 0 64 64"
          fill="none"
          stroke={isSuccess ? "#34d399" : "#f87171"}
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle className="sg-circle" cx="32" cy="32" r="26" />

          {isSuccess ? (
            <path className="sg-check" d="M20 33l8 8 16-17" />
          ) : (
            <>
              <path className="sg-cross-1" d="M23 23l18 18" />
              <path className="sg-cross-2" d="M41 23L23 41" />
            </>
          )}
        </svg>

        <div className="grid gap-1">
          <p className="text-base font-bold text-white">
            {isSuccess ? message : "Check-in gagal"}
          </p>
          {!isSuccess && (
            <p className="text-sm text-slate-400">{message}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function TabIcon({ kind }: { kind: Tab }) {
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

  if (kind === "jadwal") {
    // Jadwal perjalanan: ikon kalender
    return (
      <svg {...common}>
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
    );
  }

  // Data penumpang: ikon pengguna
  return (
    <svg {...common}>
      <path d="M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
      <circle cx="10" cy="7" r="4" />
      <path d="M20 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
    </svg>
  );
}