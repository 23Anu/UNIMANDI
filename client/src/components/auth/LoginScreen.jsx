import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { GoogleLogin } from "@react-oauth/google";
import { useQuery } from "@tanstack/react-query";
import {
  ShieldCheck,
  GraduationCap,
  Loader2,
  AlertCircle,
  MessageSquare,
  Handshake,
  QrCode,
  Sparkles,
  CheckCircle2,
  MapPin,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { listingsApi } from "../../services/api";
import { getOptimizedImageUrl } from "../../utils/imageUrl";
import { Badge, Button, Card } from "../ui";

const HOW_IT_WORKS = [
  {
    step: "1",
    title: "Verify College Email",
    desc: "Sign in once with your campus Google account — zero fake outsiders.",
    icon: ShieldCheck,
  },
  {
    step: "2",
    title: "Chat & Make Offer",
    desc: "Negotiate fair prices live and agree on a public campus meetup spot.",
    icon: MessageSquare,
  },
  {
    step: "3",
    title: "Inspect & Seal Deal",
    desc: "Confirm the handover together or grab SAC Store items via QR pass.",
    icon: Handshake,
  },
];

const TRUST_POINTS = [
  "Campus email verification",
  "Two-sided deal confirmation",
  "Public campus meetup spots",
  "5-star student trust ratings",
];

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || "";

export const LoginScreen = ({ onNavigateStoreLogin }) => {
  const { loginWithGoogle } = useAuth();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const turnstileRef = useRef(null);
  const widgetIdRef = useRef(null);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !turnstileRef.current) return undefined;

    const renderWidget = () => {
      if (!window.turnstile || !turnstileRef.current || widgetIdRef.current !== null) return;
      widgetIdRef.current = window.turnstile.render(turnstileRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: "light",
        callback: (token) => setCaptchaToken(token),
        "expired-callback": () => setCaptchaToken(""),
        "error-callback": () => setCaptchaToken(""),
      });
    };

    if (window.turnstile) {
      renderWidget();
      return undefined;
    }

    const existing = document.querySelector('script[data-turnstile="true"]');
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.dataset.turnstile = "true";
      script.onload = renderWidget;
      document.head.appendChild(script);
    } else {
      existing.addEventListener("load", renderWidget);
    }

    return () => {
      if (window.turnstile && widgetIdRef.current !== null) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          /* ignore */
        }
        widgetIdRef.current = null;
      }
    };
  }, []);

  const previewQuery = useQuery({
    queryKey: ["landing", "preview"],
    queryFn: () => listingsApi.getListings({ limit: 4 }),
    staleTime: 60_000,
    retry: 1,
  });

  const previewListings = (previewQuery.data?.listings || []).slice(0, 4);

  const handleGoogleSuccess = async (credentialResponse) => {
    setError("");
    setLoading(true);
    try {
      await loginWithGoogle(credentialResponse.credential, captchaToken || undefined);
    } catch (err) {
      setError(
        err.message || "Sign-in failed. Please use your approved college Google account."
      );
      if (window.turnstile && widgetIdRef.current !== null) {
        try {
          window.turnstile.reset(widgetIdRef.current);
          setCaptchaToken("");
        } catch {
          /* ignore */
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleError = () => {
    setError("Google sign-in was cancelled or failed. Please try again.");
  };

  const isDomainRejection =
    error.toLowerCase().includes("domain") ||
    error.toLowerCase().includes("college") ||
    error.toLowerCase().includes("allowed");

  return (
    <div className="min-h-screen bg-brand-canvas text-brand-navy flex flex-col">
      {/* Top Brand Header */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3 border-b border-slate-200/70">
        <div className="flex items-center gap-2.5">
          <img
            src="/logo-96.webp"
            alt="UNIMANDI Logo"
            width="40"
            height="40"
            decoding="async"
            className="w-10 h-10 object-contain rounded-xl shadow-sm bg-white p-0.5 border border-slate-200"
          />
          <div>
            <span className="font-heading font-extrabold text-xl text-brand-navy tracking-tight">
              UNI<span className="text-brand-orange">MANDI</span>
            </span>
            <p className="text-xs text-slate-600 font-medium">
              Buy · Sell · Rent · Connect
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-brand-navy bg-white px-3 py-1.5 rounded-full border border-slate-200 shadow-sm">
            <ShieldCheck className="w-3.5 h-3.5 text-success" aria-hidden="true" />
            Campus Verified
          </span>
          {onNavigateStoreLogin && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onNavigateStoreLogin}
            >
              SAC Store Staff
            </Button>
          )}
        </div>
      </header>

      {/* Main Landing + Login Hero */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-10">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
          {/* Left Hero Promise & Trust Points */}
          <div className="lg:col-span-7 space-y-5 text-left">
            <Badge variant="neutral" className="gap-1.5 py-1 px-3 bg-white">
              <Sparkles className="w-3.5 h-3.5 text-brand-orange" aria-hidden="true" />
              <span>Built exclusively for verified college students</span>
            </Badge>

            <h1 className="font-heading font-extrabold text-3xl sm:text-4xl lg:text-5xl text-brand-navy leading-[1.12] tracking-tight">
              Buy, sell and rent with students you can{" "}
              <span className="text-brand-orange">trust</span>.
            </h1>

            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
              Pass down textbooks, calculators, cycles, and lab gear inside your own campus
              network — or pre-order SAC Store essentials with instant QR pickup passes.
            </p>

            {/* Trust Points Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {TRUST_POINTS.map((point) => (
                <div
                  key={point}
                  className="flex items-center gap-2 text-xs sm:text-sm font-medium text-brand-navy bg-white px-3.5 py-2.5 rounded-control border border-slate-200 shadow-sm"
                >
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
                  <span>{point}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Right Google Sign-In Card */}
          <div className="lg:col-span-5">
            <Card padding="lg" className="border-slate-200 shadow-card-hover">
              <div className="text-center space-y-2">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-brand-navy text-brand-orange flex items-center justify-center shadow-sm">
                  <GraduationCap className="w-6 h-6" />
                </div>
                <h2 className="font-heading font-extrabold text-xl text-brand-navy">
                  Sign in with Google
                </h2>
                <p className="text-xs sm:text-sm text-slate-600">
                  Use your Google account to browse full listings, chat, and buy on UniMandi.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mt-4 p-3.5 rounded-control bg-danger-light border border-danger-border text-danger-dark text-xs space-y-1 text-left"
                >
                  <div className="flex items-start gap-2 font-bold">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-danger" aria-hidden="true" />
                    <span>
                      {isDomainRejection
                        ? "College Email Required"
                        : "Sign-in could not be completed"}
                    </span>
                  </div>
                  <p className="pl-6 text-danger-dark leading-relaxed">{error}</p>
                </div>
              )}

              <div className="mt-5 flex flex-col items-center gap-3">
                {TURNSTILE_SITE_KEY && (
                  <div className="flex flex-col items-center gap-1">
                    <div ref={turnstileRef} />
                    <span className="text-xs text-slate-500">
                      Human check for first-time campus sign-ups
                    </span>
                  </div>
                )}
                {loading ? (
                  <div className="w-full min-h-[44px] py-3 rounded-control bg-slate-100 flex items-center justify-center gap-2 text-sm font-semibold text-brand-navy">
                    <Loader2 className="w-4 h-4 animate-spin text-brand-orange" aria-hidden="true" />
                    <span>Verifying campus account...</span>
                  </div>
                ) : (
                  <div className="w-full flex justify-center">
                    <GoogleLogin
                      onSuccess={handleGoogleSuccess}
                      onError={handleGoogleError}
                      theme="outline"
                      size="large"
                      text="continue_with"
                      shape="pill"
                      width="280"
                      logo_alignment="left"
                    />
                  </div>
                )}
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 text-center space-y-2">
                <p className="text-xs text-slate-500 leading-relaxed">
                  Verified Google accounts can sign in without domain restrictions. By signing in, you agree to our{" "}
                  <Link to="/terms" className="underline text-brand-navy font-medium">
                    Terms
                  </Link>{" "}
                  and{" "}
                  <Link to="/privacy" className="underline text-brand-navy font-medium">
                    Privacy Policy
                  </Link>
                  .
                </p>
                {onNavigateStoreLogin && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onNavigateStoreLogin}
                    className="hover:text-brand-orange"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>SAC Store Operator? Sign in here &rarr;</span>
                  </Button>
                )}
              </div>
            </Card>
          </div>
        </section>

        {/* 3-Step Explainer */}
        <section
          className="space-y-4 text-left"
          style={{ contentVisibility: "auto", containIntrinsicSize: "1px 180px" }}
        >
          <h2 className="font-heading font-bold text-lg sm:text-xl text-brand-navy">
            How UniMandi Works in 3 Simple Steps
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {HOW_IT_WORKS.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.step} padding="md" className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-control bg-slate-100 text-brand-navy border border-slate-200 flex items-center justify-center shrink-0 font-heading font-bold">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Step {item.step}
                    </span>
                    <h3 className="font-heading font-bold text-sm text-brand-navy">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{item.desc}</p>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>

        {/* Recent Campus Listings Preview */}
        <section
          className="space-y-4 text-left min-h-[300px]"
          style={{ contentVisibility: "auto", containIntrinsicSize: "1px 320px" }}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-heading font-bold text-lg sm:text-xl text-brand-navy">
                Fresh on Campus Right Now
              </h2>
              <p className="text-xs text-slate-600">
                Sign in with your college email to inspect photos, message sellers, or make offers.
              </p>
            </div>
            <Badge variant="orange">Live Campus Preview</Badge>
          </div>

          {previewQuery.isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Card key={i} padding="none" className="overflow-hidden flex flex-col">
                  <div className="aspect-[4/3] bg-slate-200/70" />
                  <div className="p-3.5 space-y-2">
                    <div className="h-4 w-3/4 rounded bg-slate-200/70" />
                    <div className="h-4 w-1/3 rounded bg-slate-200/70" />
                  </div>
                </Card>
              ))}
            </div>
          ) : previewListings.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {previewListings.map((item, idx) => (
                <Card key={item.id} padding="none" className="overflow-hidden flex flex-col">
                  <div className="relative aspect-[4/3] bg-slate-100">
                    <img
                      src={getOptimizedImageUrl(
                        item.images?.[0] ||
                          "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=480&auto=format&fit=crop&q=75",
                        { width: 480, quality: 75 }
                      )}
                      alt={item.title}
                      width="480"
                      height="360"
                      loading={idx === 0 ? "eager" : "lazy"}
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-2 left-2">
                      <Badge variant={item.type === "Rent" ? "orange" : "navy"}>
                        {item.type}
                      </Badge>
                    </div>
                  </div>
                  <div className="p-3.5 space-y-1.5 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="font-heading font-bold text-sm text-brand-navy line-clamp-1">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span>{item.location || "Campus Hub"}</span>
                      </p>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="font-heading font-extrabold text-base text-brand-navy">
                        ₹{Number(item.price || 0).toLocaleString("en-IN")}
                      </span>
                      <span className="text-xs font-medium text-slate-500">
                        {item.condition}
                      </span>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          ) : null}
        </section>
      </main>

      <footer className="py-5 px-4 border-t border-slate-200/80 text-center text-xs text-slate-500 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
        <span>© 2026 UniMandi Campus Marketplace</span>
        <Link to="/about" className="hover:text-brand-navy underline">
          About
        </Link>
        <Link to="/faq" className="hover:text-brand-navy underline">
          FAQ
        </Link>
        <Link to="/privacy" className="hover:text-brand-navy underline">
          Privacy
        </Link>
        <Link to="/terms" className="hover:text-brand-navy underline">
          Terms
        </Link>
      </footer>
    </div>
  );
};
