import React, { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { authApi } from "../../services/api";
import {
  ShieldCheck,
  Store,
  Lock,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  HelpCircle,
} from "lucide-react";

export const StoreLoginScreen = ({ onBackToStudentLogin }) => {
  const { loginAsStoreOperator } = useAuth();

  const [passcode, setPasscode] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [storeLoading, setStoreLoading] = useState(false);
  const [storeError, setStoreError] = useState("");

  const [showForgotPanel, setShowForgotPanel] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotNote, setForgotNote] = useState("");
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotSuccess, setForgotSuccess] = useState("");
  const [forgotError, setForgotError] = useState("");

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setForgotError("");
    setForgotSuccess("");
    setForgotSending(true);
    try {
      const res = await authApi.storeForgotPasscode({
        contactEmail: forgotEmail.trim() || undefined,
        note: forgotNote.trim() || undefined,
      });
      setForgotSuccess(
        res?.message ||
          "Reset request logged for Campus Admins. Ask an Admin to set a new passcode in /admin."
      );
      setForgotEmail("");
      setForgotNote("");
    } catch (err) {
      setForgotError(err.message || "Could not send reset notification.");
    } finally {
      setForgotSending(false);
    }
  };

  const handleStoreLogin = async (e) => {
    e.preventDefault();
    setStoreError("");
    if (!passcode.trim()) return;
    setStoreLoading(true);
    try {
      await loginAsStoreOperator(passcode.trim());
    } catch (err) {
      setStoreError(err.message || "Incorrect passcode. Please try again.");
    } finally {
      setStoreLoading(false);
    }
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
            src="/logo-96.webp"
            alt="UNIMANDI Logo"
            width="40"
            height="40"
            decoding="async"
            className="w-10 h-10 object-contain rounded-xl shadow-sm bg-white p-0.5 border border-slate-200"
          />
          <div>
            <span className="font-display font-black text-xl text-[#0F1E36] tracking-tight">
              UNI<span className="text-[#FF8A2A]">MANDI</span>
            </span>
            <p className="text-[11px] text-slate-500 font-medium">
              SAC Store Operator Portal
            </p>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 bg-white/80 backdrop-blur px-3 py-1.5 rounded-full border border-slate-200/80 shadow-xs">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>Staff Only</span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">
          <div className="bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden p-8 sm:p-10">
            <div className="text-center">
              <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-[#0F1E36] to-[#1E3356] text-white flex items-center justify-center shadow-lg">
                <Store className="w-7 h-7" />
              </div>
              <h1 className="font-display font-extrabold text-2xl text-[#0F1E36] tracking-tight">
                SAC Store Counter Login
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                Enter your store operator passcode to manage inventory, verify student QR passes, and view orders.
              </p>
            </div>

            {storeError && (
              <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{storeError}</span>
              </div>
            )}

            <form onSubmit={handleStoreLogin} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="store-operator-passcode"
                  className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                >
                  Store Operator Passcode
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    id="store-operator-passcode"
                    type={showPass ? "text" : "password"}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter access passcode"
                    required
                    className="w-full pl-10 pr-10 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0F1E36] focus:ring-2 focus:ring-[#0F1E36]/10 outline-none text-sm font-mono tracking-wider transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showPass ? "Hide passcode" : "Show passcode"}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={storeLoading || !passcode.trim()}
                className="w-full min-h-[44px] py-3.5 rounded-xl bg-[#0F1E36] hover:bg-[#1a2f52] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
              >
                {storeLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Access Store Dashboard</span>
                  </>
                )}
              </button>

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotPanel((v) => !v);
                    setForgotError("");
                    setForgotSuccess("");
                  }}
                  className="min-h-[44px] px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B2A47] hover:text-[#FF8A2A] transition-colors"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>Forgot Passcode? Request Admin Reset</span>
                </button>
              </div>
            </form>

            {showForgotPanel && (
              <div className="mt-4 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-left space-y-3 animate-reveal-up">
                <div>
                  <h2 className="font-heading font-bold text-sm text-[#1B2A47]">
                    Reset SAC Store Operator Passcode
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    For counter security, only an authenticated Campus Admin can set a new Store Operator passcode inside <strong>/admin</strong>. Notify an Admin below:
                  </p>
                </div>

                {forgotSuccess && (
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    <span>{forgotSuccess}</span>
                  </div>
                )}
                {forgotError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{forgotError}</span>
                  </div>
                )}

                <form onSubmit={handleForgotSubmit} className="space-y-2.5">
                  <input
                    type="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="Your staff email (optional)"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs text-[#1B2A47]"
                  />
                  <input
                    type="text"
                    value={forgotNote}
                    onChange={(e) => setForgotNote(e.target.value)}
                    placeholder="Counter / shift details (optional)"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs text-[#1B2A47]"
                  />
                  <button
                    type="submit"
                    disabled={forgotSending}
                    className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#FF8A2A] hover:bg-[#E57416] text-white font-bold text-xs transition-colors disabled:opacity-50"
                  >
                    {forgotSending ? "Notifying Admin..." : "Send Reset Request to Admin"}
                  </button>
                </form>
              </div>
            )}

            <div className="mt-6 pt-5 border-t border-slate-100 text-center space-y-2">
              <p className="text-[11px] text-slate-400">
                🔒 Passcode access is restricted to authorized SAC store staff only.
              </p>
              {onBackToStudentLogin && (
                <button
                  type="button"
                  onClick={onBackToStudentLogin}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#FF8A2A] transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Student Google Sign-In</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
