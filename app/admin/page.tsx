"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Row = Record<string, any>;

export default function AdminPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [kind, setKind] = useState<"buses"|"poolings"|"shifts"|"checkins">("checkins");
  const [rows, setRows] = useState<Row[]>([]);
  const [date, setDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [busFilter, setBusFilter] = useState(""); const [poolFilter, setPoolFilter] = useState(""); const [shiftFilter, setShiftFilter] = useState("");
  const [buses, setBuses] = useState<Row[]>([]); const [poolings, setPoolings] = useState<Row[]>([]); const [shifts, setShifts] = useState<Row[]>([]);
  const [form, setForm] = useState({ code:"", name:"", capacity:"40", location:"", start_time:"06:00", end_time:"18:00" });

  async function adminRequest(url: string, init?: RequestInit) {
    const response = await fetch(url, init);
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Permintaan gagal.");
    return result;
  }

  async function loadMasters() {
    const result = await adminRequest("/api/admin?kind=masters");
    setBuses(result.buses); setPoolings(result.poolings); setShifts(result.shifts);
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
      setError(err instanceof Error ? err.message : "Gagal memuat data.");
      setRows([]);
    }
  }
  useEffect(()=>{ (async()=>{
    try {
      await loadMasters();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data master.");
    } finally {
      setLoading(false);
    }
  })(); },[]);
  useEffect(()=>{if(!loading) void loadRows();},[kind,date,busFilter,poolFilter,shiftFilter,loading]);

  async function addMaster(e: React.FormEvent) {
    e.preventDefault(); setError("");
    try {
      const data = kind==="buses"
        ? {code:form.code.trim().toUpperCase(),name:form.name.trim(),capacity:Number(form.capacity)}
        : kind==="poolings"
          ? {name:form.name.trim(),location:form.location.trim()||null}
          : kind==="shifts"
            ? {name:form.name.trim(),start_time:form.start_time,end_time:form.end_time}
            : null;
      if (!data) return;
      await adminRequest("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", entity: kind, data }),
      });
      setForm({code:"",name:"",capacity:"40",location:"",start_time:"06:00",end_time:"18:00"});
      await loadMasters(); await loadRows();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menambahkan data.");
    }
  }
  async function toggleActive(row: Row) {
    if (kind === "checkins") return;
    try {
      await adminRequest("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle", entity: kind, id: row.id, active: !row.active }),
      });
      await loadMasters(); await loadRows();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah status.");
    }
  }
  async function deleteCheckin(id:string) {
    if(!confirm("Hapus data check-in ini?")) return;
    try {
      await adminRequest("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "deleteCheckin", id }),
      });
      await loadRows();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus check-in.");
    }
  }
  async function signOut(){
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) {
      const result = await response.json();
      setError(result.message || "Logout gagal.");
      return;
    }
    router.replace("/login");
    router.refresh();
  }
  if(loading)return <main className="p-8">Memuat dashboard admin...</main>;
  return <main className="max-w-7xl mx-auto p-4 md:p-8 grid gap-5">
    <header className="flex flex-wrap justify-between items-center gap-3"><div><p className="text-sm font-bold text-blue-700">MANIFEST SARANA / ADMIN</p><h1 className="text-2xl font-bold mt-1">Dashboard Admin</h1><p className="text-sm text-slate-500">Kelola manifest dan data master.</p></div><button className="btn-secondary" onClick={signOut}>Keluar</button></header>
    <section className="panel grid gap-4">
      <div className="flex flex-wrap gap-2">{([["checkins","Manifest penumpang"],["buses","Data bus"],["poolings","Data pooling"],["shifts","Data shift"]] as const).map(([v,l])=><button key={v} className={kind===v?"btn":"btn-secondary"} onClick={()=>setKind(v)}>{l}</button>)}</div>
      {kind==="checkins" ? <div className="grid md:grid-cols-4 gap-3">
        <label className="field">Tanggal<input type="date" value={date} onChange={e=>setDate(e.target.value)} /></label>
        <label className="field">Bus<select value={busFilter} onChange={e=>setBusFilter(e.target.value)}><option value="">Semua bus</option>{buses.map(b=><option key={b.id} value={b.id}>{b.code} — {b.name}</option>)}</select></label>
        <label className="field">Pooling<select value={poolFilter} onChange={e=>setPoolFilter(e.target.value)}><option value="">Semua pooling</option>{poolings.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="field">Shift<select value={shiftFilter} onChange={e=>setShiftFilter(e.target.value)}><option value="">Semua shift</option>{shifts.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      </div> : <form onSubmit={addMaster} className="grid md:grid-cols-4 gap-3 items-end">
        {kind==="buses" && <label className="field">Kode bus<input value={form.code} onChange={e=>setForm({...form,code:e.target.value})} required placeholder="BUS-003" /></label>}
        <label className="field">{kind==="buses"?"Nama bus":kind==="poolings"?"Nama pooling":"Nama shift"}<input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} required /></label>
        {kind==="buses" && <label className="field">Kapasitas<input type="number" min="1" value={form.capacity} onChange={e=>setForm({...form,capacity:e.target.value})} required /></label>}
        {kind==="poolings" && <label className="field">Lokasi (opsional)<input value={form.location} onChange={e=>setForm({...form,location:e.target.value})} /></label>}
        {kind==="shifts" && <><label className="field">Jam mulai<input type="time" value={form.start_time} onChange={e=>setForm({...form,start_time:e.target.value})} required /></label><label className="field">Jam selesai<input type="time" value={form.end_time} onChange={e=>setForm({...form,end_time:e.target.value})} required /></label></>}
        <button className="btn">Tambah {kind==="buses"?"bus":kind==="poolings"?"pooling":"shift"}</button>
      </form>}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </section>
    <section className="panel grid gap-3">
      <div className="flex justify-between items-center"><h2 className="text-lg font-bold">{kind==="checkins"?"Data penumpang":kind==="buses"?"Master bus":kind==="poolings"?"Master pooling":"Master shift"}</h2><span className="text-sm text-slate-500">{rows.length} data</span></div>
      <div className="table-wrap"><table><thead><tr>{kind==="checkins"?<><th>Tanggal</th><th>Nama</th><th>SID</th><th>Bus</th><th>Pooling</th><th>Shift</th><th>Waktu check-in</th><th>Aksi</th></>:kind==="buses"?<><th>Kode</th><th>Nama bus</th><th>Kapasitas</th><th>Status</th><th>Aksi</th></>:kind==="poolings"?<><th>Nama</th><th>Lokasi</th><th>Status</th><th>Aksi</th></>:<><th>Nama shift</th><th>Mulai</th><th>Selesai</th><th>Status</th><th>Aksi</th></>}</tr></thead><tbody>
      {rows.map(r=><tr key={r.id}>{kind==="checkins"?<><td>{r.travel_date}</td><td>{r.profiles?.full_name??"—"}</td><td>{r.profiles?.sid??"—"}</td><td>{r.buses?.code} — {r.buses?.name}</td><td>{r.poolings?.name}</td><td>{r.shifts?.name}</td><td>{new Date(r.checked_in_at).toLocaleString("id-ID")}</td><td><button className="text-red-600 font-bold" onClick={()=>deleteCheckin(r.id)}>Hapus</button></td></>:kind==="buses"?<><td>{r.code}</td><td>{r.name}</td><td>{r.capacity}</td><td>{r.active?"Aktif":"Nonaktif"}</td><td><button className="text-blue-700 font-bold" onClick={()=>toggleActive(r)}>{r.active?"Nonaktifkan":"Aktifkan"}</button></td></>:kind==="poolings"?<><td>{r.name}</td><td>{r.location??"—"}</td><td>{r.active?"Aktif":"Nonaktif"}</td><td><button className="text-blue-700 font-bold" onClick={()=>toggleActive(r)}>{r.active?"Nonaktifkan":"Aktifkan"}</button></td></>:<><td>{r.name}</td><td>{r.start_time?.slice(0,5)}</td><td>{r.end_time?.slice(0,5)}</td><td>{r.active?"Aktif":"Nonaktif"}</td><td><button className="text-blue-700 font-bold" onClick={()=>toggleActive(r)}>{r.active?"Nonaktifkan":"Aktifkan"}</button></td></>}</tr>)}
      {!rows.length&&<tr><td colSpan={8} className="text-center text-slate-500">Tidak ada data.</td></tr>}
      </tbody></table></div>
      {kind!=="checkins" && <p className="text-xs text-slate-500">Untuk menjaga riwayat manifest, master data dinonaktifkan alih-alih dihapus permanen. Edit nama/jam dapat ditambahkan sesuai aturan operasional.</p>}
    </section>
  </main>;
}
