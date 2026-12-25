import { useEffect, useState } from "react";

/**
 * Default fallback switch if runtime config cannot be fetched in production.
 * Flip PRE_LAUNCH_MODE in /public/launch-config.json or Railway PRE_LAUNCH_MODE=false
 * to restore the full UniMandi experience without rebuilding.
 */
export const DEFAULT_PRE_LAUNCH_MODE = true;

const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";

export const isLocalDevHost = () => {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1";
};

const hasLocalPreviewQuery = () => {
  if (!isLocalDevHost() || typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).get("coming-soon") === "1";
  } catch {
    return false;
  }
};

const fetchJsonNoStore = async (url, options = {}) => {
  const res = await fetch(url, { cache: "no-store", ...options });
  if (!res.ok) return null;
  return res.json();
};

/**
 * Resolves whether Pre-Launch Mode is active from backend site-config and
 * static /launch-config.json without requiring a frontend rebuild.
 */
export const resolvePreLaunchMode = async () => {
  const localDev = isLocalDevHost();
  if (hasLocalPreviewQuery()) return true;

  const [siteConfig, staticConfig] = await Promise.all([
    fetchJsonNoStore(`${API_BASE}/site-config`, { credentials: "include" }).catch(() => null),
    fetchJsonNoStore("/launch-config.json").catch(() => null),
  ]);

  if (siteConfig?.canBypass === true) {
    return false;
  }

  if (typeof siteConfig?.preLaunchMode === "boolean") {
    return siteConfig.preLaunchMode;
  }

  if (localDev) {
    if (import.meta.env.VITE_PRE_LAUNCH_MODE === "true") return true;
    return false;
  }

  if (typeof staticConfig?.PRE_LAUNCH_MODE === "boolean") {
    return staticConfig.PRE_LAUNCH_MODE;
  }

  if (import.meta.env.VITE_PRE_LAUNCH_MODE === "false") {
    return false;
  }

  return DEFAULT_PRE_LAUNCH_MODE;
};

/**
 * React hook returning:
 * - "checking" while verifying runtime config on public hosts (prevents app flash)
 * - true when Coming Soon landing page must lock all public routes
 * - false when normal UniMandi application should render
 */
export const usePreLaunchMode = () => {
  const [status, setStatus] = useState(() => {
    if (hasLocalPreviewQuery()) return true;
    if (isLocalDevHost() && import.meta.env.VITE_PRE_LAUNCH_MODE !== "true") {
      return false;
    }
    return "checking";
  });

  useEffect(() => {
    let active = true;
    resolvePreLaunchMode()
      .then((enabled) => {
        if (active) setStatus(Boolean(enabled));
      })
      .catch(() => {
        if (active) setStatus(!isLocalDevHost());
      });
    return () => {
      active = false;
    };
  }, []);

  return status;
};
