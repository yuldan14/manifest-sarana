
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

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

function getToday() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function JadwalPage() {
  const router = useRouter();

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
      await requestManifest();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat manifest."
      );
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
    return <main className="p-8">Memuat data...</main>;
  }

  return (
    <main className="mx-auto grid max-w-6xl gap-5 p-4 md:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-blue-700">
            MANIFEST SARANA
          </p>
          <h1 className="text-2xl font-bold">
            Halo, {profile?.full_name ?? "Pengguna"}
          </h1>
          <p className="text-sm text-slate-500">
            Role: {profile?.role ?? "—"}
          </p>
        </div>

        <button className="btn-secondary" onClick={signOut}>
          Keluar
        </button>
      </header>

      <section className="panel grid gap-4">
        <h2 className="text-lg font-bold">
          {profile?.role === "driver"
            ? "Pilih manifest bus"
            : "Check-in penumpang"}
        </h2>

        <div className="grid gap-3 md:grid-cols-4">
          <label className="field">
            Tanggal
            <input
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                setChecked(false);
              }}
            />
          </label>

          <label className="field">
            Bus
            <select
              value={bus}
              onChange={(event) => {
                setBus(event.target.value);
                setChecked(false);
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

          <label className="field">
            Shift
            <select
              value={shift}
              onChange={(event) => {
                setShift(event.target.value);
                setChecked(false);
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

          <label className="field">
            Pooling
            <select
              value={pooling}
              onChange={(event) => {
                setPooling(event.target.value);
                setChecked(false);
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

        <div className="flex flex-wrap gap-2">
          {profile?.role === "karyawan" && (
            <button
              className="btn"
              disabled={!bus || !shift || !pooling || !date || submitting}
              onClick={submitCheckin}
            >
              {submitting ? "Memproses..." : "Check-in sekarang"}
            </button>
          )}

          <button
            className="btn-secondary"
            disabled={!bus || !shift || !pooling || !date}
            onClick={loadManifest}
          >
            Lihat manifest
          </button>
        </div>

        {selectedBus && (
          <p className="text-sm text-slate-500">
            Kapasitas bus: {selectedBus.capacity ?? "—"} penumpang.
            Kapasitas ini hanya informasi; pembatasan kapasitas belum
            diterapkan pada transaksi check-in.
          </p>
        )}

        {error && (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        )}

        {checked && (
          <div className="animate-[pop_.35s_ease-out] rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
            <div className="text-4xl text-emerald-600">✓</div>
            <p className="mt-2 font-bold text-emerald-800">
              Check-in berhasil!
            </p>
            <p className="text-sm text-emerald-700">
              Anda sudah masuk ke manifest pilihan.
            </p>
          </div>
        )}
      </section>

      <section className="panel grid gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Daftar penumpang</h2>
          <span className="text-sm text-slate-500">
            {passengers.length} orang
          </span>
        </div>

        {!bus || !shift || !pooling || !date ? (
          <p className="text-sm text-slate-500">
            Pilih tanggal, bus, shift, dan pooling, lalu tekan
            “Lihat manifest”.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>No.</th>
                  <th>Nama</th>
                  <th>Nomor SID</th>
                  <th>Waktu check-in</th>
                </tr>
              </thead>

              <tbody>
                {passengers.map((passenger, index) => (
                  <tr key={passenger.id}>
                    <td>{index + 1}</td>
                    <td>{passenger.profiles?.full_name ?? "—"}</td>
                    <td>{passenger.profiles?.sid ?? "—"}</td>
                    <td>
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
                      className="text-center text-slate-500"
                    >
                      Belum ada penumpang check-in pada jadwal ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
