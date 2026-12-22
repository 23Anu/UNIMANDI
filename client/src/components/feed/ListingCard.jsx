import React, { useState } from "react";
import { MapPin, ShieldCheck, Heart } from "lucide-react";
import { Button, StatusBadge, TypeBadge } from "../ui";
import { useListings } from "../../context/ListingsContext";
import { getOptimizedImageUrl } from "../../utils/imageUrl";

const DEFAULT_THUMB =
  "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80";

const DEFAULT_AVATAR =
  "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80";

export const ListingCard = ({ listing, onSelectListing }) => {
  const { toggleWishlist, isItemSaved } = useListings();
  const [justHearted, setJustHearted] = useState(false);

  const isSaved = isItemSaved(listing.id);
  const rawThumbUrl = (listing.images && listing.images[0]) || listing.image || DEFAULT_THUMB;
  const thumbUrl = getOptimizedImageUrl(rawThumbUrl, { width: 640, quality: 80 });
  const showStatusInsteadOfType = listing.status && listing.status !== "Available";

  const handleHeartClick = (e) => {
    e.stopPropagation();
    toggleWishlist(listing.id);
    setJustHearted(true);
    setTimeout(() => setJustHearted(false), 500);
  };

  return (
    <article
      onClick={() => onSelectListing(listing)}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelectListing(listing);
        }
      }}
      className="listing-card group cursor-pointer text-left h-full flex flex-col justify-between transition-shadow duration-200 hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange/60"
    >
      <div>
        {/* Image with single top-left badge and 44px Save toggle */}
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 rounded-t-2xl">
          <img
            src={thumbUrl}
            alt={listing.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
          />

          <div className="absolute top-2.5 left-2.5 z-10">
            {showStatusInsteadOfType ? (
              <StatusBadge status={listing.status} />
            ) : (
              <TypeBadge type={listing.type} />
            )}
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={handleHeartClick}
            aria-label={isSaved ? "Remove from saved items" : "Save item to wishlist"}
            aria-pressed={isSaved}
            className={`absolute top-1.5 right-1.5 z-10 rounded-full backdrop-blur-md shadow-sm ${
              isSaved
                ? "bg-white text-danger ring-2 ring-danger/20 hover:bg-white"
                : "bg-brand-navy/60 text-white hover:bg-brand-navy/85"
            } ${justHearted ? "heart-pop" : ""}`}
            title={isSaved ? "Remove from saved" : "Save to wishlist"}
          >
            <Heart className={`w-4 h-4 ${isSaved ? "fill-danger stroke-danger" : ""}`} aria-hidden="true" />
          </Button>
        </div>

        {/* Body: Title, Price, Location */}
        <div className="p-4 space-y-2">
          <h3 className="font-heading font-bold text-base text-brand-navy line-clamp-2 leading-snug group-hover:text-brand-orange transition-colors">
            {listing.title}
          </h3>

          <div className="flex items-baseline gap-1">
            <span className="font-heading font-bold text-lg text-brand-navy tracking-tight">
              ₹{listing.price != null ? Number(listing.price).toLocaleString("en-IN") : "0"}
            </span>
            {listing.type === "Rent" && listing.rentDuration && (
              <span className="text-xs text-slate-500 font-medium">
                /{listing.rentDuration.replace("per ", "")}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-600 truncate">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span className="truncate">{listing.location || "Campus Hub"}</span>
          </div>
        </div>
      </div>

      {/* Footer: Seller */}
      <div className="px-4 py-2.5 border-t border-slate-100 bg-brand-canvas flex items-center gap-2 rounded-b-2xl">
        <img
          src={listing.seller?.avatar || DEFAULT_AVATAR}
          alt={listing.seller?.name || "Campus Peer"}
          loading="lazy"
          className="w-6 h-6 rounded-full object-cover ring-1 ring-slate-200 shrink-0"
        />
        <span className="text-xs font-medium text-slate-700 truncate">
          {listing.seller?.name || "Campus Peer"}
        </span>
        {listing.seller?.isVerified && (
          <ShieldCheck
            className="w-3.5 h-3.5 text-success shrink-0"
            title="Verified Student"
            aria-label="Verified Student"
          />
        )}
      </div>
    </article>
  );
};
