"use client";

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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sid, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Login gagal.");
      router.replace(result.user.role === "admin" ? "/admin" : "/jadwal");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
      <form onSubmit={handleSubmit} className="w-full max-w-md space-y-5 rounded-2xl bg-white p-8 shadow-lg">
        <div><p className="text-sm font-semibold uppercase tracking-widest text-blue-700">Manifest Sarana</p><h1 className="mt-2 text-2xl font-bold text-slate-900">Masuk ke akun</h1><p className="mt-1 text-sm text-slate-600">Gunakan nomor SID dan password.</p></div>
        <label className="block text-sm font-medium text-slate-700">Nomor SID<input autoComplete="username" required value={sid} onChange={(e) => setSid(e.target.value.toUpperCase())} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-blue-600" placeholder="Contoh: SID123" /></label>
        <label className="block text-sm font-medium text-slate-700">Password<input autoComplete="current-password" required type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-blue-600" placeholder="Masukkan password" /></label>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <button disabled={loading} className="w-full rounded-lg bg-blue-700 px-4 py-3 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60">{loading ? "Memproses..." : "Login"}</button>
        <p className="text-center text-sm text-slate-600">Belum punya akun? <Link href="/register" className="font-semibold text-blue-700 hover:underline">Daftar</Link></p>
      </form>
    </main>
  );
}
