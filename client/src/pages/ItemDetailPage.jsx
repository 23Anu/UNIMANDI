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
  X,
  ZoomIn,
  MessageCircle,
} from "lucide-react";
import { SellerCard } from "../components/item/SellerCard";
import { Badge, Button, Card, EmptyState, Skeleton, StatusBadge, TypeBadge } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";
import { useListings } from "../context/ListingsContext";
import { listingsApi } from "../services/api";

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
            className="min-h-[44px] px-3 py-2 rounded-control bg-success-light hover:bg-success-light/80 text-success-dark border border-success-border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            aria-label="Share on WhatsApp"
          >
            <MessageCircle className="w-4 h-4 text-success" aria-hidden="true" />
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
            <Button
              variant="navy"
              size="sm"
              onClick={() => setIsZoomOpen(true)}
              aria-label="Zoom image"
              className="absolute bottom-3 right-3 bg-brand-navy/75 hover:bg-brand-navy backdrop-blur-sm"
            >
              <ZoomIn className="w-4 h-4" />
              <span>Zoom</span>
            </Button>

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
                <Button
                  variant="navy"
                  size="icon"
                  aria-label="Previous image"
                  onClick={() =>
                    setActiveImageIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1))
                  }
                  className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-brand-navy/80 hover:bg-brand-navy"
                >
                  <ChevronLeft className="w-5 h-5" />
                </Button>
                <Button
                  variant="navy"
                  size="icon"
                  aria-label="Next image"
                  onClick={() =>
                    setActiveImageIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1))
                  }
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-brand-navy/80 hover:bg-brand-navy"
                >
                  <ChevronRight className="w-5 h-5" />
                </Button>
              </>
            )}
          </div>

          {images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {images.map((img, idx) => (
                <Button
                  key={idx}
                  variant="ghost"
                  size="icon"
                  aria-label={`View photo ${idx + 1}`}
                  onClick={() => setActiveImageIndex(idx)}
                  className={`w-16 h-16 p-0 rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
                    activeImageIndex === idx
                      ? "border-brand-orange scale-105"
                      : "border-slate-200 opacity-70 hover:opacity-100"
                  }`}
                >
                  <img src={img} alt={`${listing.title} thumbnail ${idx + 1}`} className="w-full h-full object-cover" />
                </Button>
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
              <span className="font-heading font-extrabold text-3xl text-brand-navy">
                ₹{originalPrice.toLocaleString("en-IN")}
              </span>
              {listing.type === "Rent" && listing.rentDuration && (
                <span className="text-sm text-slate-500 font-medium">
                  /{listing.rentDuration.replace("per ", "")}
                </span>
              )}
              {listing.type === "Sell" && (
                <Badge variant="success">Open to Offer</Badge>
              )}
            </div>

            <h1 className="font-heading font-bold text-xl sm:text-2xl text-brand-navy leading-snug">
              {listing.title}
            </h1>
          </div>

          {/* Quick Offer Box */}
          {!isOwner && isAvailable && (
            <div className="p-4 rounded-card bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-brand-navy" aria-hidden="true" />
                <span className="font-heading font-bold text-sm text-brand-navy">
                  Make an Offer
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {offerPresets.map((p, idx) => (
                  <Button
                    key={idx}
                    variant="secondary"
                    size="sm"
                    onClick={() => handleSendOffer(p.amount)}
                    className="min-h-[48px] flex-col gap-0.5 p-2 hover:border-brand-orange hover:bg-white text-center"
                  >
                    <span className="text-xs font-semibold text-slate-500 block">
                      {p.label}
                    </span>
                    <span className="font-heading font-bold text-sm text-brand-navy">
                      ₹{p.amount}
                    </span>
                  </Button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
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
                    placeholder="Custom amount..."
                    value={customOfferPrice}
                    onChange={(e) => setCustomOfferPrice(e.target.value)}
                    className="w-full min-h-[44px] pl-7 pr-3 py-2 bg-white border border-slate-300 rounded-control text-sm font-semibold text-brand-navy"
                  />
                </div>
                <Button
                  onClick={() => handleSendOffer(Number(customOfferPrice))}
                  disabled={!customOfferPrice || Number(customOfferPrice) <= 0}
                  variant="navy"
                  size="md"
                  className="shrink-0"
                >
                  <Handshake className="w-4 h-4" aria-hidden="true" />
                  <span>Send Offer</span>
                </Button>
              </div>
            </div>
          )}

          {/* Specs Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-card bg-brand-canvas border border-slate-200 text-xs">
            <div>
              <span className="text-slate-500 block text-xs font-semibold">
                Condition
              </span>
              <span className="font-semibold text-brand-navy">{listing.condition}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs font-semibold">
                Campus Meetup
              </span>
              <span className="font-semibold text-brand-navy truncate block">
                {listing.location}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs font-semibold">
                Academic Fit
              </span>
              <span className="font-semibold text-brand-navy">
                {listing.targetBranch || "All Branches"}
              </span>
            </div>
          </div>

          {/* Description */}
          <div>
            <h2 className="font-heading font-bold text-sm text-brand-navy uppercase tracking-wider mb-2">
              Description &amp; Details
            </h2>
            <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">
              {listing.description || "No additional description provided."}
            </p>
          </div>

          <SellerCard seller={listing.seller} />

          {/* Safety Protocol */}
          <div className="p-4 rounded-card bg-success-light/60 border border-success-border text-xs text-success-dark space-y-2">
            <div className="flex items-center gap-2 font-bold text-brand-navy">
              <ShieldCheck className="w-4 h-4 text-success" aria-hidden="true" />
              <span>UniMandi Verified Handover Protocol</span>
            </div>
            <ul className="space-y-1 text-xs text-success-dark list-disc list-inside">
              <li>Meet in verified public campus spots (SAC, Central Library, Department Gate).</li>
              <li>Inspect item condition thoroughly before completing payment.</li>
              <li>Confirm deal in chat to boost your campus trust rating.</li>
            </ul>
          </div>

          {/* Owner Controls */}
          {isOwner && (
            <div className="p-4 rounded-2xl bg-slate-100 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-brand-navy uppercase tracking-wider">
                  Manage Your Post Status
                </h3>
                <Button
                  variant="dangerSoft"
                  size="sm"
                  onClick={async () => {
                    if (window.confirm(`Permanently delete "${listing.title}"?`)) {
                      await deleteListing(listing.id);
                      navigate("/mylistings");
                    }
                  }}
                >
                  Delete Listing
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {["Available", "Reserved", "Sold", "Rented Out"].map((st) => (
                  <Button
                    key={st}
                    variant={listing.status === st ? "navy" : "secondary"}
                    size="sm"
                    onClick={() => updateListingStatus(listing.id, st)}
                  >
                    Mark {st}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* Footer ID + Report */}
          <div className="pt-2 flex justify-between items-center text-xs text-slate-500">
            <span>Listing ID: {listing.id}</span>
            {onOpenReportModal && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onOpenReportModal(listing)}
                className="px-2 text-slate-500 hover:text-danger-dark font-medium"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Report this post</span>
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Sticky Bottom Action Bar */}
      {!isOwner && (
        <div className="fixed bottom-16 md:bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3">
          <div className="max-w-3xl mx-auto grid grid-cols-2 gap-3">
            <Button
              variant="secondary"
              disabled={!isAvailable}
              onClick={() => handleSendOffer(Math.max(1, Math.round(originalPrice * 0.9)))}
              className="w-full"
            >
              <Tag className="w-4 h-4 text-brand-orange" />
              <span>Make Offer</span>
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
          </div>
        </div>
      )}

      {isZoomOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Zoomed photo preview"
          className="fixed inset-0 z-[70] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setIsZoomOpen(false)}
        >
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close zoom view"
            onClick={() => setIsZoomOpen(false)}
            className="absolute top-4 right-4 rounded-full bg-white/15 hover:bg-white/25 text-white"
          >
            <X className="w-6 h-6" />
          </Button>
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
