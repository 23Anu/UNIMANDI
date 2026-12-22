import React, { useState, useEffect } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  X,
  ShieldCheck,
  CheckCircle2,
  MapPin,
  User,
  Sparkles,
  Copy,
  Check,
  FileCheck,
  CreditCard,
  Loader2,
  KeyRound,
  AlertTriangle,
} from "lucide-react";
import { Button } from "../ui";

const formatINR = (val) => {
  if (val === null || val === undefined || isNaN(Number(val))) return "0";
  return Number(val).toLocaleString("en-IN");
};

export const DealReceiptModal = ({
  isOpen,
  onClose,
  chat,
  onOpenRating,
  currentUser,
  onPayNow,
  onRedeemPass,
  isProcessingPayment = false,
  paymentError = null,
}) => {
  const [copied, setCopied] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [redeemInput, setRedeemInput] = useState("");
  const [redeemError, setRedeemError] = useState(null);
  const [isRedeeming, setIsRedeeming] = useState(false);

  useEffect(() => {
    setRedeemError(null);
  }, [isOpen, chat?.id, chat?.deal?.pass?.status]);

  if (!isOpen || !chat) return null;

  const isBuyer = chat.buyerId === currentUser?.id;
  const isSeller = chat.sellerId === currentUser?.id;
  const deal = chat.deal || null;
  const pass = deal?.pass || null;
  const isPaid = deal?.paymentStatus === "paid" || deal?.paymentStatus === "redeemed";
  const isRedeemed =
    deal?.paymentStatus === "redeemed" ||
    pass?.status === "redeemed";

  const finalPrice = Number(
    deal?.agreedPrice || chat.finalAmount || chat.activeOffer?.amount || chat.listing?.price || 0
  );
  const originalPrice = Number(chat.listing?.price || finalPrice);
  const discountAmount = originalPrice > finalPrice ? originalPrice - finalPrice : 0;
  const discountPercent = originalPrice > 0 ? Math.round((discountAmount / originalPrice) * 100) : 0;

  const timestampSource =
    deal?.redeemedAt || chat.dealConfirmation?.completedAt || deal?.paidAt || chat.updatedAt;
  const completedTime = timestampSource
    ? new Date(timestampSource).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : new Date().toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

  const handleCopyCode = () => {
    if (!pass?.passCode) return;
    navigator.clipboard.writeText(pass.passCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyReceipt = () => {
    navigator.clipboard.writeText(
      `UniMandi Verified Deal Receipt\nChat: ${chat.id}\nItem: ${chat.listing?.title}\nAgreed Price: ₹${finalPrice}\nStatus: ${isRedeemed ? "Redeemed & Sold" : isPaid ? "Paid (Active Pass)" : "Pending Payment"}\nPeer: ${chat.otherUser?.name}\nDate: ${completedTime}`
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleSellerRedeem = async (e) => {
    e?.preventDefault();
    if (!redeemInput.trim() || !onRedeemPass) return;
    setRedeemError(null);
    setIsRedeeming(true);
    try {
      await onRedeemPass(redeemInput.trim());
      setRedeemInput("");
    } catch (err) {
      setRedeemError(err?.message || "Invalid or already redeemed pass code.");
    } finally {
      setIsRedeeming(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-reveal-up">
      <div className="relative w-full max-w-md bg-brand-canvas rounded-3xl shadow-modal border border-slate-200 overflow-hidden text-left transition-all duration-300">
        {/* Top Header */}
        <div className="p-5 bg-brand-navy text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-brand-orange flex items-center justify-center text-white shadow-sm">
              <FileCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-heading font-extrabold text-base tracking-tight flex items-center gap-1.5">
                <span>UniMandi Deal Pass</span>
                <ShieldCheck className="w-4 h-4 text-success" aria-hidden="true" />
              </h3>
              <p className="text-xs text-slate-300 font-medium">
                Server-Verified Payment &amp; Single-Use Handover
              </p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close deal pass modal"
            className="rounded-full hover:bg-white/15 text-white"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs max-h-[82vh] overflow-y-auto">
          {/* Unpaid State */}
          {!isPaid && (
            <div className="p-4 rounded-2xl bg-orange-50 border border-orange-200 space-y-3 text-center">
              <p className="font-bold text-sm text-brand-navy">
                {chat.activeOffer?.status === "accepted"
                  ? `Agreed Price Locked: ₹${formatINR(finalPrice)}`
                  : "Waiting for offer acceptance"}
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isBuyer
                  ? "Your unique handover QR pass is issued automatically once Razorpay payment is verified by the server."
                  : "Wait for the buyer to complete Razorpay payment. You will get a live notification when the pass is ready for handover."}
              </p>
              {paymentError && (
                <div className="p-2.5 rounded-control bg-danger-light border border-danger-border text-danger-dark text-xs font-semibold flex items-center gap-1.5 text-left">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{paymentError}</span>
                </div>
              )}
              {isBuyer && chat.activeOffer?.status === "accepted" && onPayNow && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={onPayNow}
                  isLoading={isProcessingPayment}
                  className="w-full rounded-card font-bold"
                >
                  {isProcessingPayment ? (
                    <span>Verifying Checkout...</span>
                  ) : (
                    <>
                      <CreditCard className="w-4 h-4" />
                      <span>Pay ₹{formatINR(finalPrice)} via Razorpay</span>
                    </>
                  )}
                </Button>
              )}
            </div>
          )}

          {/* Buyer: Server-Issued Active or Redeemed QR + Code Pass */}
          {isPaid && isBuyer && pass && (
            <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col items-center text-center space-y-3">
              <div
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  isRedeemed
                    ? "bg-success-light text-success-dark border border-success-border"
                    : "bg-warning-light text-warning-dark border border-warning-border"
                }`}
              >
                {isRedeemed ? "Pass Redeemed · Item Sold" : "Active Single-Use Handover Pass"}
              </div>

              <div className="p-3 bg-white rounded-card border-2 border-slate-200 shadow-sm">
                <QRCodeSVG
                  value={pass.qrDataPayload || pass.passCode}
                  size={172}
                  level="M"
                  fgColor="#1B2A47"
                  bgColor="#FFFFFF"
                />
              </div>

              <div className="w-full bg-slate-50 rounded-card p-3 border border-slate-200 flex items-center justify-between gap-2">
                <div className="text-left">
                  <span className="block text-xs font-semibold text-slate-500">
                    Handover Pass Code
                  </span>
                  <span className="font-mono font-bold text-lg tracking-widest text-brand-navy">
                    {pass.passCode}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleCopyCode}
                  className="font-bold"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? "Copied" : "Copy"}</span>
                </Button>
              </div>

              <p className="text-xs text-slate-500">
                {isRedeemed
                  ? "Seller redeemed this pass at campus handover. Your deal is complete."
                  : "Show this QR or code to the seller ONLY at physical handover to complete the deal."}
              </p>
            </div>
          )}

          {/* Seller: Payment Verified -> Single-Use Pass Redemption Form */}
          {isPaid && isSeller && (
            <div className="p-4 rounded-card bg-white border border-slate-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-brand-navy">
                  {isRedeemed ? "Handover Pass Redeemed" : "Buyer Payment Verified"}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                    isRedeemed ? "bg-success-light text-success-dark" : "bg-warning-light text-warning-dark"
                  }`}
                >
                  {isRedeemed ? "Completed" : "Awaiting Handover"}
                </span>
              </div>

              {!isRedeemed ? (
                <form onSubmit={handleSellerRedeem} className="space-y-2.5">
                  <p className="text-xs text-slate-600">
                    Ask the buyer for their Pass Code ({pass?.maskedCode || "UM-••••"}) at handover and enter it below to redeem once and mark the listing Sold.
                  </p>
                  {redeemError && (
                    <div className="p-2.5 rounded-control bg-danger-light border border-danger-border text-danger-dark text-xs font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{redeemError}</span>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={redeemInput}
                      onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
                      placeholder="e.g. UM-A1B2C3D4"
                      aria-label="Buyer handover pass code"
                      className="flex-1 min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-sm text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-orange/40"
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      isLoading={isRedeeming}
                      disabled={!redeemInput.trim()}
                      className="font-bold shrink-0"
                    >
                      {!isRedeeming && <KeyRound className="w-4 h-4" />}
                      <span>Redeem</span>
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Handover confirmed once. Listing marked as {chat.listing?.status || "Sold"}.</span>
                </div>
              )}
            </div>
          )}

          {/* Item & Meta Summary */}
          <div className="p-3.5 bg-slate-50 rounded-card border border-slate-200 space-y-2">
            <span className="text-xs font-semibold text-slate-500">Item Summary</span>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-bold text-sm text-brand-navy leading-tight line-clamp-2">
                  {chat.listing?.title || "Campus Listing"}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {chat.listing?.category || "Marketplace"}
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="font-heading font-extrabold text-lg text-success-dark block">
                  ₹{formatINR(finalPrice)}
                </span>
                {discountAmount > 0 && (
                  <span className="text-xs text-slate-400 line-through block">
                    ₹{formatINR(originalPrice)}
                  </span>
                )}
              </div>
            </div>

            {discountAmount > 0 && (
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs font-semibold text-success-dark">
                <span>Negotiated Savings:</span>
                <span>
                  ₹{formatINR(discountAmount)} ({discountPercent}% off)
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 bg-slate-50 rounded-card border border-slate-200">
              <span className="text-xs font-semibold text-slate-500 block mb-1">
                Campus Peer
              </span>
              <div className="flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span className="font-bold text-slate-800 truncate">
                  {chat.otherUser?.name || "Student"}
                </span>
              </div>
              <span className="text-xs text-slate-500 font-medium block mt-0.5">
                {chat.otherUser?.branch || "Campus Engineering"}
              </span>
            </div>

            <div className="p-3 bg-slate-50 rounded-card border border-slate-200">
              <span className="text-xs font-semibold text-slate-500 block mb-1">
                Handoff Spot
              </span>
              <div className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span className="font-bold text-slate-800 truncate">
                  {chat.listing?.location || "Campus Quad / SAC"}
                </span>
              </div>
              <span className="text-xs text-slate-500 font-medium block mt-0.5">
                {completedTime}
              </span>
            </div>
          </div>

          {isRedeemed && (
            <div className="pt-1 space-y-2">
              <Button
                variant="navy"
                size="sm"
                onClick={() => {
                  onClose();
                  if (onOpenRating) {
                    onOpenRating({
                      listingId: chat.listingId,
                      targetUserId: chat.otherUser?.id,
                      targetUserName: chat.otherUser?.name,
                    });
                  }
                }}
                className="w-full rounded-card hover:bg-black font-bold"
              >
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>Leave Campus Rating &amp; Trust Review</span>
              </Button>

              <Button
                variant="secondary"
                size="sm"
                onClick={handleCopyReceipt}
                className="w-full rounded-card bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-success" />
                    <span className="text-success-dark">Receipt Details Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-slate-500" />
                    <span>Copy Final Receipt Text</span>
                  </>
                )}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
