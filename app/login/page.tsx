
"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();

  const [sid, setSid] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sid, password }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Login gagal.");
      }

      router.replace(
        result.user.role === "admin" ? "/admin" : "/jadwal"
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Terjadi kesalahan."
      );
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "mt-2 w-full rounded-xl border border-slate-600/80 bg-[#20242c] px-4 py-3 text-sm text-gray-600 placeholder:text-slate-500 outline-none transition duration-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60";

  const labelClass = "block text-sm font-medium text-slate-300";

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#101216] px-4 py-10 text-white">

      {/* Dekorasi latar belakang */}
      <div className="pointer-events-none absolute -left-32 -top-32 h-80 w-80 rounded-full bg-blue-600/10 blur-[100px]" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-indigo-500/10 blur-[120px]" />

      {/* Kontainer login */}
      <div className="relative z-10 w-full max-w-md">
        <form
          onSubmit={handleSubmit}
          className="space-y-6 rounded-3xl border border-slate-700/70 bg-[#292d35] p-6 shadow-2xl shadow-black/30 sm:p-9"
        >
          {/* Logo dan judul */}
          <div className="flex flex-col items-center pb-2 text-center">
            <div className="mb-5 flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl ">
              <Image
                src="/logo.png"
                alt="Logo Manifest Sarana"
                width={72}
                height={72}
                priority
                className="h-full w-full object-contain"
              />
            </div>

            <p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-400">
              Sarana Go
            </p>

            <h1 className="mt-3 text-2xl font-bold tracking-tight text-white">
              Masuk ke akun
            </h1>

            <p className="mt-2 max-w-xs text-sm leading-relaxed text-slate-400">
              Masuk menggunakan nomor SID dan password Anda.
            </p>
          </div>

          {/* Nomor SID */}
          <label className={labelClass}>
            Nomor SID
            <input
              autoComplete="username"
              required
              minLength={3}
              maxLength={32}
              value={sid}
              onChange={(e) => setSid(e.target.value.toUpperCase())}
              className={inputClass}
              placeholder="Contoh: SID123"
              disabled={loading}
            />
          </label>

          {/* Password */}
          <label className={labelClass}>
            Password
            <input
              autoComplete="current-password"
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
              placeholder="Masukkan password"
              disabled={loading}
            />
          </label>

          {/* Pesan kesalahan */}
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
            >
              {error}
            </div>
          )}

          {/* Tombol login */}
          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3.5 font-semibold text-white shadow-lg shadow-blue-950/30 transition duration-200 hover:bg-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2 focus:ring-offset-[#292d35] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading && (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            )}
            {loading ? "Memproses..." : "Login"}
          </button>

          {/* Link pendaftaran */}
          <p className="border-t border-slate-600/60 pt-5 text-center text-sm text-slate-400">
            Belum punya akun?{" "}
            <Link
              href="/register"
              className="font-semibold text-blue-400 transition hover:text-blue-300 hover:underline"
            >
              Daftar sekarang
            </Link>
          </p>
        </form>

        <p className="mt-5 text-center text-xs text-slate-600">
          Sarana Go · Sistem Manajemen Transportasi
        </p>
      </div>
    </main>
  );
}
