"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, sid, role, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Pendaftaran gagal.");
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
      <form onSubmit={handleSubmit} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-8 shadow-lg">
        <div><p className="text-sm font-semibold uppercase tracking-widest text-blue-700">Manifest Sarana</p><h1 className="mt-2 text-2xl font-bold text-slate-900">Buat akun</h1><p className="mt-1 text-sm text-slate-600">Daftar dengan nama, SID, dan password.</p></div>
        <label className="block text-sm font-medium text-slate-700">Nama lengkap<input required minLength={2} maxLength={100} value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-blue-600" autoComplete="name" /></label>
        <label className="block text-sm font-medium text-slate-700">Nomor SID<input required minLength={3} maxLength={32} value={sid} onChange={(e) => setSid(e.target.value.toUpperCase())} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-blue-600" autoComplete="username" /></label>
        <label className="block text-sm font-medium text-slate-700">Daftar sebagai<select value={role} onChange={(e) => setRole(e.target.value as "karyawan" | "driver")} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-blue-600"><option value="karyawan">Karyawan</option><option value="driver">Driver</option></select></label>
        <label className="block text-sm font-medium text-slate-700">Password<input required minLength={8} maxLength={72} type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-blue-600" autoComplete="new-password" /></label>
        <label className="block text-sm font-medium text-slate-700">Konfirmasi password<input required minLength={8} maxLength={72} type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-blue-600" autoComplete="new-password" /></label>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <button disabled={loading} className="w-full rounded-lg bg-blue-700 px-4 py-3 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60">{loading ? "Mendaftarkan..." : "Daftar"}</button>
        <p className="text-center text-sm text-slate-600">Sudah punya akun? <Link href="/login" className="font-semibold text-blue-700 hover:underline">Login</Link></p>
      </form>
    </main>
  );
}
