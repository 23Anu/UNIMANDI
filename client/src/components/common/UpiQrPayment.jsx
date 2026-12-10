import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
    CheckCircle2,
    Copy,
    Check,
    Smartphone,
    Loader2,
    ShieldCheck,
} from "lucide-react";

const UPI_ID = import.meta.env.VITE_SAC_UPI_ID || "sacstore@campus.upi";
const UPI_NAME = import.meta.env.VITE_SAC_UPI_NAME || "UniMandi Campus";

/**
 * UPI QR Code Payment Component
 * Generates a scannable UPI deep-link QR code for PhonePe / GPay / Paytm.
 *
 * Props:
 *  - amount       (number)  — payment amount in ₹
 *  - description  (string)  — transaction note
 *  - onPaymentConfirmed  (fn) — called when user clicks "I've Paid"
 *  - onCancel     (fn)      — close / go back
 *  - accentColor  (string)  — theme color (default: #FF8A2A)
 */
export const UpiQrPayment = ({
    amount,
    description = "UniMandi Payment",
    onPaymentConfirmed,
    onCancel,
    accentColor = "#FF8A2A",
}) => {
    const [copied, setCopied] = useState(false);
    const [utrRef, setUtrRef] = useState("");
    const [utrError, setUtrError] = useState("");
    const [confirming, setConfirming] = useState(false);
    const [confirmed, setConfirmed] = useState(false);

    const txnRef = `UM${Date.now()}`;
    const upiDeepLink = `upi://pay?pa=${UPI_ID}&pn=${encodeURIComponent(UPI_NAME)}&am=${amount}&cu=INR&tn=${encodeURIComponent(description)}&tr=${txnRef}`;

    const handleCopyUpiId = () => {
        navigator.clipboard.writeText(UPI_ID);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
    };

    const handleConfirmPayment = () => {
        const cleaned = utrRef.trim().toUpperCase();
        if (!/^[A-Z0-9]{12,22}$/.test(cleaned)) {
            setUtrError("Enter your valid 12-22 character UPI UTR / Transaction Reference ID from your UPI app.");
            return;
        }
        setUtrError("");
        setConfirming(true);
        setTimeout(() => {
            setConfirming(false);
            setConfirmed(true);
            if (onPaymentConfirmed) {
                onPaymentConfirmed({ paymentId: cleaned, method: "UPI QR", upiId: UPI_ID });
            }
        }, 400);
    };

    if (confirmed) {
        return (
            <div className="flex flex-col items-center justify-center py-6 text-center animate-reveal-up">
                <div className="w-16 h-16 rounded-full bg-amber-100 flex items-center justify-center mb-4">
                    <CheckCircle2 className="w-8 h-8 text-amber-600" />
                </div>
                <h3 className="font-bold text-lg text-slate-800 mb-1">UTR Submitted for Verification</h3>
                <p className="text-[11px] text-slate-600 max-w-[240px]">
                    Reference <strong>{utrRef.trim().toUpperCase()}</strong> for ₹{amount.toLocaleString("en-IN")} was recorded. Payment is pending staff verification.
                </p>
            </div>
        );
    }

    return (
        <div className="flex flex-col items-center text-center space-y-4 py-2 animate-reveal-up">
            {/* Header */}
            <div>
                <h3 className="font-bold text-base text-slate-800 mb-0.5 flex items-center justify-center gap-1.5">
                    <Smartphone className="w-4 h-4" style={{ color: accentColor }} />
                    Scan & Pay via UPI
                </h3>
                <p className="text-[11px] text-slate-500 max-w-[260px]">
                    Open PhonePe, Google Pay, Paytm or any UPI app and scan this QR code
                </p>
            </div>

            {/* QR Code */}
            <div className="relative bg-white p-4 rounded-3xl border-2 border-slate-200 shadow-sm">
                <QRCodeSVG
                    value={upiDeepLink}
                    size={200}
                    level="H"
                    includeMargin={false}
                    bgColor="#FFFFFF"
                    fgColor="#1B2A47"
                />
                {/* Amount overlay badge */}
                <div
                    className="absolute -bottom-3 left-1/2 -translate-x-1/2 px-4 py-1 rounded-full text-white text-sm font-extrabold shadow-md"
                    style={{ backgroundColor: accentColor }}
                >
                    ₹{amount.toLocaleString("en-IN")}
                </div>
            </div>

            {/* UPI ID display */}
            <div className="flex items-center gap-2 mt-2">
                <div className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">UPI ID:</span>
                    <span className="text-xs font-bold text-slate-800 font-mono">{UPI_ID}</span>
                </div>
                <button
                    onClick={handleCopyUpiId}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 transition-all"
                    title="Copy UPI ID"
                >
                    {copied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                        <Copy className="w-3.5 h-3.5" />
                    )}
                </button>
            </div>

            {/* Trust badge */}
            <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                <ShieldCheck className="w-3 h-3 text-emerald-500" />
                <span>Secured UPI Payment · PhonePe Preferred</span>
            </div>

            {/* Transaction Note & UTR Verification */}
            <div className="w-full max-w-[280px] space-y-2 text-left">
                <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-800 font-medium">
                    After scanning &amp; paying ₹{amount.toLocaleString("en-IN")} in your UPI app, enter the 12-digit UTR / Reference ID below for counter verification.
                </div>
                <input
                    type="text"
                    value={utrRef}
                    onChange={(e) => setUtrRef(e.target.value)}
                    placeholder="Enter 12-digit UPI UTR / Ref ID"
                    maxLength={22}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono text-[#1B2A47]"
                />
                {utrError && <p className="text-[11px] font-semibold text-rose-600">{utrError}</p>}
            </div>

            {/* Action Buttons */}
            <div className="w-full max-w-[280px] space-y-2 pt-1">
                <button
                    type="button"
                    onClick={handleConfirmPayment}
                    disabled={confirming || utrRef.trim().length < 12}
                    className="w-full min-h-[44px] py-3 rounded-2xl text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all disabled:opacity-60 active:scale-95"
                    style={{ backgroundColor: confirming ? "#94a3b8" : accentColor }}
                >
                    {confirming ? (
                        <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Recording UTR...</span>
                        </>
                    ) : (
                        <>
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Submit UTR for ₹{amount.toLocaleString("en-IN")}</span>
                        </>
                    )}
                </button>

                {onCancel && (
                    <button
                        onClick={onCancel}
                        className="w-full py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold text-xs transition-all border border-slate-200"
                    >
                        Cancel / Go Back
                    </button>
                )}
            </div>
        </div>
    );
};
