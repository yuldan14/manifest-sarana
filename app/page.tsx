
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

export const instant = false;

export default async function Home() {
  const session = await getSession();

  // Jika belum login atau sesi tidak valid
  if (!session) {
    redirect("/login");
  }

  // Pengalihan berdasarkan role pengguna
  switch (session.role) {
    case "admin":
      redirect("/admin");

    case "karyawan":
    case "driver":
      redirect("/jadwal");

    default:
      redirect("/login");
  }
}
