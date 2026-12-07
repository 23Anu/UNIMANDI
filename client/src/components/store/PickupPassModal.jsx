import React, { useState, useEffect } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  X,
  QrCode,
  CheckCircle2,
  MapPin,
  Clock,
  Printer,
  Sparkles,
  FileText,
  Copy,
  Check,
  Sun,
  WifiOff,
} from "lucide-react";

export const PickupPassModal = ({ isOpen, onClose, order }) => {
  const [viewMode, setViewMode] = useState("pass"); // "pass" | "receipt"
  const [copied, setCopied] = useState(false);

  // Persist last opened pass locally so students can reopen offline at the SAC counter
  useEffect(() => {
    if (!isOpen || !order?.id) return;
    try {
      localStorage.setItem("unimandi_offline_latest_pass", JSON.stringify(order));
    } catch {
      /* ignore quota errors */
    }
  }, [isOpen, order]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleEsc = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen || !order) return null;

  const isPickedUp =
    order.status === "picked_up" ||
    order.status === "Picked Up / Completed" ||
    order.status === "Picked Up";
  const isPendingPayment = order.status === "pending_payment" || !order.pickupCode;
  const isCancelledOrRefunded = order.status === "cancelled" || order.status === "refunded";
  const qrValue = order.qrDataPayload || order.pickupCode || order.id;

  const handleCopyCode = () => {
    if (!order.pickupCode) return;
    navigator.clipboard.writeText(order.pickupCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="SAC Store Pickup Pass"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto bg-[#1B2A47]/75 backdrop-blur-sm animate-reveal-up"
    >
      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-modal border border-slate-200 overflow-hidden text-left my-6 flex flex-col">
        {/* Pass Top Banner */}
        <div className="bg-[#1B2A47] text-white p-5 text-center relative overflow-hidden">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pickup pass"
            className="absolute top-3 right-3 min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#FF8A2A]/20 text-[#FFA152] text-[10px] font-bold uppercase tracking-wider mb-2 border border-[#FF8A2A]/30">
            <Sparkles className="w-3 h-3 text-[#FF8A2A]" />
            <span>Official SAC Store Pass</span>
          </div>

          <h2 className="font-heading font-extrabold text-xl text-white tracking-tight">
            UniMandi SAC Store
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            {order.pickupSlot || "Student Activity Center (SAC) Counter #2"}
          </p>

          {/* Mode Switcher */}
          <div className="flex items-center justify-center gap-2 mt-3">
            <button
              type="button"
              onClick={() => setViewMode("pass")}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
                viewMode === "pass"
                  ? "bg-[#FF8A2A] text-white shadow-xs"
                  : "bg-white/10 text-slate-200 hover:bg-white/20"
              }`}
            >
              <span className="flex items-center gap-1.5">
                <QrCode className="w-3.5 h-3.5" />
                <span>Digital QR Pass</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("receipt")}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
                viewMode === "receipt"
                  ? "bg-[#FF8A2A] text-white shadow-xs"
                  : "bg-white/10 text-slate-200 hover:bg-white/20"
              }`}
            >
              <span className="flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                <span>Official Receipt</span>
              </span>
            </button>
          </div>
        </div>

        {viewMode === "pass" ? (
          <div className="p-5 sm:p-6 text-center space-y-4">
            {isPendingPayment ? (
              <div className="p-6 bg-amber-50 border-2 border-dashed border-amber-300 rounded-2xl space-y-2 text-center">
                <Clock className="w-10 h-10 text-amber-600 mx-auto" />
                <h3 className="font-heading font-bold text-base text-[#1B2A47]">
                  Awaiting Counter UPI Payment
                </h3>
                <p className="text-xs text-amber-800">
                  Order Ref: <strong className="font-mono">{order.id}</strong>
                </p>
                <p className="text-xs text-amber-700 leading-relaxed">
                  Pay ₹{order.totalAmount} at SAC Counter #2. Your verified QR pickup pass will unlock once the operator confirms payment.
                </p>
              </div>
            ) : isCancelledOrRefunded ? (
              <div className="p-6 bg-rose-50 border-2 border-dashed border-rose-300 rounded-2xl space-y-2 text-center">
                <h3 className="font-heading font-bold text-base text-rose-800 uppercase">
                  Order {order.status}
                </h3>
                <p className="text-xs text-rose-700">
                  {order.cancelReason || "This order is no longer active."}
                </p>
              </div>
            ) : (
              <>
                {/* Auto-brightness & Offline hint */}
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-900">
                  <span className="flex items-center gap-1.5 text-left">
                    <Sun className="w-4 h-4 text-[#FF8A2A] shrink-0" />
                    <span>Tip: Set brightness to 100% for fast counter scan</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white text-[#1B2A47] font-bold text-[10px] border border-amber-200 shrink-0">
                    <WifiOff className="w-3 h-3 text-emerald-600" />
                    Offline Ready
                  </span>
                </div>

                {/* High-contrast Scannable QR Code */}
                <div className="inline-block p-4 bg-white border-2 border-[#1B2A47] rounded-2xl shadow-card">
                  <QRCodeSVG
                    value={qrValue}
                    size={184}
                    level="M"
                    includeMargin={true}
                    bgColor="#FFFFFF"
                    fgColor="#1B2A47"
                  />

                  <div className="mt-3 pt-3 border-t border-slate-200 flex items-center justify-center gap-2">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                        Pickup Code
                      </span>
                      <p className="font-mono font-black text-2xl text-[#1B2A47] tracking-widest">
                        {order.pickupCode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      aria-label="Copy pickup token"
                      className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-[#1B2A47] flex items-center justify-center transition-colors"
                    >
                      {copied ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* Status Badge */}
            <div>
              {isPickedUp ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-500/30">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Verified &amp; Dispensed at Counter</span>
                </span>
              ) : isPendingPayment ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-orange-50 text-[#C25A0A] border border-[#FF8A2A]/30">
                  <Clock className="w-4 h-4" />
                  <span>Pending Counter UPI Payment</span>
                </span>
              ) : isCancelledOrRefunded ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-500/30">
                  <span>{order.status}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-500/30">
                  <Clock className="w-4 h-4 text-amber-600" />
                  <span>
                    {order.status === "ready"
                      ? "Packed & Ready for Pickup"
                      : "Paid — Ready for Counter Scan"}
                  </span>
                </span>
              )}
            </div>

            {/* Order Summary */}
            <div className="p-4 rounded-2xl bg-[#FDFDFB] border border-slate-200 text-left text-xs space-y-2">
              <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                <span className="text-slate-500 font-medium">Student:</span>
                <strong className="text-[#1B2A47]">
                  {order.studentName} {order.studentRoll ? `(${order.studentRoll})` : ""}
                </strong>
              </div>

              <div className="space-y-1">
                <span className="text-slate-400 text-[10px] uppercase font-bold">Items:</span>
                {(order.items || []).map((item, i) => (
                  <div key={i} className="flex justify-between text-slate-700 font-medium">
                    <span className="truncate max-w-[200px]">
                      {item.quantity}x {item.name}
                    </span>
                    <span className="font-bold text-[#1B2A47]">
                      ₹{Number(item.price) * Number(item.quantity)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex justify-between items-center border-t border-slate-200 pt-2 font-bold text-sm text-[#1B2A47]">
                <span>Total:</span>
                <span className="text-[#FF8A2A]">
                  ₹{Number(order.totalAmount || 0).toLocaleString("en-IN")} ({order.paymentMethod})
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-500/30 text-left text-xs text-emerald-900 flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <strong className="block">SAC Counter #2 Pickup Instructions</strong>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  Show this QR code or token during your selected slot ({order.pickupSlot || "SAC Counter #2"}). Single-use only.
                </p>
              </div>
            </div>
          </div>
        ) : (
          /* Official Printable Receipt View */
          <div className="p-5 sm:p-6 text-left text-xs space-y-4 font-mono bg-[#FDFDFB]">
            <div className="p-5 bg-white rounded-2xl border border-slate-300 shadow-xs space-y-3">
              <div className="text-center border-b border-dashed border-slate-300 pb-3">
                <h3 className="font-bold text-base text-[#1B2A47]">
                  UNIMANDI SAC STORE &amp; ESSENTIALS
                </h3>
                <p className="text-[11px] text-slate-500">Student Activity Center Counter #2</p>
              </div>

              <div className="space-y-1 text-[11px] border-b border-dashed border-slate-300 pb-2">
                <div className="flex justify-between">
                  <span>Pass Token:</span>
                  <strong className="text-[#1B2A47]">{order.pickupCode || "PENDING"}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Order ID:</span>
                  <span className="truncate max-w-[180px]">{order.id}</span>
                </div>
                <div className="flex justify-between">
                  <span>Student:</span>
                  <span>{order.studentName}</span>
                </div>
                <div className="flex justify-between">
                  <span>Slot:</span>
                  <span>{order.pickupSlot || "SAC Counter #2"}</span>
                </div>
              </div>

              <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-3">
                {(order.items || []).map((it, idx) => (
                  <div key={idx} className="flex justify-between text-[11px] text-slate-700">
                    <span className="truncate max-w-[220px]">
                      {it.quantity}x {it.name}
                    </span>
                    <span>₹{Number(it.price) * Number(it.quantity)}</span>
                  </div>
                ))}
              </div>

              <div className="flex justify-between font-bold text-sm text-[#1B2A47]">
                <span>NET TOTAL:</span>
                <span>₹{order.totalAmount}.00</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="btn-secondary w-full py-2.5 text-xs font-bold"
            >
              <Printer className="w-4 h-4" />
              <span>Print Campus Receipt</span>
            </button>
          </div>
        )}

        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          {order.pickupCode && (
            <button
              type="button"
              onClick={handleCopyCode}
              className="btn-secondary py-2.5 px-4 text-xs font-bold"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? "Copied" : "Copy Code"}</span>
            </button>
          )}

          <button type="button" onClick={onClose} className="btn-primary py-2.5 px-6 text-xs font-bold flex-1">
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
