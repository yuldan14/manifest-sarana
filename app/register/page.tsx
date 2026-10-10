"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Footer from "@/components/Footer";

export default function RegisterPage() {
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [sid, setSid] = useState("");
  const [role, setRole] = useState<"karyawan" | "driver">("karyawan");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (password !== confirmPassword) {
      setError("Konfirmasi password tidak sama.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          fullName,
          sid,
          role,
          password,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Pendaftaran gagal.");
      }

      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  }

  const labelClass = "block text-sm font-medium text-slate-300";

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-black px-4 py-10 text-white">
      {/* Dekorasi latar */}
      <div className="pointer-events-none absolute -left-32 -top-32 h-80 w-80 rounded-full bg-blue-600/10 blur-[100px]" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-indigo-500/10 blur-[120px]" />

      {/* Kontainer utama */}
      <div className="relative z-10 w-full max-w-md">
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-3xl border border-slate-700/70 bg-[#292d35] p-6 shadow-2xl shadow-black/30 sm:p-9"
        >
          {/* Logo dan identitas aplikasi */}
          <div className="flex flex-col items-center pb-2 text-center">
            <div className="mb-5 flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl">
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
              Buat akun baru
            </h1>
          </div>

          {/* Nama lengkap */}
          <label className={labelClass}>
            <input
              required
              minLength={2}
              maxLength={100}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-600/80 bg-black px-4 py-3 text-sm text-white placeholder:text-slate-500 outline-none transition duration-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60"
              placeholder="Nama Lengkap"
              autoComplete="name"
              disabled={loading}
            />
          </label>

          {/* Nomor SID */}
          <label className={labelClass}>
            <input
              required
              minLength={3}
              maxLength={32}
              value={sid}
              onChange={(e) => setSid(e.target.value.toUpperCase())}
              className="mt-2 w-full rounded-xl border border-slate-600/80 bg-black px-4 py-3 text-sm text-white placeholder:text-slate-500 outline-none transition duration-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60"
              placeholder="Nomor SID"
              autoComplete="username"
              disabled={loading}
            />
          </label>

          {/* Pilihan role */}
          <label className={labelClass}>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as "karyawan" | "driver")}
              className="mt-2 w-full cursor-pointer appearance-none rounded-xl border border-slate-600/80 bg-black bg-[url('data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20viewBox=%270%200%2024%2024%27%20fill=%27none%27%20stroke=%27%239ca3af%27%20stroke-width=%272%27%3E%3Cpath%20stroke-linecap=%27round%27%20stroke-linejoin=%27round%27%20d=%27M19%209l-7%207-7-7%27/%3E%3C/svg%3E')] bg-[length:1.1rem] bg-[right_1rem_center] bg-no-repeat py-3 pl-4 pr-11 text-sm text-gray-500 outline-none transition duration-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60"
              disabled={loading}
            >
              <option value="karyawan">Karyawan</option>
              <option value="driver">Driver</option>
            </select>
          </label>

          {/* Password */}
          <label className={labelClass}>
            <input
              required
              minLength={8}
              maxLength={72}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-600/80 bg-black px-4 py-3 text-sm text-white placeholder:text-slate-500 outline-none transition duration-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60"
              placeholder="Password minimal 8 karakter"
              autoComplete="new-password"
              disabled={loading}
            />
          </label>

          {/* Konfirmasi password */}
          <label className={labelClass}>
            <input
              required
              minLength={8}
              maxLength={72}
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-600/80 bg-black px-4 py-3 text-sm text-white placeholder:text-slate-500 outline-none transition duration-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60"
              placeholder="Konfirmasi password "
              autoComplete="new-password"
              disabled={loading}
            />
          </label>

          {/* Pesan error */}
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
            >
              {error}
            </div>
          )}

          {/* Tombol daftar */}
          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3.5 font-semibold text-white shadow-lg shadow-blue-950/30 transition duration-200 hover:bg-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2 focus:ring-offset-[#292d35] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading && (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            )}
            {loading ? "Mendaftarkan..." : "Daftar"}
          </button>

          {/* Link login */}
          <p className="border-t border-slate-600/60 pt-5 text-center text-sm text-slate-400">
            Sudah punya akun?{" "}
            <Link
              href="/login"
              className="font-semibold text-blue-400 transition hover:text-blue-300 hover:underline"
            >
              Login
            </Link>
          </p>
        </form>

        <p className="mt-5 text-center text-xs text-slate-600">
          Sarana Go · Sistem Manajemen Transportasi
        </p>
      </div>
      <Footer/>
    </main>
  );
}
