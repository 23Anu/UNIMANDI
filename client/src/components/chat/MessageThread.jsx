import React, { useState, useEffect, useRef } from "react";
import {
  Send,
  ShieldCheck,
  CheckCheck,
  Clock,
  CheckCircle2,
  Lock,
  Sparkles,
  ArrowLeft,
  Tag,
  Handshake,
  Check,
  X,
  RotateCcw,
  ExternalLink,
  MapPin,
  SlidersHorizontal,
  DollarSign,
  FileCheck,
  ChevronDown,
  Info,
  Flame,
  Flag,
  AlertTriangle,
  WifiOff,
  UserX,
  CreditCard,
  QrCode,
  KeyRound,
  Loader2
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { QuickReplies } from "./QuickReplies";
import { DealReceiptModal } from "./DealReceiptModal";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { useListings } from "../../context/ListingsContext";
import { Button, Chip, StatusBadge } from "../ui";
import { safetyApi } from "../../services/api";
import { loadRazorpayScript } from "../../utils/loadRazorpay";

const CAMPUS_MEETUP_SPOTS = [
  "Central Library Entrance",
  "SAC Counter #2",
  "Main Canteen",
  "Academic Block Quad",
  "Hostel Main Gate",
];

const DEFAULT_AVATAR = "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80";

const formatINR = (val) => {
  if (val === null || val === undefined || isNaN(Number(val))) return "0";
  return Number(val).toLocaleString("en-IN");
};

export const MessageThread = ({ chat, onBack, onOpenRatingModal }) => {
  const { currentUser } = useAuth();
  const queryClient = useQueryClient();
  const {
    sendMessage,
    makeOffer,
    respondToOffer,
    confirmDeal,
    createDealPaymentOrder,
    verifyDealPayment,
    redeemDealPass,
    isTyping,
    remoteTypingUser,
    connectionStatus,
    outboxCount,
    chatError,
    clearChatError,
  } = useChat();
  const { updateListingStatus } = useListings();

  const currentUserId = currentUser?.id || "guest";
  const [inputMessage, setInputMessage] = useState("");
  const [showNegotiationModal, setShowNegotiationModal] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [showMeetupPicker, setShowMeetupPicker] = useState(false);
  const [reportedMsgIds, setReportedMsgIds] = useState({});

  const listingPrice = chat?.listing?.price ? Number(chat.listing.price) : 0;
  const currentProposed = (chat?.activeOffer?.amount != null)
    ? Number(chat.activeOffer.amount)
    : (listingPrice > 0 ? Math.round(listingPrice * 0.9) : 100);

  const [negotiatePrice, setNegotiatePrice] = useState(currentProposed);
  const [offerNote, setOfferNote] = useState("");

  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState(null);

  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chat?.messages, isTyping, remoteTypingUser]);

  useEffect(() => {
    if (chat?.activeOffer?.amount != null) {
      setNegotiatePrice(Number(chat.activeOffer.amount));
    } else if (chat?.listing?.price) {
      setNegotiatePrice(Math.round(Number(chat.listing.price) * 0.85));
    }
  }, [chat?.activeOffer?.amount, chat?.listing?.price]);

  if (!chat) return null;

  const isBuyer = chat.buyerId === currentUserId;
  const isSeller = chat.sellerId === currentUserId;
  const otherUserId = chat.otherUser?.id || (isBuyer ? chat.sellerId : chat.buyerId);

  const deal = chat.deal || null;
  const dealPaid = deal?.paymentStatus === "paid" || deal?.paymentStatus === "redeemed";
  const isListingClosed =
    chat.listing?.status === "Sold" || chat.listing?.status === "Rented Out";
  const dealRedeemed =
    deal?.paymentStatus === "redeemed" ||
    deal?.pass?.status === "redeemed";

  const userConfirmed = isBuyer
    ? chat.dealConfirmation?.buyerConfirmed
    : chat.dealConfirmation?.sellerConfirmed;

  const otherConfirmed = isBuyer
    ? chat.dealConfirmation?.sellerConfirmed
    : chat.dealConfirmation?.buyerConfirmed;

  const isBothConfirmed = Boolean(
    dealRedeemed ||
      (chat.dealConfirmation?.buyerConfirmed && chat.dealConfirmation?.sellerConfirmed)
  );

  const finalAgreedAmount =
    deal?.agreedPrice ||
    chat.finalAmount ||
    (chat.activeOffer?.status === "accepted" && chat.activeOffer?.amount != null
      ? chat.activeOffer.amount
      : null);

  const isOfferExpired = Boolean(
    chat.activeOffer?.status === "expired" ||
      (chat.activeOffer?.expiresAt &&
        new Date(chat.activeOffer.expiresAt).getTime() <= Date.now())
  );

  const canRespondToPendingOffer = Boolean(
    chat.activeOffer?.status === "pending" &&
      !isOfferExpired &&
      chat.activeOffer?.offeredBy &&
      chat.activeOffer.offeredBy !== currentUserId
  );

  const handleVerifiedRazorpayPay = async ({ buyAtOriginalPrice = false } = {}) => {
    const canPayNegotiated = chat.activeOffer?.status === "accepted";
    if (!isBuyer || (!canPayNegotiated && !buyAtOriginalPrice)) return;
    setPaymentError(null);
    setIsProcessingPayment(true);
    const loaded = await loadRazorpayScript();
    if (!loaded || !window.Razorpay) {
      setIsProcessingPayment(false);
      setPaymentError("Razorpay Checkout script failed to load. Check your connection and try again.");
      return;
    }

    try {
      const order = await createDealPaymentOrder(chat.id, {
        buyAtOriginalPrice: Boolean(buyAtOriginalPrice && !canPayNegotiated),
      });
      const options = {
        key: order.keyId,
        order_id: order.razorpayOrderId,
        amount: order.amount,
        currency: order.currency || "INR",
        name: "UniMandi Marketplace",
        description: chat.listing?.title || "Campus Deal Payment",
        prefill: {
          name: currentUser?.name || "Buyer",
          email: currentUser?.email || "",
          contact: currentUser?.phone || "",
        },
        theme: { color: "#FF8A2A" },
        handler: async (response) => {
          try {
            await verifyDealPayment(chat.id, {
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
            setShowReceiptModal(true);
          } catch (verifyErr) {
            setPaymentError(
              verifyErr?.message ||
                "Payment captured but verification is still pending webhook confirmation."
            );
            setShowReceiptModal(true);
          } finally {
            setIsProcessingPayment(false);
          }
        },
        modal: {
          ondismiss: () => setIsProcessingPayment(false),
        },
      };
      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", (resp) => {
        setPaymentError(resp?.error?.description || "Payment failed.");
        setIsProcessingPayment(false);
      });
      rzp.open();
    } catch (err) {
      setPaymentError(err?.message || "Could not initiate Razorpay order.");
      setIsProcessingPayment(false);
    }
  };

  const handleSend = async (e) => {
    e?.preventDefault();
    if (!inputMessage.trim()) return;
    const textToSend = inputMessage;
    setInputMessage("");
    const res = await sendMessage(chat.id, textToSend);
    if (res?.ok === false) {
      setInputMessage(textToSend);
    }
  };

  const handlePromptSelect = (prompt) => {
    sendMessage(chat.id, prompt);
  };

  const handleSelectMeetupSpot = (spot) => {
    sendMessage(chat.id, `Suggested campus meetup point: ${spot}. Let me know if that works!`);
    setShowMeetupPicker(false);
  };

  const handleReportMessage = async (msg) => {
    if (!msg?.id || reportedMsgIds[msg.id]) return;
    try {
      await safetyApi.report({
        targetType: "message",
        targetId: msg.id,
        reason: "Suspicious or inappropriate chat message",
        description: String(msg.text || "").slice(0, 300),
      });
      setReportedMsgIds((prev) => ({ ...prev, [msg.id]: true }));
    } catch (err) {
      console.warn("Report message error:", err.message);
    }
  };

  const handleSubmitNegotiation = async (asFinal = false) => {
    if (!negotiatePrice || Number(negotiatePrice) <= 0) return;
    const res = canRespondToPendingOffer
      ? await respondToOffer(chat.id, "counter", Number(negotiatePrice), offerNote)
      : await makeOffer(chat.id, Number(negotiatePrice), offerNote, asFinal);
    if (res?.ok !== false) {
      setShowNegotiationModal(false);
      setOfferNote("");
    }
  };

  const handleDirectLockDeal = () => {
    confirmDeal(chat.id);
  };

  const handleToggleReserved = () => {
    if (chat.listing) {
      const nextStatus = chat.listing.status === "Reserved" ? "Available" : "Reserved";
      updateListingStatus(chat.listing.id, nextStatus);
    }
  };

  // Calculate discount specs
  const numNegotiatePrice = Number(negotiatePrice) || 0;
  const discountAmount = listingPrice > numNegotiatePrice ? listingPrice - numNegotiatePrice : 0;
  const discountPercent = listingPrice > 0 ? Math.round((discountAmount / listingPrice) * 100) : 0;

  return (
    <div className="flex flex-col h-full bg-slate-50 text-left min-w-0 overflow-hidden relative">

      {/* 1. TOP HEADER: Peer Profile + Listing Info & Negotiate Trigger */}
      <div className="px-4 py-3 border-b border-slate-200 bg-white flex items-center justify-between shrink-0 gap-3 shadow-sm">
        {/* Left: Peer Identity */}
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onBack}
              className="text-slate-500 hover:text-brand-navy md:hidden shrink-0"
              aria-label="Back to conversations"
              title="Back to conversations"
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>
          )}

          <div className="relative shrink-0">
            <img
              src={chat.otherUser?.avatar || DEFAULT_AVATAR}
              alt={chat.otherUser?.name || "Student"}
              onError={(e) => {
                e.target.onerror = null;
                e.target.src = DEFAULT_AVATAR;
              }}
              className="w-10 h-10 rounded-xl object-cover ring-1 ring-slate-200"
            />
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-500 rounded-full ring-2 ring-white" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="font-display font-bold text-sm text-brand-navy truncate">
                {chat.otherUser?.name || "Campus Student"}
              </h3>
              {chat.otherUser?.isVerified && (
                <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" title="Verified Campus Student" />
              )}
            </div>
            <p className="text-xs text-slate-500 font-medium truncate">
              {chat.otherUser?.branch || "Campus Engineering"} · {isBuyer ? "Seller" : "Buyer"}
            </p>
          </div>
        </div>

        {/* Right: Item Miniature Preview & Price Negotiation Button */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-slate-50 rounded-control border border-slate-200 text-xs">
            <span className="font-semibold text-slate-700 truncate max-w-[110px] lg:max-w-[160px]">
              {chat.listing?.title || "Campus Item"}
            </span>
            <span className="font-bold text-brand-navy bg-white px-2 py-0.5 rounded-md border border-slate-200">
              ₹{formatINR(chat.listing?.price)}
            </span>
          </div>

          {/* Negotiate / Change Price Trigger (Available for both Buyer and Seller before payment/close; on <sm Make Offer + dock icon handle it) */}
          {!isBothConfirmed && !dealPaid && !isListingClosed && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowNegotiationModal(true)}
              className="hidden sm:inline-flex text-xs font-semibold shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-brand-navy" aria-hidden="true" />
              <span>Negotiate / Set Price</span>
            </Button>
          )}

          {otherUserId && (
            <Button
              variant="dangerSoft"
              size="sm"
              onClick={async () => {
                if (
                  !window.confirm(
                    `Block ${chat.otherUser?.name || "this user"}? They will no longer be able to message you or see your listings.`
                  )
                ) {
                  return;
                }
                try {
                  await safetyApi.blockUser(otherUserId);
                  void queryClient.invalidateQueries({ queryKey: ["listings"] });
                  void queryClient.invalidateQueries({ queryKey: ["chats"] });
                  if (onBack) onBack();
                } catch {
                  /* ignore */
                }
              }}
              title="Block user"
              aria-label="Block user"
              className="font-bold shrink-0"
            >
              <UserX className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Block</span>
            </Button>
          )}
        </div>
      </div>

      {/* 2. DYNAMIC DEAL FINALIZATION RIBBON */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs shrink-0 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="font-semibold text-slate-500 text-xs">Status:</span>
          <StatusBadge status={chat.listing?.status || "Available"} />

          {/* Final Agreed Price display */}
          {finalAgreedAmount != null ? (
            <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-success-light border border-success-border text-success-dark font-bold text-xs animate-reveal-up">
              <CheckCircle2 className="w-3.5 h-3.5 text-success" aria-hidden="true" />
              <span>Agreed Deal: ₹{formatINR(finalAgreedAmount)}</span>
            </div>
          ) : (chat.activeOffer?.status === "pending" && chat.activeOffer?.amount != null) ? (
            <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-warning-light border border-warning-border text-warning-dark font-bold text-xs">
              <Handshake className="w-3.5 h-3.5 text-warning" aria-hidden="true" />
              <span>Pending Offer: ₹{formatINR(chat.activeOffer.amount)}</span>
            </div>
          ) : null}

          {/* Location meetup pill */}
          <span className="hidden md:inline-flex items-center gap-1 text-xs text-slate-500 bg-white px-2 py-0.5 rounded-md border border-slate-200">
            <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span className="truncate max-w-[130px]">{chat.listing?.location || "Campus Quad"}</span>
          </span>
        </div>

        {/* Action Controls on the Right */}
        <div className="flex items-center gap-2 shrink-0">
          {isSeller && !isBothConfirmed && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleToggleReserved}
              className="text-xs font-bold"
            >
              {chat.listing?.status === "Reserved" ? "Unreserve" : "Reserve Post"}
            </Button>
          )}

          {/* Deal Flow Controls: Negotiate -> Pay -> Single Pass -> Seller Redeem */}
          {isBothConfirmed ? (
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowReceiptModal(true)}
                className="font-bold bg-success-light hover:bg-emerald-100 text-success-dark border-success-border"
              >
                <FileCheck className="w-3.5 h-3.5 text-success" />
                <span>Deal Receipt</span>
              </Button>

              <Button
                variant="navy"
                size="sm"
                onClick={() =>
                  onOpenRatingModal({
                    listingId: chat.listingId,
                    targetUserId: chat.otherUser?.id,
                    targetUserName: chat.otherUser?.name,
                  })
                }
                className="font-bold hover:bg-black"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>Rate Deal</span>
              </Button>
            </div>
          ) : dealPaid ? (
            <Button
              variant="navy"
              size="sm"
              onClick={() => setShowReceiptModal(true)}
              className="font-bold hover:bg-black"
            >
              {isBuyer ? (
                <>
                  <QrCode className="w-3.5 h-3.5 text-brand-orange" />
                  <span>View Handover Pass</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-3.5 h-3.5 text-brand-orange" />
                  <span>Redeem Handover Pass</span>
                </>
              )}
            </Button>
          ) : chat.activeOffer?.status === "accepted" && finalAgreedAmount != null ? (
            isBuyer ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => handleVerifiedRazorpayPay({ buyAtOriginalPrice: false })}
                isLoading={isProcessingPayment}
                className="font-bold"
              >
                {!isProcessingPayment && <CreditCard className="w-3.5 h-3.5" />}
                <span>Pay ₹{formatINR(finalAgreedAmount)}</span>
              </Button>
            ) : (
              <span className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                <span>Awaiting Buyer Payment</span>
              </span>
            )
          ) : isListingClosed ? (
            <span className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">
              {chat.listing?.status || "Sold"}
            </span>
          ) : (
            <div className="flex items-center gap-1.5 flex-wrap">
              <Button
                variant="navy"
                size="sm"
                onClick={() => setShowNegotiationModal(true)}
                className="font-bold hover:bg-black"
              >
                <Handshake className="w-3.5 h-3.5 text-brand-orange" />
                <span>Make Offer</span>
              </Button>

              {isBuyer && listingPrice > 0 && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleVerifiedRazorpayPay({ buyAtOriginalPrice: true })}
                  isLoading={isProcessingPayment}
                  className="font-bold"
                >
                  {!isProcessingPayment && <CreditCard className="w-3.5 h-3.5" />}
                  <span>Pay ₹{formatINR(listingPrice)} Now</span>
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 2A. DEAL STAGE BAR + PINNED OFFER CARD */}
      <div className="px-4 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-2 font-semibold text-brand-navy">
          <span
            className={`px-2 py-0.5 rounded-full font-bold ${
              isBothConfirmed
                ? "bg-emerald-100 text-emerald-800"
                : dealPaid
                ? "bg-amber-100 text-amber-800"
                : chat.activeOffer?.status === "accepted"
                ? "bg-emerald-100 text-emerald-800"
                : "bg-slate-100 text-brand-navy"
            }`}
          >
            {isBothConfirmed
              ? "Deal Completed"
              : dealPaid
              ? "Pass Active"
              : chat.activeOffer?.status === "accepted"
              ? "Price Agreed"
              : "Negotiating"}
          </span>
          {chat.activeOffer?.amount != null && (
            <span className="text-slate-600">
              Pinned Offer:{" "}
              <strong className="text-brand-navy">₹{formatINR(chat.activeOffer.amount)}</strong>{" "}
              ({chat.activeOffer.status || "pending"})
            </span>
          )}
        </div>

        {canRespondToPendingOffer && (
          <div className="flex items-center gap-1.5">
            <Button
              variant="success"
              size="sm"
              onClick={() => respondToOffer(chat.id, "accept")}
              className="font-bold"
            >
              Accept
            </Button>
            <Button
              variant="dangerSoft"
              size="sm"
              onClick={() => respondToOffer(chat.id, "decline")}
              className="font-bold"
            >
              Decline
            </Button>
          </div>
        )}
      </div>

      {paymentError && (
        <div className="px-4 py-2 bg-danger-light border-b border-danger-border text-danger-dark text-xs font-semibold flex items-center justify-between gap-2 shrink-0">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-danger shrink-0" aria-hidden="true" />
            <span>{paymentError}</span>
          </span>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setPaymentError(null)}
            className="text-danger hover:text-danger-dark hover:bg-danger-light"
            aria-label="Dismiss payment error"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
      )}

      {/* 2B. RECONNECT + CAMPUS SAFETY + ERROR BANNERS */}
      {connectionStatus !== "connected" && (
        <div className="px-4 py-1.5 bg-warning-light border-b border-warning-border text-warning-dark text-xs font-semibold flex items-center justify-between gap-2 shrink-0">
          <span className="flex items-center gap-1.5">
            <WifiOff className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
            <span>
              {connectionStatus === "disconnected"
                ? "Offline — messages are queued and will sync when you reconnect."
                : "Reconnecting... syncing missed messages"}
            </span>
          </span>
          {outboxCount > 0 && (
            <span className="px-2 py-0.5 rounded bg-warning-border/40 text-xs font-bold">
              {outboxCount} queued
            </span>
          )}
        </div>
      )}

      <div className="px-4 py-1.5 bg-slate-100 border-b border-slate-200 text-slate-700 text-xs font-medium flex items-center gap-1.5 shrink-0">
        <ShieldCheck className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
        <span>Meet in public campus places. Never pay in advance outside the app.</span>
      </div>

      {chatError && (
        <div className="px-4 py-2 bg-danger-light border-b border-danger-border text-danger-dark text-xs font-semibold flex items-center justify-between gap-2 shrink-0">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-danger shrink-0" aria-hidden="true" />
            <span>{chatError}</span>
          </span>
          <Button
            variant="ghost"
            size="icon"
            onClick={clearChatError}
            className="text-danger hover:text-danger-dark hover:bg-danger-light"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
      )}

      {/* 3. MESSAGES SCROLL CANVAS */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 min-w-0">
        {chat.messages.map((msg, index) => {
          const isMe = msg.senderId === currentUser.id;
          const isSystem = msg.senderId === "system";
          const isOffer = msg.type === "offer";

          if (isSystem) {
            const isCompletedSystem =
              msg.text.includes("Deal Sealed") ||
              msg.text.includes("Deal Complete") ||
              msg.text.includes("Ratings unlocked");
            const isPassSystem = msg.text.includes("Handover Pass");
            return (
              <div
                key={msg.id || msg.clientId || index}
                className={`py-2.5 px-4 rounded-2xl text-center my-3 max-w-lg mx-auto shadow-sm animate-reveal-up ${isCompletedSystem || isPassSystem
                  ? "bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 border border-emerald-500/40 text-emerald-900"
                  : "bg-slate-200/80 border border-slate-300/60 text-brand-navy"
                  }`}
              >
                {(isCompletedSystem || isPassSystem) && (
                  <div className="flex items-center justify-center mb-1">
                    <Handshake className="w-5 h-5 text-success" aria-hidden="true" />
                  </div>
                )}
                <p className="text-xs font-semibold leading-relaxed">{msg.text}</p>
                {(isCompletedSystem || isPassSystem) && (
                  <Button
                    variant="navy"
                    size="sm"
                    onClick={() => setShowReceiptModal(true)}
                    className="mt-2 font-bold"
                  >
                    <QrCode className="w-3.5 h-3.5 text-brand-orange" aria-hidden="true" />
                    <span>{isBuyer ? "Open Handover Pass (QR)" : "View / Redeem Pass"}</span>
                  </Button>
                )}
                <span className="text-xs text-slate-400 mt-1 block font-medium">
                  {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            );
          }

          if (isOffer) {
            const isLatestOfferAmount = chat.activeOffer?.amount === msg.offerAmount;
            const isOfferAccepted = chat.activeOffer?.status === "accepted" && isLatestOfferAmount;
            const isOfferPendingFromPeer =
              canRespondToPendingOffer &&
              msg.senderId !== currentUserId &&
              isLatestOfferAmount;

            return (
              <div
                key={msg.id || msg.clientId || index}
                className={`my-3 p-4 sm:p-5 rounded-card border shadow-sm transition-all animate-bubble-in max-w-[90%] sm:max-w-[75%] ${isMe
                  ? "bg-orange-50/70 border-brand-orange/30 ml-auto"
                  : "bg-white border-slate-200 mr-auto hover:border-slate-300"
                  }`}
              >
                {/* Offer Header */}
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 mb-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-brand-navy">
                    <div className="w-7 h-7 rounded-full bg-brand-navy text-white flex items-center justify-center shadow-sm">
                      <Handshake className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <span>{isMe ? "You sent a price proposal:" : `${chat.otherUser?.name || "Peer"} proposed:`}</span>
                  </div>

                  {msg.isFinalPrice && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-success-light text-success-dark border border-success-border">
                      Final Price
                    </span>
                  )}
                </div>

                {/* Amount display */}
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <span className="font-heading font-extrabold text-2xl sm:text-3xl text-brand-navy tracking-tight">
                    ₹{formatINR(msg.offerAmount)}
                  </span>
                  {chat.listing?.price != null && (
                    <span className="text-xs text-slate-400 line-through">
                      ₹{formatINR(chat.listing.price)} listed
                    </span>
                  )}
                  {chat.listing?.price && msg.offerAmount && Number(msg.offerAmount) < Number(chat.listing.price) && (
                    <span className="text-xs font-semibold text-success-dark bg-success-light px-2 py-0.5 rounded-full border border-success-border">
                      {Math.round((1 - Number(msg.offerAmount) / Number(chat.listing.price)) * 100)}% OFF
                    </span>
                  )}
                </div>

                {/* Note */}
                {msg.note && (
                  <p className="mt-2 text-xs text-slate-600 bg-white/80 p-2 rounded-xl border border-slate-200/70 italic">
                    &ldquo;{msg.note}&rdquo;
                  </p>
                )}

                {/* Counterparty Action Buttons (only the other side can accept/counter/decline) */}
                {isOfferPendingFromPeer && (
                  <div className="pt-3 mt-3 border-t border-slate-200/80 space-y-2 animate-reveal-up">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="success"
                        size="sm"
                        onClick={() => respondToOffer(chat.id, "accept")}
                        className="font-bold hover:-translate-y-0.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Accept ₹{formatINR(msg.offerAmount)}</span>
                      </Button>

                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setNegotiatePrice(msg.offerAmount);
                          setShowNegotiationModal(true);
                        }}
                        className="bg-slate-100 hover:bg-slate-200 hover:-translate-y-0.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Counter Price</span>
                      </Button>

                      <Button
                        variant="dangerSoft"
                        size="sm"
                        onClick={() => respondToOffer(chat.id, "decline")}
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Decline</span>
                      </Button>
                    </div>
                  </div>
                )}

                {isLatestOfferAmount && isOfferExpired && !isOfferAccepted && (
                  <div className="mt-2 pt-2 border-t border-slate-200/70 flex items-center gap-1.5 text-xs font-semibold text-warning-dark">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Offer expired after 24h — send a fresh offer to continue.</span>
                  </div>
                )}

                {/* Accepted offer -> Buyer Pay CTA or Active/Redeemed Pass CTA */}
                {isOfferAccepted && (
                  <div className="mt-2 pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2 text-xs font-bold text-success-dark flex-wrap">
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                      <span>Agreed at ₹{formatINR(msg.offerAmount)}</span>
                    </span>
                    {!dealPaid && isBuyer && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => handleVerifiedRazorpayPay({ buyAtOriginalPrice: false })}
                        isLoading={isProcessingPayment}
                        className="font-bold"
                      >
                        {!isProcessingPayment && <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />}
                        <span>Pay ₹{formatINR(finalAgreedAmount || msg.offerAmount)}</span>
                      </Button>
                    )}
                    {dealPaid && (
                      <Button
                        variant="navy"
                        size="sm"
                        onClick={() => setShowReceiptModal(true)}
                        className="font-bold"
                      >
                        {dealRedeemed
                          ? "Deal Completed · Receipt"
                          : isBuyer
                            ? "Show Pass QR"
                            : "Redeem Buyer Pass"}
                      </Button>
                    )}
                  </div>
                )}

                <span className="text-xs text-slate-400 mt-2 block font-medium">
                  {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            );
          }

          return (
            <div
              key={msg.id || index}
              className={`flex flex-col animate-bubble-in ${isMe ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[85%] sm:max-w-[72%] px-4 py-2.5 rounded-card text-xs sm:text-sm leading-relaxed transition-all hover:shadow-sm ${isMe
                  ? "bg-brand-navy text-white rounded-br-sm shadow-sm"
                  : "bg-white text-brand-navy rounded-bl-sm border border-slate-200 shadow-sm"
                  }`}
              >
                {msg.text}
              </div>
              <div className="flex items-center gap-1.5 px-1 mt-0.5">
                <span className="text-xs text-slate-400 font-medium">
                  {new Date(msg.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
                {isMe ? (
                  msg.status === "sending" ? (
                    <span className="inline-flex items-center gap-0.5 text-xs text-slate-400" title="Queued / Sending">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                    </span>
                  ) : msg.status === "read" || msg.readAt ? (
                    <span className="inline-flex items-center" title="Read">
                      <CheckCheck className="w-3.5 h-3.5 text-info" aria-hidden="true" />
                    </span>
                  ) : msg.status === "delivered" ? (
                    <span className="inline-flex items-center" title="Delivered">
                      <CheckCheck className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    </span>
                  ) : (
                    <span className="inline-flex items-center" title="Sent">
                      <Check className="w-3 h-3 text-slate-400" aria-hidden="true" />
                    </span>
                  )
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleReportMessage(msg)}
                    disabled={Boolean(reportedMsgIds[msg.id])}
                    className={`min-h-[32px] px-2 py-0.5 text-xs font-medium ${
                      reportedMsgIds[msg.id]
                        ? "text-danger cursor-default"
                        : "text-slate-400 hover:text-danger-dark"
                    }`}
                    title="Report suspicious message"
                  >
                    <Flag className="w-2.5 h-2.5" />
                    <span>{reportedMsgIds[msg.id] ? "Reported" : "Report"}</span>
                  </Button>
                )}
              </div>
            </div>
          );
        })}

        {/* Typing indicator */}
        {(isTyping || remoteTypingUser) && (
          <div className="flex items-center gap-2 text-xs text-slate-400 animate-reveal-up py-1">
            <div className="px-3.5 py-2 rounded-2xl bg-white border border-slate-200 shadow-sm flex items-center gap-1.5">
              <span className="w-2 h-2 bg-brand-orange rounded-full animate-bounce" />
              <span className="w-2 h-2 bg-brand-orange rounded-full animate-bounce [animation-delay:0.2s]" />
              <span className="w-2 h-2 bg-brand-orange rounded-full animate-bounce [animation-delay:0.4s]" />
              <span className="text-xs font-medium text-slate-600 ml-1.5">
                {remoteTypingUser || chat.otherUser?.name || "Student"} is typing...
              </span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* 4. CAMPUS MEETUP PICKER + QUICK REPLIES BAR */}
      {showMeetupPicker && (
        <div className="px-3 sm:px-4 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-1.5 shrink-0">
          <span className="text-xs font-semibold text-brand-navy flex items-center gap-1 mr-1">
            <MapPin className="w-3.5 h-3.5 text-brand-navy" aria-hidden="true" />
            Pick Safe Meetup Spot:
          </span>
          {CAMPUS_MEETUP_SPOTS.map((spot) => (
            <Chip
              key={spot}
              onClick={() => handleSelectMeetupSpot(spot)}
              className="rounded-full"
            >
              {spot}
            </Chip>
          ))}
        </div>
      )}
      <QuickReplies onSelectPrompt={handlePromptSelect} />

      {/* 5. BOTTOM MESSAGE DOCK */}
      <form
        onSubmit={handleSend}
        className="p-2.5 sm:p-4 border-t border-slate-200 bg-white flex items-center gap-2 shrink-0 min-w-0"
      >
        <Button
          variant="secondary"
          size="icon"
          onClick={() => setShowNegotiationModal(true)}
          className="rounded-control shrink-0 shadow-none"
          aria-label="Open Price Negotiation"
          title="Open Price Negotiation & Set Final Amount"
        >
          <SlidersHorizontal className="w-4 h-4 text-brand-navy" aria-hidden="true" />
        </Button>

        <Button
          variant={showMeetupPicker ? "navy" : "secondary"}
          size="icon"
          onClick={() => setShowMeetupPicker((v) => !v)}
          className="rounded-control shrink-0 shadow-none"
          aria-label="Suggest Safe Campus Meetup Spot"
          title="Suggest Safe Campus Meetup Spot"
        >
          <MapPin className="w-4 h-4" aria-hidden="true" />
        </Button>

        <input
          type="text"
          value={inputMessage}
          onChange={(e) => setInputMessage(e.target.value)}
          placeholder="Type message..."
          className="flex-1 min-w-0 min-h-[44px] px-3 sm:px-4 py-2.5 bg-slate-100 border border-slate-200 rounded-control text-xs sm:text-sm text-brand-navy placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-orange/30 transition-colors focus:bg-white"
        />

        <Button
          type="submit"
          variant="primary"
          size="icon"
          disabled={!inputMessage.trim()}
          className={`rounded-control shrink-0 ${
            !inputMessage.trim() ? "bg-slate-200 text-slate-400 hover:bg-slate-200" : ""
          }`}
          aria-label="Send Message"
          title="Send Message"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
        </Button>
      </form>


      {/* 6. ADVANCED PRICE NEGOTIATION & FINAL DEAL MODAL */}
      {showNegotiationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-sm animate-reveal-up">
          <div className="bg-white rounded-3xl p-5 sm:p-6 max-w-md w-full border border-slate-200 shadow-modal text-left space-y-4 max-h-[92vh] overflow-y-auto">

            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-control bg-slate-100 text-brand-navy flex items-center justify-center font-bold">
                  <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-heading font-bold text-base text-brand-navy">
                    Price Negotiation &amp; Final Amount
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    {isBuyer ? "Propose your offer to seller" : "Set asking price or special discount"}
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close negotiation modal"
                onClick={() => setShowNegotiationModal(false)}
                className="rounded-full text-slate-400 hover:text-brand-navy"
              >
                <X className="w-5 h-5" />
              </Button>
            </div>

            {/* Item Price Card */}
            <div className="p-3.5 bg-slate-50 rounded-card border border-slate-200 flex items-center justify-between text-xs">
              <div className="min-w-0 pr-2">
                <span className="text-slate-500 block text-xs font-semibold">Listing Item</span>
                <p className="font-bold text-brand-navy truncate">{chat.listing?.title}</p>
                <p className="text-slate-500 text-xs">{chat.listing?.location}</p>
              </div>
              <div className="text-right shrink-0">
                <span className="text-slate-500 block text-xs font-semibold">Original Price</span>
                <span className="font-bold text-sm text-slate-700 bg-white px-2 py-0.5 rounded-lg border border-slate-200 inline-block">
                  ₹{formatINR(listingPrice)}
                </span>
              </div>
            </div>

            {/* Live Amount Box & Step Steppers */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="block font-semibold text-slate-600 text-xs">
                  Target Price (₹ INR)
                </label>
                {discountAmount > 0 ? (
                  <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-300">
                    {discountPercent}% OFF (Save ₹{formatINR(discountAmount)})
                  </span>
                ) : (
                  <span className="text-xs font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                    At Listed Price
                  </span>
                )}
              </div>

              {/* Number Input with Stepper Increment/Decrement buttons */}
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={() => setNegotiatePrice((prev) => Math.max(10, Number(prev || 0) - 50))}
                  className="bg-slate-100 hover:bg-slate-200 font-bold text-sm shadow-none"
                  title="Minus ₹50"
                >
                  -50
                </Button>

                <div className="relative flex-1">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-lg">
                    ₹
                  </span>
                  <input
                    type="number"
                    required
                    min="1"
                    value={negotiatePrice}
                    onChange={(e) => setNegotiatePrice(Number(e.target.value))}
                    className="w-full pl-8 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xl font-bold text-brand-navy focus:ring-2 focus:ring-brand-orange/30 focus:bg-white"
                  />
                </div>

                <Button
                  variant="secondary"
                  size="icon"
                  onClick={() => setNegotiatePrice((prev) => Number(prev || 0) + 50)}
                  className="bg-slate-100 hover:bg-slate-200 font-bold text-sm shadow-none"
                  title="Plus ₹50"
                >
                  +50
                </Button>
              </div>

              {/* Range Slider for Intuitive Dragging */}
              <div className="space-y-1 pt-1">
                <input
                  type="range"
                  min={Math.max(10, Math.round(listingPrice * 0.3))}
                  max={Math.round(listingPrice * 1.1)}
                  step={10}
                  value={negotiatePrice}
                  onChange={(e) => setNegotiatePrice(Number(e.target.value))}
                  className="w-full accent-brand-orange cursor-pointer h-2 bg-slate-200 rounded-lg"
                />
                <div className="flex justify-between text-xs font-semibold text-slate-500 px-0.5">
                  <span>Min: ₹{formatINR(Math.round(listingPrice * 0.3))}</span>
                  <span>Listed: ₹{formatINR(listingPrice)}</span>
                  <span>Max: ₹{formatINR(Math.round(listingPrice * 1.1))}</span>
                </div>
              </div>

              {/* Quick Discount Percentage Chips */}
              <div className="space-y-1 pt-1">
                <span className="text-xs font-semibold text-slate-500 block">
                  Quick Price Shortcuts
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {[0.95, 0.9, 0.85, 0.8].map((pct) => {
                    const val = Math.round(listingPrice * pct);
                    const isCurrent = Number(negotiatePrice) === val;
                    return (
                      <Button
                        key={pct}
                        variant={isCurrent ? "primary" : "secondary"}
                        size="sm"
                        onClick={() => setNegotiatePrice(val)}
                        className={`px-1.5 font-semibold text-xs ${
                          !isCurrent ? "bg-slate-100 hover:bg-slate-200 text-slate-700" : ""
                        }`}
                      >
                        ₹{formatINR(val)} ({Math.round((1 - pct) * 100)}%)
                      </Button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Note for Meetup/Handoff */}
              <div className="pt-1">
                <label className="block font-semibold text-slate-600 text-xs mb-1">
                  Optional Note (Pickup spot or timing)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Can meet at SAC Canteen at 6 PM with cash"
                  value={offerNote}
                  onChange={(e) => setOfferNote(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-control text-xs text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-orange/30"
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-3 space-y-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleSubmitNegotiation(false)}
                  disabled={!negotiatePrice || Number(negotiatePrice) <= 0}
                  className="w-full rounded-card font-bold"
                >
                  <Handshake className="w-4 h-4" />
                  <span>
                    {canRespondToPendingOffer
                      ? `Send Counter Offer: ₹${formatINR(negotiatePrice)}`
                      : `Propose Offer: ₹${formatINR(negotiatePrice)}`}
                  </span>
                </Button>

                {isBuyer && listingPrice > 0 && !dealPaid && !isListingClosed && (
                  <Button
                    variant="navy"
                    size="sm"
                    disabled={isProcessingPayment}
                    onClick={() => {
                      setShowNegotiationModal(false);
                      void handleVerifiedRazorpayPay({ buyAtOriginalPrice: true });
                    }}
                    className="w-full rounded-card hover:bg-black font-bold"
                  >
                    <CreditCard className="w-4 h-4 text-brand-orange" />
                    <span>Or Pay Original Price Now: ₹{formatINR(listingPrice)}</span>
                  </Button>
                )}
              </div>

            </div>
          </div>
        </div>
      )}

      <DealReceiptModal
        isOpen={showReceiptModal}
        onClose={() => setShowReceiptModal(false)}
        chat={chat}
        onOpenRating={onOpenRatingModal}
        currentUser={currentUser}
        onPayNow={() =>
          handleVerifiedRazorpayPay({
            buyAtOriginalPrice: chat.activeOffer?.status !== "accepted",
          })
        }
        onRedeemPass={(code) => redeemDealPass(chat.id, code)}
        isProcessingPayment={isProcessingPayment}
        paymentError={paymentError}
      />
    </div>
  );
};
