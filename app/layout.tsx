import type { Metadata } from "next";
import Script from "next/script";
import ThemeToggle from "@/components/ThemeToggle";
import "./globals.css";
import CheckVersion from "@/components/CheckVersion";

export const metadata: Metadata = {
  title: "Manifest Sarana",
  description: "Sistem check-in dan manifest penumpang bus",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" data-theme="dark" suppressHydrationWarning>
      <body>
        <CheckVersion/>
        <ThemeToggle />
        {children}
        <Script id="theme-preference" strategy="beforeInteractive">
          {`try {
            var theme = localStorage.getItem("manifest-sarana-theme");
            if (theme === "light" || theme === "dark") {
              document.documentElement.dataset.theme = theme;
            }
            document.documentElement.classList.add("theme-ready");
          } catch (error) {
            console.error("Gagal membaca preferensi tema.", error);
          }`}
        </Script>
      </body>
    </html>
  );
}
