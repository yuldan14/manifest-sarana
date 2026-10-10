type FooterProps = {
  developer?: string;
  appName?: string;
  version?: string;
};

export default function Footer({
  developer = "Yuldan Nur Addinsyah",
  appName = "Sarana Go",
  version = "v1.0.0",
}: FooterProps) {
  const year = new Date().getFullYear();

  return (
    // pb-28 memberi ruang agar tidak tertutup navigasi bawah yang fixed
    <footer className="w-full border-t border-slate-800 bg-black px-4 pb-28 pt-6 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 text-center text-xs text-slate-500 sm:flex-row sm:text-left">
        <p>
          © {year} {appName}. Hak cipta dilindungi.
        </p>

        <p>
          Dikembangkan oleh{" "}
          <span className="font-medium text-slate-300">{developer}</span>
        </p>
      </div>
    </footer>
  );
}