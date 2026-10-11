"use client";

import { useCallback, useEffect, useState } from "react";

type VersionInfo = {
  latestVersion: string;
  downloadUrl: string;
  forceUpdate: boolean;
  message: string;
};

const VERSION_URL = "https://manifest-sarana.vercel.app/app-version.json";

/**
 * Membandingkan dua versi (contoh: "1.0.2" vs "1.0.10").
 * Return:
 *  -1 jika a < b
 *   0 jika a == b
 *   1 jika a > b
 */
function compareVersions(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, "") // dukung format "v1.0.2"
      .split("-")[0] // abaikan suffix seperti "-beta"
      .split(".")
      .map((part) => {
        const n = parseInt(part, 10);
        return Number.isNaN(n) ? 0 : n;
      });

  const partsA = parse(a);
  const partsB = parse(b);
  const length = Math.max(partsA.length, partsB.length);

  for (let i = 0; i < length; i++) {
    const numA = partsA[i] ?? 0;
    const numB = partsB[i] ?? 0;

    if (numA < numB) return -1;
    if (numA > numB) return 1;
  }

  return 0;
}

export default function CheckVersion() {
  const [currentVersion, setCurrentVersion] = useState<string | null>(null);
  const [versionReady, setVersionReady] = useState(false);
  const [versionInfo, setVersionInfo] = useState<VersionInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);

  // Baca versi aplikasi dari metadata APK.
  useEffect(() => {
    try {
      const getAppVersion = window.WebToApk?.getAppVersion;

      if (typeof getAppVersion === "function") {
        const version = getAppVersion.call(window.WebToApk);

        if (typeof version === "string" && version.trim() !== "") {
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setCurrentVersion(version.trim());
        } else {
          setCurrentVersion(null);
        }
      } else {
        // Dibuka melalui browser biasa, bukan APK FreeWebToAPK.
        setCurrentVersion(null);
      }
    } catch (error) {
      console.error("Gagal membaca versi APK:", error);
      setCurrentVersion(null);
    } finally {
      setVersionReady(true);
    }
  }, []);

  // Periksa versi terbaru dari server.
  const checkVersion = useCallback(async () => {
    if (!versionReady || !currentVersion) return;

    setChecking(true);
    setCheckFailed(false);

    try {
      const response = await fetch(`${VERSION_URL}?t=${Date.now()}`, {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`Gagal mengambil informasi versi (${response.status})`);
      }

      const data: VersionInfo = await response.json();

      if (
        typeof data.latestVersion !== "string" ||
        typeof data.downloadUrl !== "string" ||
        typeof data.forceUpdate !== "boolean"
      ) {
        throw new Error("Format app-version.json tidak valid");
      }

      setVersionInfo(data);
    } catch (error) {
      console.error("Gagal memeriksa versi aplikasi:", error);
      setCheckFailed(true);
    } finally {
      setChecking(false);
    }
  }, [currentVersion, versionReady]);

  useEffect(() => {
    if (versionReady && currentVersion) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void checkVersion();
    }
  }, [versionReady, currentVersion, checkVersion]);

  // Periksa ulang saat pengguna kembali membuka aplikasi.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checkVersion();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [checkVersion]);

  // Jangan memblokir website yang dibuka melalui browser biasa.
  if (!versionReady || !currentVersion) {
    return null;
  }

  if (checking && !versionInfo) {
    return null;
  }

  // Jika pemeriksaan gagal, aplikasi tetap dapat digunakan.
  if (checkFailed || !versionInfo) {
    return null;
  }

  // Update tersedia HANYA jika versi terpasang < versi terbaru.
  const updateAvailable =
    compareVersions(currentVersion, versionInfo.latestVersion) < 0;

  // Tidak ada update, atau update tidak bersifat wajib.
  if (!updateAvailable || !versionInfo.forceUpdate) {
    return null;
  }

  const handleUpdate = () => {
    window.location.href = versionInfo.downloadUrl;
  };

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/80 p-4">
      <div
        className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="update-title"
        aria-describedby="update-description"
      >
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-blue-100">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="34"
            height="34"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-blue-600"
            aria-hidden="true"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <path d="m7 10 5-5 5 5" />
            <path d="M12 5v12" />
          </svg>
        </div>

        <h2 id="update-title" className="mb-2 text-xl font-bold text-gray-900">
          Update Aplikasi Diperlukan
        </h2>

        <p
          id="update-description"
          className="mb-5 text-sm leading-relaxed text-gray-600"
        >
          {versionInfo.message ||
            "Versi terbaru LV Pit Monitoring tersedia. Silakan update aplikasi untuk melanjutkan."}
        </p>

        <div className="mb-5 rounded-xl bg-gray-100 p-4 text-left text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-gray-500">Versi terpasang</span>
            <span className="font-semibold text-gray-900">{currentVersion}</span>
          </div>

          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-gray-500">Versi terbaru</span>
            <span className="font-semibold text-blue-600">
              {versionInfo.latestVersion}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleUpdate}
          className="w-full rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white transition hover:bg-blue-700 active:scale-[0.98]"
        >
          Download Update
        </button>

        <p className="mt-3 text-xs text-gray-500">
          Silakan instal APK versi terbaru untuk melanjutkan penggunaan aplikasi.
        </p>
      </div>
    </div>
  );
}