import React, { useState } from "react";
import {
  MapPin,
  Star,
  ShieldCheck,
  Sparkles,
  Flame,
  Heart,
  Clock,
  CreditCard,
  X,
} from "lucide-react";
import { StatusBadge, TypeBadge } from "../common/Badge";
import { useAuth } from "../../context/AuthContext";
import { useListings } from "../../context/ListingsContext";
import { UpiQrPayment } from "../common/UpiQrPayment";
import { PickupPassModal } from "../store/PickupPassModal";
import { storeApi } from "../../services/api";
import { getOptimizedImageUrl } from "../../utils/imageUrl";

const formatRelativeTime = (isoDate) => {
  if (!isoDate) return "Recently";
  const diffMs = Date.now() - new Date(isoDate).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return "Just now";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
};

const DEFAULT_THUMB =
  "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80";

export const ListingCard = ({ listing, onSelectListing }) => {
  const { currentUser } = useAuth();
  const { toggleWishlist, isItemSaved } = useListings();
  const [justHearted, setJustHearted] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [generatedPass, setGeneratedPass] = useState(null);
  const [isGeneratingPass, setIsGeneratingPass] = useState(false);

  const isSaved = isItemSaved(listing.id);
  const rawThumbUrl = (listing.images && listing.images[0]) || listing.image || DEFAULT_THUMB;
  const thumbUrl = getOptimizedImageUrl(rawThumbUrl, { width: 640, quality: 80 });

  const isBranchMatch =
    currentUser &&
    listing.targetBranch === currentUser.branch &&
    listing.targetBranch !== "All Branches";

  const handleHeartClick = (e) => {
    e.stopPropagation();
    toggleWishlist(listing.id);
    setJustHearted(true);
    setTimeout(() => setJustHearted(false), 500);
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
          id: `feed_ord_${Date.now()}`,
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

  const handlePayNow = (e) => {
    e.stopPropagation();
    setShowPaymentModal(true);
  };

  return (
    <>
      <article
        onClick={() => onSelectListing(listing)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelectListing(listing);
          }
        }}
        className={`listing-card group cursor-pointer text-left h-full flex flex-col justify-between transition-all duration-200 relative ${
          listing.isFeatured
            ? "ring-2 ring-[#FF8A2A]/35 shadow-card hover:shadow-card-hover"
            : "hover:shadow-card-hover"
        }`}
      >
        <div>
          {/* Big Photo */}
          <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 rounded-t-2xl">
            <img
              src={thumbUrl}
              alt={listing.title}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
            />

            {/* Top Left Rent/Sell & Priority Tags */}
            <div className="absolute top-2.5 left-2.5 flex flex-col items-start gap-1 z-10">
              <div className="flex items-center gap-1.5 flex-wrap">
                <TypeBadge type={listing.type} />
                {listing.isUrgent && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-600 text-white shadow-sm">
                    <Flame className="w-3 h-3 text-amber-300" />
                    Urgent
                  </span>
                )}
              </div>
              {isBranchMatch && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#1B2A47]/90 text-[#FF8A2A] backdrop-blur-sm">
                  <Sparkles className="w-2.5 h-2.5" />
                  Your Branch
                </span>
              )}
            </div>

            {/* Top Right: 44px Save/Heart Button + Status */}
            <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5">
              <StatusBadge status={listing.status} />
              <button
                type="button"
                onClick={handleHeartClick}
                aria-label={isSaved ? "Remove from saved items" : "Save item to wishlist"}
                aria-pressed={isSaved}
                className={`min-w-[44px] min-h-[44px] rounded-full backdrop-blur-md transition-all duration-200 shadow-sm flex items-center justify-center ${
                  isSaved
                    ? "bg-white text-rose-600 ring-2 ring-rose-500/20"
                    : "bg-[#1B2A47]/55 text-white hover:bg-[#1B2A47]/80 hover:text-rose-300"
                } ${justHearted ? "heart-pop" : ""}`}
                title={isSaved ? "Remove from saved" : "Save to wishlist"}
              >
                <Heart className={`w-4 h-4 ${isSaved ? "fill-rose-600 stroke-rose-600" : ""}`} />
              </button>
            </div>
          </div>

          {/* Card Body */}
          <div className="p-4 space-y-2">
            {/* Condition & Relative Time */}
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[#1B2A47] font-semibold border border-slate-200">
                {listing.condition || "Good"}
              </span>
              <span className="inline-flex items-center gap-1 text-slate-500 shrink-0">
                <Clock className="w-3 h-3" />
                {formatRelativeTime(listing.createdAt)}
              </span>
            </div>

            {/* Title */}
            <h3 className="font-heading font-bold text-base text-[#1B2A47] line-clamp-2 leading-snug group-hover:text-[#FF8A2A] transition-colors">
              {listing.title}
            </h3>

            {/* Bold Price */}
            <div className="flex items-center justify-between pt-0.5">
              <div className="flex items-baseline gap-1">
                <span className="font-heading font-black text-xl text-[#1B2A47] tracking-tight">
                  ₹{listing.price != null ? Number(listing.price).toLocaleString("en-IN") : "0"}
                </span>
                {listing.type === "Rent" && listing.rentDuration && (
                  <span className="text-xs text-slate-500 font-medium">
                    /{listing.rentDuration.replace("per ", "")}
                  </span>
                )}
              </div>

              {listing.type === "Sell" && (
                <span className="text-[10px] text-[#C25A0A] bg-orange-50 font-bold px-2 py-0.5 rounded-md border border-[#FF8A2A]/25">
                  Offers Open
                </span>
              )}
            </div>

            {/* Meetup Spot */}
            <div className="flex items-center gap-1 text-xs text-slate-600 truncate font-medium">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{listing.location || "Campus Hub"}</span>
            </div>
          </div>
        </div>

        {/* Seller Trust Stars + Pay Button */}
        <div>
          <div className="px-4 py-2.5 border-t border-slate-100 bg-[#FDFDFB] flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={
                  listing.seller?.avatar ||
                  "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80"
                }
                alt={listing.seller?.name || "Campus Peer"}
                loading="lazy"
                className="w-6 h-6 rounded-full object-cover ring-1 ring-slate-200 shrink-0"
              />
              <span className="text-xs font-semibold text-[#1B2A47] truncate">
                {listing.seller?.name || "Campus Peer"}
              </span>
              {listing.seller?.isVerified && (
                <ShieldCheck
                  className="w-3.5 h-3.5 text-[#10B981] shrink-0"
                  title="Verified Student"
                />
              )}
            </div>

            <div className="flex items-center gap-1 text-xs font-bold text-[#1B2A47] shrink-0">
              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
              <span>{listing.seller?.trustScore || "4.9"}</span>
            </div>
          </div>

          <div className="px-4 pb-4 pt-2">
            <button
              type="button"
              onClick={handlePayNow}
              disabled={isGeneratingPass}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-[#1B2A47] hover:bg-[#111C30] text-white font-bold text-xs rounded-xl py-2.5 shadow-xs transition-all active:scale-95 disabled:opacity-60"
            >
              <CreditCard className="w-3.5 h-3.5 text-[#FF8A2A]" />
              <span>{isGeneratingPass ? "Creating Pass..." : "Pay at Counter"}</span>
            </button>
          </div>
        </div>
      </article>

      {showPaymentModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#1B2A47]/65 backdrop-blur-sm p-3 sm:p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-4 border border-slate-200 shadow-modal">
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
                  UniMandi Checkout
                </p>
                <h3 className="text-base font-heading font-extrabold text-[#1B2A47]">
                  Counter Order Summary
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close payment modal"
                onClick={() => setShowPaymentModal(false)}
                className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <UpiQrPayment
              amount={Number(listing.price || 0)}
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
    </>
  );
};
