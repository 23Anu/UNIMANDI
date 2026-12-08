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
  UserX
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { QuickReplies } from "./QuickReplies";
import { DealReceiptModal } from "./DealReceiptModal";
import { PickupPassModal } from "../store/PickupPassModal";
import { UpiQrPayment } from "../common/UpiQrPayment";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { useListings } from "../../context/ListingsContext";
import { StatusBadge } from "../common/Badge";
import { storeApi, safetyApi } from "../../services/api";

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
  const [showPickupPassModal, setShowPickupPassModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showMeetupPicker, setShowMeetupPicker] = useState(false);
  const [reportedMsgIds, setReportedMsgIds] = useState({});

  const listingPrice = chat?.listing?.price ? Number(chat.listing.price) : 0;
  const currentProposed = (chat?.activeOffer?.amount != null)
    ? Number(chat.activeOffer.amount)
    : (listingPrice > 0 ? Math.round(listingPrice * 0.9) : 100);

  const [negotiatePrice, setNegotiatePrice] = useState(currentProposed);
  const [offerNote, setOfferNote] = useState("");
  const [isSettingFinal, setIsSettingFinal] = useState(false);
  const [counterPriceInput, setCounterPriceInput] = useState("");
  const [showCounterInput, setShowCounterInput] = useState(false);
  const [counterNote, setCounterNote] = useState("");

  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [hasPaidLocally, setHasPaidLocally] = useState(false);
  const [generatedPass, setGeneratedPass] = useState(null);
  const [isGeneratingPass, setIsGeneratingPass] = useState(false);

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

  const userConfirmed = isBuyer
    ? chat.dealConfirmation?.buyerConfirmed
    : chat.dealConfirmation?.sellerConfirmed;

  const otherConfirmed = isBuyer
    ? chat.dealConfirmation?.sellerConfirmed
    : chat.dealConfirmation?.buyerConfirmed;

  const isBothConfirmed =
    Boolean(chat.dealConfirmation?.buyerConfirmed && chat.dealConfirmation?.sellerConfirmed);

  const finalAgreedAmount =
    chat.finalAmount ||
    (chat.activeOffer?.status === "accepted" && chat.activeOffer?.amount != null
      ? chat.activeOffer.amount
      : null);

  const isOfferExpired = Boolean(
    chat.activeOffer?.status === "expired" ||
      (chat.activeOffer?.expiresAt &&
        new Date(chat.activeOffer.expiresAt).getTime() <= Date.now())
  );

  const handleDummyPayment = () => {
    const finalPrice = Number(finalAgreedAmount || chat.listing?.price || 0);
    if (!window.Razorpay || finalPrice <= 0) {
      // fallback if Razorpay not loaded
      setHasPaidLocally(true);
      setShowReceiptModal(true);
      return;
    }
    setIsProcessingPayment(true);
    const options = {
      key: import.meta.env.VITE_RAZORPAY_KEY_ID || "rzp_test_Tr27LhEzMnzdZm",
      amount: Math.round(finalPrice * 100),
      currency: "INR",
      name: "UniMandi Marketplace",
      description: chat.listing?.title || "Campus Deal Payment",
      prefill: {
        name: currentUser?.name || "Buyer",
        email: currentUser?.email || "",
        contact: currentUser?.phone || "",
      },
      theme: { color: "#FF8A2A" },
      handler: (response) => {
        setIsProcessingPayment(false);
        setHasPaidLocally(true);
        setShowReceiptModal(true);
      },
      modal: {
        ondismiss: () => setIsProcessingPayment(false),
      },
    };
    const rzp = new window.Razorpay(options);
    rzp.on("payment.failed", (resp) => {
      alert(`Payment failed: ${resp.error.description}`);
      setIsProcessingPayment(false);
    });
    rzp.open();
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
    sendMessage(chat.id, `📍 Suggested campus meetup point: ${spot}. Let me know if that works!`);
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
    const res = await makeOffer(chat.id, Number(negotiatePrice), offerNote, asFinal);
    if (res?.ok !== false) {
      setShowNegotiationModal(false);
      setOfferNote("");
    }
  };

  const handleDirectLockDeal = () => {
    const targetPrice = finalAgreedAmount || chat.activeOffer?.amount || chat.listing?.price || 0;
    confirmDeal(chat.id, targetPrice);
  };

  const handleToggleReserved = () => {
    if (chat.listing) {
      const nextStatus = chat.listing.status === "Reserved" ? "Available" : "Reserved";
      updateListingStatus(chat.listing.id, nextStatus);
    }
  };

  const handleGenerateSACPaymentPass = async () => {
    if (!chat || !finalAgreedAmount) return;

    const amount = Number(finalAgreedAmount || chat.listing?.price || 0);
    const buyerName = currentUser?.name || "Campus Student";
    const buyerRoll = currentUser?.rollNo || `STU-${Math.floor(1000 + Math.random() * 9000)}`;

    setIsGeneratingPass(true);

    try {
      const orderPayload = {
        studentId: currentUser?.id || "guest",
        studentName: buyerName,
        studentRoll: buyerRoll,
        studentBranch: currentUser?.branch || "Campus Deal",
        items: [
          {
            productId: chat.listingId,
            name: chat.listing?.title || "Campus Item",
            price: amount,
            quantity: 1,
            category: chat.listing?.category || "Campus Deal",
          },
        ],
        totalAmount: amount,
        paymentMethod: "UPI QR",
        paymentId: `deal_${Date.now()}`,
      };

      const res = await storeApi.createOrder(orderPayload);
      const generated = res.order;
      setGeneratedPass(generated);
      setShowReceiptModal(true);
      setShowPaymentModal(false);
    } catch (err) {
      const fallback = {
        id: `deal_ord_${Date.now()}`,
        pickupCode: `UM-${Math.floor(100000 + Math.random() * 900000)}`,
        studentId: currentUser?.id || "guest",
        studentName: buyerName,
        studentRoll: buyerRoll,
        studentBranch: currentUser?.branch || "Campus Deal",
        items: [
          {
            productId: chat.listingId,
            name: chat.listing?.title || "Campus Item",
            price: amount,
            quantity: 1,
            category: chat.listing?.category || "Campus Deal",
          },
        ],
        totalAmount: amount,
        paymentMethod: "UPI QR",
        status: "Ready for Pickup",
        placedAt: new Date().toISOString(),
        pickupSlot: "Today, Counter Pickup (SAC Counter #2)",
        pickupLocation: "UniMandi SAC Counter #2",
        qrDataPayload: `UNIMANDI-DEAL-${Date.now()}-${currentUser?.id || "guest"}`,
      };
      setGeneratedPass(fallback);
      setShowReceiptModal(true);
      setShowPaymentModal(false);
    } finally {
      setIsGeneratingPass(false);
    }
  };

  const handlePaymentConfirmed = async ({ paymentId, method, upiId }) => {
    if (!finalAgreedAmount) return;
    await handleGenerateSACPaymentPass();
  };

  // Calculate discount specs
  const numNegotiatePrice = Number(negotiatePrice) || 0;
  const discountAmount = listingPrice > numNegotiatePrice ? listingPrice - numNegotiatePrice : 0;
  const discountPercent = listingPrice > 0 ? Math.round((discountAmount / listingPrice) * 100) : 0;

  return (
    <div className="flex flex-col h-full bg-[#FAFBFD] text-left min-w-0 overflow-hidden relative">

      {/* 1. TOP HEADER: Peer Profile + Listing Info & Negotiate Trigger */}
      <div className="px-4 py-3 border-b border-slate-200 bg-white flex items-center justify-between shrink-0 gap-3 shadow-2xs">
        {/* Left: Peer Identity */}
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              onClick={onBack}
              className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 hover:text-[#1B2A47] md:hidden shrink-0"
              title="Back to conversations"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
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
              <h3 className="font-display font-bold text-sm text-[#1B2A47] truncate">
                {chat.otherUser?.name || "Campus Student"}
              </h3>
              {chat.otherUser?.isVerified && (
                <ShieldCheck className="w-3.5 h-3.5 text-[#10B981] shrink-0" title="Verified Campus Student" />
              )}
            </div>
            <p className="text-[11px] text-slate-500 font-medium truncate">
              {chat.otherUser?.branch || "Campus Engineering"} • {isBuyer ? "Seller" : "Buyer"}
            </p>
          </div>
        </div>

        {/* Right: Item Miniature Preview & Price Negotiation Button */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-slate-50 rounded-xl border border-slate-200 text-xs">
            <span className="font-semibold text-slate-700 truncate max-w-[110px] lg:max-w-[160px]">
              {chat.listing?.title || "Campus Item"}
            </span>
            <span className="font-extrabold text-[#1B2A47] bg-white px-2 py-0.5 rounded-md border border-slate-200">
              ₹{formatINR(chat.listing?.price)}
            </span>
          </div>

          {/* Negotiate / Change Price Trigger (Available for both Buyer and Seller) */}
          {!isBothConfirmed && (
            <button
              onClick={() => setShowNegotiationModal(true)}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#FF8A2A] to-[#E57416] hover:brightness-105 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-xs shrink-0 active:scale-95"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Negotiate / Set Price</span>
              <span className="sm:hidden">Price</span>
            </button>
          )}

          {otherUserId && (
            <button
              type="button"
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
              className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1 shrink-0"
            >
              <UserX className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Block</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. DYNAMIC DEAL FINALIZATION RIBBON */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs shrink-0 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="font-bold text-slate-400 uppercase text-[10px] tracking-wider">Status:</span>
          <StatusBadge status={chat.listing?.status || "Available"} />

          {/* Final Agreed Price display */}
          {finalAgreedAmount != null ? (
            <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-500/40 text-emerald-800 font-bold text-xs animate-reveal-up">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Agreed Deal: ₹{formatINR(finalAgreedAmount)}</span>
            </div>
          ) : (chat.activeOffer?.status === "pending" && chat.activeOffer?.amount != null) ? (
            <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-orange-50 border border-orange-400/40 text-orange-800 font-bold text-xs">
              <Handshake className="w-3.5 h-3.5 text-[#FF8A2A]" />
              <span>Pending Offer: ₹{formatINR(chat.activeOffer.amount)}</span>
            </div>
          ) : null}

          {/* Location meetup pill */}
          <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-slate-500 bg-white px-2 py-0.5 rounded-md border border-slate-200">
            <MapPin className="w-3 h-3 text-slate-400" />
            <span className="truncate max-w-[130px]">{chat.listing?.location || "Campus Quad"}</span>
          </span>
        </div>

        {/* Action Controls on the Right */}
        <div className="flex items-center gap-2 shrink-0">
          {isSeller && !isBothConfirmed && (
            <button
              onClick={handleToggleReserved}
              className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-white hover:bg-slate-100 text-[#1B2A47] border border-slate-200 transition-colors"
            >
              {chat.listing?.status === "Reserved" ? "Unreserve" : "Reserve Post"}
            </button>
          )}

          {/* Two-Sided Deal Locking Button */}
          {!isBothConfirmed ? (
            <button
              onClick={handleDirectLockDeal}
              disabled={userConfirmed}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-xs ${userConfirmed
                ? "bg-emerald-50 text-emerald-700 border border-emerald-500/40 cursor-default"
                : "bg-[#1B2A47] hover:bg-black text-white hover:scale-102 active:scale-95"
                }`}
            >
              {userConfirmed ? (
                <>
                  <Clock className="w-3.5 h-3.5 text-emerald-600 animate-spin" />
                  <span>Waiting for {chat.otherUser?.name?.split(" ")[0] || "peer"} to confirm</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    Lock Deal {finalAgreedAmount ? `at ₹${finalAgreedAmount}` : "Complete"}
                  </span>
                </>
              )}
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              {/* Dummy Payment Test Step */}
              {isBuyer ? (
                chat.dealConfirmation?.isPaid || hasPaidLocally ? (
                  <button
                    onClick={() => setShowReceiptModal(true)}
                    className="px-3 py-1 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1.5 transition-all shadow-2xs"
                  >
                    <FileCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>View Campus Pass</span>
                  </button>
                ) : (
                  <div className="flex flex-col gap-1">
                    <button
                      onClick={() => setShowPaymentModal(true)}
                      disabled={isProcessingPayment || isGeneratingPass}
                      className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-[#FF8A2A] hover:bg-[#E57416] text-white flex items-center gap-1 shadow-md transition-all active:scale-95 disabled:opacity-75"
                    >
                      {isProcessingPayment || isGeneratingPass ? (
                        <Clock className="w-3 h-3 animate-spin" />
                      ) : (
                        <DollarSign className="w-3 h-3" />
                      )}
                      <span>{isGeneratingPass ? "Generating QR Pass..." : `💳 SAC Pay ₹${finalAgreedAmount || chat.listing?.price}`}</span>
                    </button>
                    <button
                      onClick={() => setShowPaymentModal(true)}
                      disabled={isProcessingPayment || isGeneratingPass}
                      className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1 shadow-xs transition-all active:scale-95 disabled:opacity-75"
                    >
                      📱 UPI QR at SAC Counter
                    </button>
                  </div>
                )
              ) : (
                <button
                  onClick={() => setShowReceiptModal(true)}
                  className="px-3 py-1 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1.5 transition-all shadow-2xs"
                >
                  <FileCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Deal Receipt</span>
                </button>
              )}

              <button
                onClick={() =>
                  onOpenRatingModal({
                    listingId: chat.listingId,
                    targetUserId: chat.otherUser?.id,
                    targetUserName: chat.otherUser?.name,
                  })
                }
                className="px-3 py-1 rounded-xl text-xs font-bold bg-[#1B2A47] hover:bg-black text-white flex items-center gap-1.5 shadow-xs transition-all"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>Rate Deal</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2A. DEAL STAGE BAR + PINNED OFFER CARD */}
      <div className="px-4 py-2 bg-white border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="flex items-center gap-2 font-semibold text-[#1B2A47]">
          <span
            className={`px-2 py-0.5 rounded-full font-bold ${
              isBothConfirmed
                ? "bg-emerald-100 text-emerald-800"
                : userConfirmed || otherConfirmed
                ? "bg-amber-100 text-amber-800"
                : "bg-slate-100 text-[#1B2A47]"
            }`}
          >
            {isBothConfirmed
              ? "Deal Completed"
              : userConfirmed || otherConfirmed
              ? "Waiting Confirmation"
              : "Negotiating"}
          </span>
          {chat.activeOffer?.amount != null && (
            <span className="text-slate-600">
              Pinned Offer:{" "}
              <strong className="text-[#1B2A47]">₹{formatINR(chat.activeOffer.amount)}</strong>{" "}
              ({chat.activeOffer.status || "pending"})
            </span>
          )}
        </div>

        {isSeller && !isMe && chat.activeOffer?.status === "pending" && !isOfferExpired && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => respondToOffer(chat.id, "accept")}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() => respondToOffer(chat.id, "decline")}
              className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold border border-rose-200"
            >
              Decline
            </button>
          </div>
        )}
      </div>

      {/* 2B. RECONNECT + CAMPUS SAFETY + ERROR BANNERS */}
      {connectionStatus !== "connected" && (
        <div className="px-4 py-1.5 bg-amber-50 border-b border-amber-200 text-amber-900 text-[11px] font-semibold flex items-center justify-between gap-2 shrink-0">
          <span className="flex items-center gap-1.5">
            <WifiOff className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>
              {connectionStatus === "disconnected"
                ? "Offline — messages are queued and will sync when you reconnect."
                : "Reconnecting... syncing missed messages"}
            </span>
          </span>
          {outboxCount > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-amber-200/70 text-[10px] font-bold">
              {outboxCount} queued
            </span>
          )}
        </div>
      )}

      <div className="px-4 py-1.5 bg-slate-100/90 border-b border-slate-200/80 text-slate-700 text-[11px] font-medium flex items-center gap-1.5 shrink-0">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>Meet in public campus places. Never pay in advance outside the app.</span>
      </div>

      {chatError && (
        <div className="px-4 py-2 bg-rose-50 border-b border-rose-200 text-rose-800 text-[11px] font-semibold flex items-center justify-between gap-2 shrink-0">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            <span>{chatError}</span>
          </span>
          <button
            type="button"
            onClick={clearChatError}
            className="text-rose-600 hover:text-rose-900 p-0.5 rounded"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3. MESSAGES SCROLL CANVAS */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 min-w-0">
        {chat.messages.map((msg, index) => {
          const isMe = msg.senderId === currentUser.id;
          const isSystem = msg.senderId === "system";
          const isOffer = msg.type === "offer";

          if (isSystem) {
            const isCompletedSystem = msg.text.includes("Deal Sealed") || msg.text.includes("Deal Complete") || msg.text.includes("Ratings unlocked");
            return (
              <div
                key={msg.id || index}
                className={`py-2.5 px-4 rounded-2xl text-center my-3 max-w-lg mx-auto shadow-2xs animate-reveal-up ${isCompletedSystem
                  ? "bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 border border-emerald-500/40 text-emerald-900"
                  : "bg-slate-200/80 border border-slate-300/60 text-[#1B2A47]"
                  }`}
              >
                {isCompletedSystem && (
                  <div className="flex items-center justify-center gap-1.5 text-base mb-1">
                    <span>🎉</span>
                    <span>🤝</span>
                    <span>✨</span>
                  </div>
                )}
                <p className="text-xs font-semibold leading-relaxed">{msg.text}</p>
                {isCompletedSystem && (
                  <button
                    onClick={() => setShowReceiptModal(true)}
                    className="mt-2 inline-flex items-center gap-1 px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-bold shadow-xs transition-all"
                  >
                    <FileCheck className="w-3 h-3" />
                    <span>View Handshake Receipt Pass</span>
                  </button>
                )}
                <span className="text-[10px] text-slate-400 mt-1 block font-medium">
                  {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            );
          }

          if (isOffer) {
            const isOfferAccepted = chat.activeOffer?.status === "accepted" && chat.activeOffer?.amount === msg.offerAmount;
            const isOfferDeclined = chat.activeOffer?.status === "declined" && chat.activeOffer?.amount === msg.offerAmount;

            return (
              <div
                key={msg.id || index}
                className={`my-3 p-4 sm:p-5 rounded-3xl border shadow-sm transition-all animate-bubble-in max-w-[90%] sm:max-w-[75%] ${isMe
                  ? "bg-gradient-to-br from-orange-50/90 to-amber-50/60 border-[#FF8A2A]/30 ml-auto"
                  : "bg-white border-slate-200 mr-auto hover:border-slate-300"
                  }`}
              >
                {/* Offer Header */}
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 mb-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1B2A47]">
                    <div className="w-7 h-7 rounded-full bg-[#FF8A2A] text-white flex items-center justify-center shadow-xs">
                      <Handshake className="w-4 h-4" />
                    </div>
                    <span>{isMe ? "You sent a price proposal:" : `${chat.otherUser?.name || "Peer"} proposed:`}</span>
                  </div>

                  {msg.isFinalPrice && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      Final Price Request
                    </span>
                  )}
                </div>

                {/* Amount display */}
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <span className="font-display font-black text-2xl sm:text-3xl text-[#1B2A47] tracking-tight">
                    ₹{formatINR(msg.offerAmount)}
                  </span>
                  {chat.listing?.price != null && (
                    <span className="text-xs text-slate-400 line-through">
                      ₹{formatINR(chat.listing.price)} listed
                    </span>
                  )}
                  {chat.listing?.price && msg.offerAmount && Number(msg.offerAmount) < Number(chat.listing.price) && (
                    <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-500/20">
                      {Math.round((1 - Number(msg.offerAmount) / Number(chat.listing.price)) * 100)}% OFF (Saved ₹{formatINR(Number(chat.listing.price) - Number(msg.offerAmount))})
                    </span>
                  )}
                </div>

                {/* Note */}
                {msg.note && (
                  <p className="mt-2 text-xs text-slate-600 bg-white/80 p-2 rounded-xl border border-slate-200/70 italic">
                    "{msg.note}"
                  </p>
                )}

                {/* Seller Action Buttons when offer is pending & unexpired */}
                {isSeller && !isMe && chat.activeOffer?.status === "pending" && !isOfferExpired && (
                  <div className="pt-3 mt-3 border-t border-slate-200/80 space-y-2 animate-reveal-up">
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => respondToOffer(chat.id, "accept")}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-all hover:-translate-y-0.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Accept ₹{formatINR(msg.offerAmount)} (Lock Agreed Price)</span>
                      </button>

                      <button
                        onClick={() => {
                          setNegotiatePrice(msg.offerAmount);
                          setShowNegotiationModal(true);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-[#1B2A47] font-semibold text-xs flex items-center gap-1 border border-slate-200 transition-all hover:-translate-y-0.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Counter / Adjust Price</span>
                      </button>

                      <button
                        onClick={() => respondToOffer(chat.id, "decline")}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 active:scale-95 text-rose-600 font-semibold text-xs flex items-center gap-1 border border-rose-200 transition-all"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Decline</span>
                      </button>
                    </div>
                  </div>
                )}

                {chat.activeOffer?.amount === msg.offerAmount && isOfferExpired && !isOfferAccepted && (
                  <div className="mt-2 pt-2 border-t border-slate-200/70 flex items-center gap-1.5 text-[11px] font-semibold text-amber-700">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Offer expired after 24h — send a fresh offer to continue.</span>
                  </div>
                )}

                {/* If already accepted */}
                {isOfferAccepted && (
                  <div className="mt-2 pt-2 border-t border-slate-200/70 flex items-center justify-between text-xs font-bold text-emerald-700">
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Agreed at ₹{formatINR(msg.offerAmount)}</span>
                    </span>
                    {!isBothConfirmed && !userConfirmed && (
                      <button
                        onClick={handleDirectLockDeal}
                        className="px-3 py-1 rounded-xl bg-[#1B2A47] hover:bg-black text-white text-[11px] font-bold shadow-xs transition-all"
                      >
                        Lock Deal Now
                      </button>
                    )}
                  </div>
                )}

                <span className="text-[10px] text-slate-400 mt-2 block font-medium">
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
                className={`max-w-[85%] sm:max-w-[72%] px-4 py-2.5 rounded-2xl text-xs sm:text-sm leading-relaxed transition-all hover:shadow-sm ${isMe
                  ? "bg-[#1B2A47] text-white rounded-br-sm shadow-xs"
                  : "bg-white text-[#1B2A47] rounded-bl-sm border border-slate-200/90 shadow-2xs"
                  }`}
              >
                {msg.text}
              </div>
              <div className="flex items-center gap-1.5 px-1 mt-0.5">
                <span className="text-[10px] text-slate-400 font-medium">
                  {new Date(msg.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
                {isMe ? (
                  msg.status === "sending" ? (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400" title="Queued / Sending">
                      <Clock className="w-3 h-3" />
                    </span>
                  ) : msg.status === "read" || msg.readAt ? (
                    <span className="inline-flex items-center" title="Read">
                      <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
                    </span>
                  ) : msg.status === "delivered" ? (
                    <span className="inline-flex items-center" title="Delivered">
                      <CheckCheck className="w-3.5 h-3.5 text-slate-400" />
                    </span>
                  ) : (
                    <span className="inline-flex items-center" title="Sent">
                      <Check className="w-3 h-3 text-slate-400" />
                    </span>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => handleReportMessage(msg)}
                    disabled={Boolean(reportedMsgIds[msg.id])}
                    className={`inline-flex items-center gap-0.5 text-[10px] font-medium transition-colors ${
                      reportedMsgIds[msg.id]
                        ? "text-rose-500 cursor-default"
                        : "text-slate-400 hover:text-rose-600"
                    }`}
                    title="Report suspicious message"
                  >
                    <Flag className="w-2.5 h-2.5" />
                    <span>{reportedMsgIds[msg.id] ? "Reported" : "Report"}</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {/* Typing indicator */}
        {(isTyping || remoteTypingUser) && (
          <div className="flex items-center gap-2 text-xs text-slate-400 animate-reveal-up py-1">
            <div className="px-3.5 py-2 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center gap-1.5">
              <span className="w-2 h-2 bg-[#FF8A2A] rounded-full animate-bounce" />
              <span className="w-2 h-2 bg-[#FF8A2A] rounded-full animate-bounce [animation-delay:0.2s]" />
              <span className="w-2 h-2 bg-[#FF8A2A] rounded-full animate-bounce [animation-delay:0.4s]" />
              <span className="text-[11px] font-medium text-slate-600 ml-1.5">
                {remoteTypingUser || chat.otherUser?.name || "Student"} is typing...
              </span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* 4. CAMPUS MEETUP PICKER + QUICK REPLIES BAR */}
      {showMeetupPicker && (
        <div className="px-3 sm:px-4 py-2 bg-orange-50/80 border-t border-orange-200/70 flex flex-wrap items-center gap-1.5 shrink-0">
          <span className="text-[10px] font-bold text-[#1B2A47] flex items-center gap-1 mr-1">
            <MapPin className="w-3 h-3 text-[#FF8A2A]" />
            Pick Safe Meetup Spot:
          </span>
          {CAMPUS_MEETUP_SPOTS.map((spot) => (
            <button
              key={spot}
              type="button"
              onClick={() => handleSelectMeetupSpot(spot)}
              className="px-2.5 py-1 rounded-full bg-white hover:bg-[#FF8A2A] hover:text-white text-[#1B2A47] text-[11px] font-semibold border border-orange-200 transition-colors"
            >
              {spot}
            </button>
          ))}
        </div>
      )}
      <QuickReplies onSelectPrompt={handlePromptSelect} />

      {/* 5. BOTTOM MESSAGE DOCK */}
      <form
        onSubmit={handleSend}
        className="p-3 sm:p-4 border-t border-slate-200 bg-white flex items-center gap-2 shrink-0"
      >
        <button
          type="button"
          onClick={() => setShowNegotiationModal(true)}
          className="p-2.5 rounded-2xl bg-orange-50 hover:bg-orange-100 text-[#FF8A2A] border border-orange-200 flex items-center justify-center transition-all shrink-0 active:scale-95"
          title="Open Price Negotiation & Set Final Amount"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setShowMeetupPicker((v) => !v)}
          className={`p-2.5 rounded-2xl border flex items-center justify-center transition-all shrink-0 active:scale-95 ${
            showMeetupPicker
              ? "bg-[#1B2A47] text-white border-[#1B2A47]"
              : "bg-slate-100 hover:bg-slate-200 text-[#1B2A47] border-slate-200"
          }`}
          title="Suggest Safe Campus Meetup Spot"
        >
          <MapPin className="w-4 h-4" />
        </button>

        <input
          type="text"
          value={inputMessage}
          onChange={(e) => setInputMessage(e.target.value)}
          placeholder="Type campus message (cash on meetup)..."
          className="flex-1 px-4 py-3 bg-slate-100/90 border border-slate-200 rounded-2xl text-xs sm:text-sm text-[#1B2A47] placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FF8A2A]/30 transition-all focus:bg-white"
        />

        <button
          type="submit"
          disabled={!inputMessage.trim()}
          className={`w-11 h-11 rounded-2xl transition-all flex items-center justify-center shrink-0 shadow-sm ${inputMessage.trim()
            ? "bg-[#FF8A2A] hover:bg-[#E57416] text-white hover:scale-105 active:scale-95"
            : "bg-slate-200 text-slate-400 cursor-not-allowed opacity-50"
            }`}
          title="Send Message"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>


      {/* 6. ADVANCED PRICE NEGOTIATION & FINAL DEAL MODAL */}
      {showNegotiationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-sm animate-reveal-up">
          <div className="bg-white rounded-3xl p-5 sm:p-6 max-w-md w-full border border-slate-200 shadow-modal text-left space-y-4 max-h-[92vh] overflow-y-auto">

            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-orange-100 text-[#FF8A2A] flex items-center justify-center font-bold">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-base text-[#1B2A47]">
                    Price Negotiation & Final Amount
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    {isBuyer ? "Propose your offer to seller" : "Set asking price or special discount"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowNegotiationModal(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-[#1B2A47]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Item Price Card */}
            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between text-xs">
              <div className="min-w-0 pr-2">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Listing Item</span>
                <p className="font-bold text-[#1B2A47] truncate">{chat.listing?.title}</p>
                <p className="text-slate-500 text-[11px]">{chat.listing?.location}</p>
              </div>
              <div className="text-right shrink-0">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Original Price</span>
                <span className="font-extrabold text-sm text-slate-700 bg-white px-2 py-0.5 rounded-lg border border-slate-200 inline-block">
                  ₹{formatINR(listingPrice)}
                </span>
              </div>
            </div>

            {/* Live Amount Box & Step Steppers */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="block font-bold uppercase text-slate-500 text-[11px]">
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
                <button
                  type="button"
                  onClick={() => setNegotiatePrice((prev) => Math.max(10, Number(prev || 0) - 50))}
                  className="w-10 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#1B2A47] font-extrabold text-sm flex items-center justify-center transition-all border border-slate-200"
                  title="Minus ₹50"
                >
                  -50
                </button>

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
                    className="w-full pl-8 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xl font-black text-[#1B2A47] focus:ring-2 focus:ring-[#FF8A2A]/30 focus:bg-white"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setNegotiatePrice((prev) => Number(prev || 0) + 50)}
                  className="w-10 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#1B2A47] font-extrabold text-sm flex items-center justify-center transition-all border border-slate-200"
                  title="Plus ₹50"
                >
                  +50
                </button>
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
                  className="w-full accent-[#FF8A2A] cursor-pointer h-2 bg-slate-200 rounded-lg"
                />
                <div className="flex justify-between text-[10px] font-bold text-slate-400 px-0.5">
                  <span>Min: ₹{formatINR(Math.round(listingPrice * 0.3))}</span>
                  <span>Listed: ₹{formatINR(listingPrice)}</span>
                  <span>Max: ₹{formatINR(Math.round(listingPrice * 1.1))}</span>
                </div>
              </div>

              {/* Quick Discount Percentage Chips */}
              <div className="space-y-1 pt-1">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                  Quick Price Shortcuts
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {[0.95, 0.9, 0.85, 0.8].map((pct) => {
                    const val = Math.round(listingPrice * pct);
                    const isCurrent = Number(negotiatePrice) === val;
                    return (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setNegotiatePrice(val)}
                        className={`py-1.5 px-1 rounded-xl text-[11px] font-bold transition-all border ${isCurrent
                          ? "bg-[#FF8A2A] text-white border-[#FF8A2A] shadow-2xs"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200"
                          }`}
                      >
                        ₹{formatINR(val)} ({Math.round((1 - pct) * 100)}% off)
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Note for Meetup/Handoff */}
              <div className="pt-1">
                <label className="block font-bold uppercase text-slate-400 text-[10px] mb-1">
                  Optional Note (Pickup spot or timing)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Can meet at SAC Canteen at 6 PM with cash"
                  value={offerNote}
                  onChange={(e) => setOfferNote(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-[#1B2A47] focus:outline-none focus:ring-2 focus:ring-[#FF8A2A]/30"
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-3 space-y-2">
                <button
                  type="button"
                  onClick={() => handleSubmitNegotiation(false)}
                  disabled={!negotiatePrice || Number(negotiatePrice) <= 0}
                  className="w-full py-3 rounded-2xl bg-[#FF8A2A] hover:bg-[#E57416] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95 disabled:opacity-50"
                >
                  <Handshake className="w-4 h-4" />
                  <span>Propose Offer: ₹{formatINR(negotiatePrice)}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleSubmitNegotiation(true);
                  }}
                  disabled={!negotiatePrice || Number(negotiatePrice) <= 0}
                  className="w-full py-2.5 rounded-2xl bg-[#1B2A47] hover:bg-black text-white font-bold text-xs flex items-center justify-center gap-2 transition-all border border-slate-300 shadow-2xs active:scale-95 disabled:opacity-50"
                >
                  <Lock className="w-4 h-4 text-amber-400" />
                  <span>Set as Final Agreed Price & Request Deal Lock</span>
                </button>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* 7. DIGITAL DEAL RECEIPT PASS MODAL */}
      <DealReceiptModal
        isOpen={showReceiptModal}
        onClose={() => setShowReceiptModal(false)}
        chat={chat}
        onOpenRating={onOpenRatingModal}
        currentUser={currentUser}
      />

      {/* 8. PICKUP PASS / UPI QR PAYMENT MODAL (SAC Store Flow) */}
      {showPickupPassModal && (
        <PickupPassModal
          isOpen={showPickupPassModal}
          onClose={() => setShowPickupPassModal(false)}
          chat={chat}
          currentUser={currentUser}
          onOpenRating={onOpenRatingModal}
        />
      )}

      {/* 9. SAC PAYMENT QR PASS MODAL */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-4 border border-slate-200 shadow-modal">
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">UniMandi SAC Checkout</p>
                <h3 className="text-base font-display font-extrabold text-[#1B2A47]">Pay & Generate QR Pickup Pass</h3>
              </div>
              <button onClick={() => setShowPaymentModal(false)} className="p-2 rounded-full hover:bg-slate-100 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 mb-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Amount due</span>
                <span className="font-black text-[#1B2A47]">₹{formatINR(finalAgreedAmount || chat.listing?.price || 0)}</span>
              </div>
              <div className="mt-2 text-[11px] text-slate-500">Safely pay through the official UniMandi SAC store flow and collect your QR verification pass at the counter.</div>
            </div>

            <UpiQrPayment
              amount={Number(finalAgreedAmount || chat.listing?.price || 0)}
              description={`UniMandi Campus Deal - ${chat.listing?.title || "Item"}`}
              accentColor="#FF8A2A"
              onPaymentConfirmed={async (payment) => {
                await handleGenerateSACPaymentPass();
              }}
              onCancel={() => setShowPaymentModal(false)}
            />
          </div>
        </div>
      )}

      {generatedPass && (
        <PickupPassModal
          isOpen={Boolean(generatedPass)}
          onClose={() => setGeneratedPass(null)}
          order={generatedPass}
        />
      )}

      <DealReceiptModal
        isOpen={showReceiptModal}
        onClose={() => setShowReceiptModal(false)}
        chat={chat}
        onOpenRating={onOpenRatingModal}
        currentUser={currentUser}
      />
    </div>
  );
};
