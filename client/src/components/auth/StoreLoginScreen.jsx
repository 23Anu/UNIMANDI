import React, { useState } from "react";
import { useAuth } from "../../context/AuthContext";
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
} from "lucide-react";

export const StoreLoginScreen = ({ onBackToStudentLogin }) => {
  const { loginAsStoreOperator } = useAuth();

  const [passcode, setPasscode] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [storeLoading, setStoreLoading] = useState(false);
  const [storeError, setStoreError] = useState("");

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
            src="/logo.png"
            alt="UNIMANDI Logo"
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
                className="w-full py-3.5 rounded-xl bg-[#0F1E36] hover:bg-[#1a2f52] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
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
            </form>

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
