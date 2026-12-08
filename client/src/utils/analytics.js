const GA_ID = import.meta.env.VITE_GA_MEASUREMENT_ID || "";
const POSTHOG_KEY = import.meta.env.VITE_POSTHOG_KEY || "";

let gaInitialized = false;

export const initAnalytics = () => {
  if (typeof window === "undefined") return;
  if (GA_ID && !gaInitialized) {
    gaInitialized = true;
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
    document.head.appendChild(script);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
    window.gtag("js", new Date());
    window.gtag("config", GA_ID, { anonymize_ip: true });
  }
};

export const trackEvent = (eventName, properties = {}) => {
  if (typeof window === "undefined" || !eventName) return;

  try {
    if (typeof window.gtag === "function" && GA_ID) {
      window.gtag("event", eventName, properties);
    }
    if (window.posthog && typeof window.posthog.capture === "function" && POSTHOG_KEY) {
      window.posthog.capture(eventName, properties);
    }
  } catch {
    /* ignore analytics transport errors */
  }
};

export const trackOncePerUser = (userId, eventName, properties = {}) => {
  if (!userId || typeof window === "undefined") {
    trackEvent(eventName, properties);
    return;
  }
  const key = `unimandi_evt_${userId}_${eventName}`;
  try {
    if (localStorage.getItem(key) === "1") return;
    localStorage.setItem(key, "1");
  } catch {
    /* ignore storage errors */
  }
  trackEvent(eventName, properties);
};
