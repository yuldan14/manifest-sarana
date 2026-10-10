"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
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

function getToday() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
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
  const [date, setDate] = useState(getToday());

  const [passengers, setPassengers] = useState<Passenger[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadingManifest, setLoadingManifest] = useState(false);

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

      setPassengers(result.passengers ?? []);
    },
    [bus, pooling, shift, date, router]
  );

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
      setError("Lengkapi tanggal, bus, shift, dan pooling.");
      return;
    }

    setError("");
    setChecked(false);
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

      setChecked(true);
      await requestManifest();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Terjadi kesalahan saat check-in."
      );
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

  const scheduleIncomplete = !bus || !shift || !pooling || !date;

  return (
    <main className="flex min-h-screen flex-col bg-black text-gray-100">
      <div className="mx-auto grid w-full max-w-6xl flex-1 content-start gap-5 px-4 py-6 md:px-8 md:py-8">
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
                Halo, {profile?.full_name ?? "Pengguna"}
              </h1>
            </div>
          </div>

          <button className={buttonSecondary} onClick={signOut}>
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
                d="M10 17l5-5-5-5m5 5H3m9-9h6a2 2 0 012 2v14a2 2 0 01-2 2h-6"
              />
            </svg>
            Keluar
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
                Pilih tanggal, bus, shift, dan pooling untuk melihat daftar
                penumpang sesuai jadwal.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <label className="block text-sm font-medium text-gray-300">
                Tanggal
                <input
                  type="date"
                  className={inputClass}
                  value={date}
                  onChange={(event) => {
                    setDate(event.target.value);
                    setChecked(false);
                    setPassengers([]);
                  }}
                />
              </label>

              <label className="block text-sm font-medium text-gray-300">
                Bus
                <select
                  className={inputClass}
                  value={bus}
                  onChange={(event) => {
                    setBus(event.target.value);
                    setChecked(false);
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
                    setChecked(false);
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
                    setChecked(false);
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
                      Check-in sekarang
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
                    Lihat manifest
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

            {checked && (
              <div className="animate-[pop_.35s_ease-out] rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-3xl font-bold text-emerald-400">
                  ✓
                </div>
                <p className="mt-3 font-bold text-emerald-300">
                  Check-in berhasil!
                </p>
                <p className="mt-1 text-sm text-gray-400">
                  Anda sudah masuk ke manifest pilihan. Buka tab Penumpang untuk
                  melihat daftarnya.
                </p>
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
                  Buka tab Jadwal, pilih tanggal, bus, shift, dan pooling, lalu
                  tekan “Lihat manifest”.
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
                                ).toLocaleString("id-ID")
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
    </main>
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