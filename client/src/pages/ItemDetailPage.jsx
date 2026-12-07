import React, { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  MessageSquare,
  ShieldAlert,
  Share2,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Flame,
  Tag,
  Handshake,
  CreditCard,
  X,
  ZoomIn,
  MessageCircle,
} from "lucide-react";
import { StatusBadge, TypeBadge } from "../components/common/Badge";
import { SellerCard } from "../components/item/SellerCard";
import { PickupPassModal } from "../components/store/PickupPassModal";
import { UpiQrPayment } from "../components/common/UpiQrPayment";
import { Button, Card, EmptyState, Skeleton } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";
import { useListings } from "../context/ListingsContext";
import { listingsApi, storeApi } from "../services/api";

export function ItemDetailPage({ onOpenReportModal }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { startChat, makeOffer } = useChat();
  const { listings, deleteListing, updateListingStatus } = useListings();

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isZoomOpen, setIsZoomOpen] = useState(false);
  const [touchStartX, setTouchStartX] = useState(null);
  const [customOfferPrice, setCustomOfferPrice] = useState("");
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [generatedPass, setGeneratedPass] = useState(null);
  const [isGeneratingPass, setIsGeneratingPass] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const cachedListing = listings.find((l) => l.id === id) || null;

  const detailQuery = useQuery({
    queryKey: ["listing", id],
    queryFn: () => listingsApi.getListingById(id),
    enabled: Boolean(id) && !cachedListing,
    retry: 1,
  });

  const listing = cachedListing || detailQuery.data?.listing || null;

  useEffect(() => {
    setActiveImageIndex(0);
  }, [id]);

  if (!listing && detailQuery.isLoading) {
    return (
      <div className="max-w-3xl mx-auto py-4 space-y-4">
        <Skeleton className="h-11 w-32" />
        <Skeleton className="w-full aspect-[16/10] rounded-2xl" />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-24 w-full rounded-2xl" />
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="py-8">
        <EmptyState
          isError={detailQuery.isError}
          title={detailQuery.isError ? "Could not load this listing" : "Listing not found"}
          message={
            detailQuery.isError
              ? detailQuery.error?.message || "Network error while fetching listing details."
              : "This listing may have been removed by its seller."
          }
          actionText={detailQuery.isError ? "Retry" : "Back to Feed"}
          onAction={() => (detailQuery.isError ? detailQuery.refetch() : navigate("/"))}
          secondaryText="Browse Catalog"
          onSecondaryAction={() => navigate("/browse")}
        />
      </div>
    );
  }

  const isOwner = currentUser?.id === listing.userId;
  const isAvailable = listing.status === "Available" || listing.status === "Reserved";
  const originalPrice = Number(listing.price || 0);
  const images =
    listing.images && listing.images.length > 0
      ? listing.images
      : listing.image
      ? [listing.image]
      : ["https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80"];

  const offerPresets = [
    { label: "10% OFF", amount: Math.max(1, Math.round(originalPrice * 0.9)) },
    { label: "15% OFF", amount: Math.max(1, Math.round(originalPrice * 0.85)) },
    { label: "20% OFF", amount: Math.max(1, Math.round(originalPrice * 0.8)) },
  ];

  const handleMessageSeller = async () => {
    const chatId = await startChat(listing.id);
    if (chatId) navigate(`/chats/${chatId}`);
  };

  const handleSendOffer = async (offerAmount) => {
    if (!offerAmount || offerAmount <= 0) return;
    const chatId = await startChat(listing.id);
    if (chatId) {
      await makeOffer(chatId, offerAmount);
      navigate(`/chats/${chatId}`);
    }
  };

  const handleShare = () => {
    const url = window.location.href;
    if (navigator.share) {
      navigator
        .share({
          title: listing.title,
          text: `Check out ${listing.title} on UniMandi Campus Marketplace!`,
          url,
        })
        .catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  const handleGenerateListingPaymentPass = async () => {
    const amount = Number(listing.price || 0);
    const buyerName = currentUser?.name || "Campus Buyer";
    const buyerRoll = currentUser?.rollNo || "STU-CAMPUS";

    setIsGeneratingPass(true);
    try {
      const res = await storeApi.createOrder({
        items: [{ productId: listing.id, quantity: 1 }],
        paymentMethod: "counter_upi",
      });
      setGeneratedPass(
        res.order || {
          id: `listing_ord_${Date.now()}`,
          pickupCode: "PENDING",
          studentName: buyerName,
          studentRoll: buyerRoll,
          items: [{ productId: listing.id, name: listing.title, price: amount, quantity: 1 }],
          totalAmount: amount,
          paymentMethod: "counter_upi",
          status: "pending_payment",
          placedAt: new Date().toISOString(),
        }
      );
      setShowPaymentModal(false);
    } catch {
      setShowPaymentModal(false);
    } finally {
      setIsGeneratingPass(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto pb-28 sm:pb-12 text-left space-y-5 animate-reveal-up">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-3">
        <Button variant="secondary" size="sm" onClick={() => navigate(-1)} aria-label="Go back">
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </Button>

        <div className="flex items-center gap-2">
          <TypeBadge type={listing.type} />
          <a
            href={`https://wa.me/?text=${encodeURIComponent(
              `Check out "${listing.title}" (₹${originalPrice}) on UniMandi: ${window.location.href}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            aria-label="Share on WhatsApp"
          >
            <MessageCircle className="w-4 h-4 text-emerald-600" />
            <span className="hidden sm:inline">WhatsApp</span>
          </a>
          <Button variant="secondary" size="sm" onClick={handleShare} aria-label="Share listing link">
            <Share2 className="w-4 h-4" />
            <span>{copiedLink ? "Copied!" : "Share"}</span>
          </Button>
        </div>
      </div>

      <Card padding="none" className="overflow-hidden">
        {/* Photo Gallery (Swipe + Zoom) */}
        <div className="p-4 sm:p-6 space-y-3 border-b border-slate-100">
          <div
            className="relative aspect-[16/10] w-full rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 select-none"
            onTouchStart={(e) => setTouchStartX(e.touches?.[0]?.clientX ?? null)}
            onTouchEnd={(e) => {
              if (touchStartX === null || images.length <= 1) return;
              const endX = e.changedTouches?.[0]?.clientX ?? touchStartX;
              const delta = endX - touchStartX;
              if (delta > 40) {
                setActiveImageIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1));
              } else if (delta < -40) {
                setActiveImageIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1));
              }
              setTouchStartX(null);
            }}
          >
            <img
              src={images[activeImageIndex] || images[0]}
              alt={listing.title}
              onClick={() => setIsZoomOpen(true)}
              className="w-full h-full object-cover cursor-zoom-in"
            />
            <button
              type="button"
              onClick={() => setIsZoomOpen(true)}
              aria-label="Zoom image"
              className="absolute bottom-3 right-3 min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-[#1B2A47]/75 text-white text-xs font-semibold inline-flex items-center gap-1 backdrop-blur-sm"
            >
              <ZoomIn className="w-4 h-4" />
              <span>Zoom</span>
            </button>

            <div className="absolute top-3 right-3 flex items-center gap-2">
              {listing.isUrgent && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-600 text-white shadow-md">
                  <Flame className="w-3.5 h-3.5 text-amber-300" />
                  Urgent Deal
                </span>
              )}
              <StatusBadge status={listing.status} />
            </div>

            {images.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous image"
                  onClick={() =>
                    setActiveImageIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1))
                  }
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-[#1B2A47]/80 text-white flex items-center justify-center hover:bg-[#1B2A47] transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next image"
                  onClick={() =>
                    setActiveImageIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1))
                  }
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-[#1B2A47]/80 text-white flex items-center justify-center hover:bg-[#1B2A47] transition-colors"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>

          {images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {images.map((img, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`View photo ${idx + 1}`}
                  onClick={() => setActiveImageIndex(idx)}
                  className={`w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
                    activeImageIndex === idx
                      ? "border-[#FF8A2A] scale-105"
                      : "border-slate-200 opacity-70 hover:opacity-100"
                  }`}
                >
                  <img src={img} alt={`${listing.title} thumbnail ${idx + 1}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="p-4 sm:p-6 space-y-6">
          {/* Price & Title */}
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 font-semibold uppercase tracking-wider mb-1">
              <span>{listing.category}</span>
              {listing.subcategory && (
                <>
                  <span>•</span>
                  <span>{listing.subcategory}</span>
                </>
              )}
            </div>

            <div className="flex items-baseline gap-2 mb-2 flex-wrap">
              <span className="font-heading font-black text-3xl text-[#1B2A47]">
                ₹{originalPrice.toLocaleString("en-IN")}
              </span>
              {listing.type === "Rent" && listing.rentDuration && (
                <span className="text-sm text-slate-500 font-medium">
                  /{listing.rentDuration.replace("per ", "")}
                </span>
              )}
              {listing.type === "Sell" && (
                <span className="text-xs text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full font-bold border border-emerald-500/20">
                  Open to Offer
                </span>
              )}
            </div>

            <h1 className="font-heading font-bold text-xl sm:text-2xl text-[#1B2A47] leading-snug">
              {listing.title}
            </h1>
          </div>

          {/* Quick Offer Box */}
          {!isOwner && isAvailable && (
            <div className="p-4 rounded-2xl bg-orange-50/70 border border-[#FF8A2A]/30 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Tag className="w-4 h-4 text-[#FF8A2A]" />
                  <span className="font-heading font-bold text-sm text-[#1B2A47]">
                    Negotiate / Make an Offer
                  </span>
                </div>
                <span className="text-[10px] uppercase font-bold text-[#C25A0A] bg-[#FF8A2A]/15 px-2 py-0.5 rounded-full">
                  Fast Handshake
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {offerPresets.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSendOffer(p.amount)}
                    className="min-h-[48px] p-2 rounded-xl bg-white border border-[#FF8A2A]/35 hover:bg-[#FF8A2A] hover:text-white text-center transition-all group shadow-xs active:scale-95"
                  >
                    <span className="text-[10px] font-bold text-[#C25A0A] group-hover:text-white block">
                      {p.label}
                    </span>
                    <span className="font-heading font-extrabold text-sm text-[#1B2A47] group-hover:text-white">
                      ₹{p.amount}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <div className="relative flex-1">
                  <label htmlFor="custom-offer-input" className="sr-only">
                    Custom offer price in rupees
                  </label>
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 font-bold text-xs">
                    ₹
                  </span>
                  <input
                    id="custom-offer-input"
                    type="number"
                    min="1"
                    placeholder="Enter custom offer price..."
                    value={customOfferPrice}
                    onChange={(e) => setCustomOfferPrice(e.target.value)}
                    className="w-full min-h-[44px] pl-7 pr-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-[#1B2A47]"
                  />
                </div>
                <Button
                  onClick={() => handleSendOffer(Number(customOfferPrice))}
                  disabled={!customOfferPrice || Number(customOfferPrice) <= 0}
                  variant="primary"
                  size="sm"
                >
                  <Handshake className="w-4 h-4" />
                  <span>Send Offer</span>
                </Button>
              </div>
            </div>
          )}

          {/* Specs Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-[#FDFDFB] border border-slate-200 text-xs">
            <div>
              <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider">
                Condition
              </span>
              <span className="font-semibold text-[#1B2A47]">{listing.condition}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider">
                Campus Meetup
              </span>
              <span className="font-semibold text-[#1B2A47] truncate block">
                {listing.location}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider">
                Academic Fit
              </span>
              <span className="font-semibold text-[#1B2A47]">
                {listing.targetBranch || "All Branches"}
              </span>
            </div>
          </div>

          {/* Description */}
          <div>
            <h2 className="font-heading font-bold text-sm text-[#1B2A47] uppercase tracking-wider mb-2">
              Description &amp; Details
            </h2>
            <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">
              {listing.description || "No additional description provided."}
            </p>
          </div>

          <SellerCard seller={listing.seller} />

          {/* Safety Protocol */}
          <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-500/30 text-xs text-emerald-900 space-y-2">
            <div className="flex items-center gap-2 font-bold text-emerald-950">
              <ShieldCheck className="w-4 h-4 text-[#10B981]" />
              <span>UniMandi Verified Handover Protocol</span>
            </div>
            <ul className="space-y-1 text-xs text-emerald-800 list-disc list-inside">
              <li>Meet in verified public campus spots (SAC, Central Library, Department Gate).</li>
              <li>Inspect item condition thoroughly before completing payment.</li>
              <li>Confirm deal in chat to boost your campus trust rating.</li>
            </ul>
          </div>

          {/* Owner Controls */}
          {isOwner && (
            <div className="p-4 rounded-2xl bg-slate-100 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[#1B2A47] uppercase tracking-wider">
                  Manage Your Post Status
                </h3>
                <button
                  type="button"
                  onClick={async () => {
                    if (window.confirm(`Permanently delete "${listing.title}"?`)) {
                      await deleteListing(listing.id);
                      navigate("/mylistings");
                    }
                  }}
                  className="min-h-[36px] text-xs font-bold text-rose-700 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 px-3 py-1 rounded-xl transition-colors"
                >
                  Delete Listing
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {["Available", "Reserved", "Sold", "Rented Out"].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => updateListingStatus(listing.id, st)}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      listing.status === st
                        ? "bg-[#1B2A47] text-white border-[#1B2A47]"
                        : "bg-white hover:bg-slate-200 text-[#1B2A47] border-slate-300"
                    }`}
                  >
                    Mark {st}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Footer ID + Report */}
          <div className="pt-2 flex justify-between items-center text-xs text-slate-500">
            <span>Listing ID: {listing.id}</span>
            {onOpenReportModal && (
              <button
                type="button"
                onClick={() => onOpenReportModal(listing)}
                className="min-h-[44px] px-2 hover:text-rose-600 transition-colors flex items-center gap-1 font-medium"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Report this post</span>
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* Sticky Bottom Action Bar */}
      {!isOwner && (
        <div className="fixed bottom-16 md:bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3">
          <div className="max-w-3xl mx-auto grid grid-cols-3 gap-2.5">
            <Button
              variant="secondary"
              disabled={!isAvailable}
              onClick={() => handleSendOffer(Math.max(1, Math.round(originalPrice * 0.9)))}
              className="w-full"
            >
              <Tag className="w-4 h-4 text-[#FF8A2A]" />
              <span>Offer</span>
            </Button>

            <Button
              variant="primary"
              disabled={!isAvailable}
              onClick={handleMessageSeller}
              className="w-full"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Chat</span>
            </Button>

            <Button
              variant="navy"
              disabled={!isAvailable || isGeneratingPass}
              isLoading={isGeneratingPass}
              onClick={() => setShowPaymentModal(true)}
              className="w-full bg-emerald-600 hover:bg-emerald-700"
            >
              <CreditCard className="w-4 h-4" />
              <span>Pay Counter</span>
            </Button>
          </div>
        </div>
      )}

      {showPaymentModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1B2A47]/65 backdrop-blur-sm p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5 border border-slate-200 shadow-modal">
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
                  UniMandi Checkout
                </p>
                <h3 className="text-base font-heading font-extrabold text-[#1B2A47]">
                  SAC Counter Order
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close checkout"
                onClick={() => setShowPaymentModal(false)}
                className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <UpiQrPayment
              amount={originalPrice}
              description={`UniMandi Purchase - ${listing.title || "Item"}`}
              accentColor="#FF8A2A"
              onPaymentConfirmed={handleGenerateListingPaymentPass}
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

      {isZoomOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Zoomed photo preview"
          className="fixed inset-0 z-[70] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setIsZoomOpen(false)}
        >
          <button
            type="button"
            aria-label="Close zoom view"
            onClick={() => setIsZoomOpen(false)}
            className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={images[activeImageIndex] || images[0]}
            alt={listing.title}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] object-contain rounded-xl"
          />
        </div>
      )}
    </div>
  );
}
