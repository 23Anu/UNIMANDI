import React, { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

const DISMISS_KEY = "unimandi_pwa_install_dismissed";

export const PwaInstallPrompt = () => {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const handleInstalled = () => {
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  if (!deferredPrompt || dismissed) return null;

  const handleInstall = async () => {
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setDeferredPrompt(null);
      }
    } catch {
      /* ignore browser prompt errors */
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "true");
    } catch {
      /* ignore */
    }
  };

  return (
    <div
      role="region"
      aria-label="Install UniMandi app"
      className="fixed bottom-20 md:bottom-5 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-sm z-40 rounded-2xl bg-[#1B2A47] text-white p-3.5 shadow-xl border border-[#31476E] flex items-center justify-between gap-3 animate-reveal-up"
    >
      <div className="flex items-center gap-3 min-w-0">
        <img
          src="/logo-96.webp"
          alt="UniMandi icon"
          width="40"
          height="40"
          decoding="async"
          className="w-10 h-10 rounded-xl bg-white p-0.5 shrink-0 object-contain"
        />
        <div className="min-w-0 text-left">
          <p className="font-heading font-bold text-xs text-white truncate">
            Install UniMandi App
          </p>
          <p className="text-[11px] text-slate-300 truncate">
            Fast campus access &amp; instant chat alerts
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={handleInstall}
          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FF8A2A] hover:bg-[#E57416] text-white text-xs font-bold inline-flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install prompt"
          className="min-w-[44px] min-h-[44px] rounded-xl text-slate-300 hover:text-white hover:bg-white/10 inline-flex items-center justify-center"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
