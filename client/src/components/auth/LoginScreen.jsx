import React, { useState } from "react";
import { GoogleLogin } from "@react-oauth/google";
import { useAuth } from "../../context/AuthContext";
import {
  ShieldCheck,
  GraduationCap,
  Loader2,
  AlertCircle,
} from "lucide-react";

export const LoginScreen = ({ onNavigateStoreLogin }) => {
  const { loginWithGoogle } = useAuth();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleGoogleSuccess = async (credentialResponse) => {
    setError("");
    setLoading(true);
    try {
      await loginWithGoogle(credentialResponse.credential);
    } catch (err) {
      setError(err.message || "Sign-in failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleError = () => {
    setError("Google sign-in was cancelled or failed. Please try again.");
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-orange-50/30 to-slate-100 flex flex-col">
      <div className="fixed inset-0 overflow-hidden pointer-events-none -z-10">
        <div className="absolute -top-40 -right-40 w-96 h-96 rounded-full bg-[#FF8A2A]/8 blur-3xl" />
        <div className="absolute -bottom-40 -left-40 w-96 h-96 rounded-full bg-[#0F1E36]/6 blur-3xl" />
      </div>

      {/* Top Brand Header */}
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img
            src="/logo.png"
            alt="UNIMANDI Logo"
            className="w-10 h-10 object-contain rounded-xl shadow-sm bg-white p-0.5 border border-slate-200"
          />
          <div>
            <span className="font-display font-black text-xl text-[#0F1E36] tracking-tight">
              UNI<span className="text-[#FF8A2A]">MANDI</span>
            </span>
            <p className="text-[11px] text-slate-500 font-medium">
              Buy · Sell · Rent · Connect
            </p>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 bg-white/80 backdrop-blur px-3 py-1.5 rounded-full border border-slate-200/80 shadow-xs">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>Trusted Campus Marketplace</span>
        </div>
      </header>

      {/* Main Centered Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">
          <div className="bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden">
            <div className="p-8 sm:p-10">
              <div className="text-center">
                <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-[#FF8A2A] to-[#E57416] text-white flex items-center justify-center shadow-lg shadow-orange-500/20">
                  <GraduationCap className="w-7 h-7" />
                </div>
                <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#0F1E36] tracking-tight">
                  Welcome to UniMandi
                </h1>
                <p className="text-sm text-slate-500 mt-1.5">
                  Sign in with your college Google account to get started
                </p>
              </div>

              <div className="mt-6 space-y-2.5 text-left bg-slate-50 rounded-2xl p-4 border border-slate-100">
                {[
                  "Buy, sell & rent textbooks, calculators & gadgets",
                  "Real-time chat & price offers with verified peers",
                  "Pre-order SAC Store stationery with QR pickup pass",
                ].map((f) => (
                  <div key={f} className="flex items-center gap-2.5 text-sm text-slate-600">
                    <span className="w-5 h-5 rounded-full bg-[#FF8A2A]/10 text-[#FF8A2A] flex items-center justify-center text-xs font-bold shrink-0">
                      ✓
                    </span>
                    <span>{f}</span>
                  </div>
                ))}
              </div>

              {error && (
                <div className="mt-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="mt-6 flex flex-col items-center">
                {loading ? (
                  <div className="w-full py-3.5 rounded-xl bg-slate-100 flex items-center justify-center gap-2 text-sm font-semibold text-slate-600">
                    <Loader2 className="w-4 h-4 animate-spin text-[#FF8A2A]" />
                    <span>Signing you in...</span>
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
                      width="320"
                      logo_alignment="left"
                    />
                  </div>
                )}
              </div>

              <div className="mt-6 pt-5 border-t border-slate-100 text-center space-y-2">
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Verified campus-only access via Google OAuth 2.0.
                  <br />
                  By continuing, you agree to UniMandi&apos;s campus community guidelines.
                </p>
                {onNavigateStoreLogin && (
                  <button
                    type="button"
                    onClick={onNavigateStoreLogin}
                    className="text-xs font-semibold text-slate-500 hover:text-[#FF8A2A] transition-colors"
                  >
                    SAC Store Operator? Sign in here →
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="py-4 text-center text-xs text-slate-400">
        UniMandi Campus Marketplace · Safe, Verified, Peer-to-Peer
      </footer>
    </div>
  );
};
