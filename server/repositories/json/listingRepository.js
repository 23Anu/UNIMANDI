import crypto from "crypto";
import { listings, users, saveDB } from "../../data/store.js";
import { encodeCursor, decodeCursor } from "../../utils/pagination.js";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const computeExpiryMeta = (listing) => {
  if (!listing?.expiresAt) {
    return {
      expiresAt: null,
      isExpired: false,
      expiresInDays: 30,
    };
  }
  const expTs = new Date(listing.expiresAt).getTime();
  if (!Number.isFinite(expTs)) {
    return { expiresAt: null, isExpired: false, expiresInDays: 30 };
  }
  const msLeft = expTs - Date.now();
  return {
    expiresAt: new Date(expTs).toISOString(),
    isExpired: msLeft <= 0,
    expiresInDays: Math.max(0, Math.ceil(msLeft / DAY_MS)),
  };
};

const buildSellerSummary = (seller) =>
  seller
    ? {
        id: seller.id,
        name: seller.name,
        branch: seller.branch,
        year: seller.year,
        isVerified: seller.isVerified,
        trustScore: seller.trustScore,
        avatar: seller.avatar,
        isBanned: Boolean(seller.isBanned),
      }
    : null;

const compareListings = (a, b) => {
  if (b.relevanceScore !== a.relevanceScore) return b.relevanceScore - a.relevanceScore;
  const dateDiff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  if (dateDiff !== 0) return dateDiff;
  return b.id.localeCompare(a.id);
};

export const listingRepo = {
  async listPaginated({
    category,
    subcategory,
    location,
    gender,
    genderTarget,
    type,
    status,
    minPrice,
    maxPrice,
    search,
    userBranch,
    userYear,
    userId,
    excludedUserIds = [],
    includeOwnUserId = null,
    includeModerated = false,
    cursor,
    limit = 50,
  } = {}) {
    const blockedSet = new Set(Array.isArray(excludedUserIds) ? excludedUserIds : []);
    const sellerMap = new Map(users.map((u) => [u.id, u]));

    let filtered = listings.filter((l) => {
      if (userId && l.userId !== userId) return false;
      if (blockedSet.has(l.userId)) return false;
      const seller = sellerMap.get(l.userId);
      if (!includeModerated) {
        if (seller?.isBanned) return false;
        if (l.isHidden && l.userId !== includeOwnUserId) return false;
        const { isExpired } = computeExpiryMeta(l);
        if (isExpired && l.userId !== includeOwnUserId) return false;
      }
      return true;
    });

    if (category && category !== "All") {
      filtered = filtered.filter((l) => l.category.toLowerCase() === category.toLowerCase());
    }
    if (subcategory && subcategory !== "All" && subcategory !== "All Items") {
      filtered = filtered.filter((l) => l.subcategory?.toLowerCase() === subcategory.toLowerCase());
    }
    if (location && location !== "All Campus Areas") {
      filtered = filtered.filter((l) => l.location?.toLowerCase().includes(location.toLowerCase()));
    }

    const targetGender = genderTarget || gender;
    if (targetGender && targetGender !== "All") {
      if (targetGender === "Girls Only") {
        filtered = filtered.filter(
          (l) =>
            l.genderTarget === "Girls Only" ||
            l.title.toLowerCase().includes("girls") ||
            l.location.toLowerCase().includes("girls")
        );
      } else if (targetGender === "Boys Only") {
        filtered = filtered.filter(
          (l) =>
            l.genderTarget === "Boys Only" ||
            l.title.toLowerCase().includes("boys") ||
            l.location.toLowerCase().includes("boys")
        );
      } else if (targetGender === "Co-ed / Any") {
        filtered = filtered.filter(
          (l) =>
            l.genderTarget === "Co-ed / Any" ||
            l.genderTarget === "Any" ||
            l.title.toLowerCase().includes("flat")
        );
      }
    }

    if (type && type !== "All") {
      filtered = filtered.filter((l) => l.type.toLowerCase() === type.toLowerCase());
    }
    if (status && status !== "All") {
      filtered = filtered.filter((l) => l.status.toLowerCase() === status.toLowerCase());
    }
    if (minPrice !== undefined) {
      filtered = filtered.filter((l) => l.price >= Number(minPrice));
    }
    if (maxPrice !== undefined) {
      filtered = filtered.filter((l) => l.price <= Number(maxPrice));
    }
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter(
        (l) =>
          l.title.toLowerCase().includes(q) ||
          l.description?.toLowerCase().includes(q) ||
          l.category?.toLowerCase().includes(q) ||
          l.location?.toLowerCase().includes(q)
      );
    }

    const enriched = filtered.map((listing) => {
      const seller = sellerMap.get(listing.userId);
      let relevanceScore = 0;
      if (
        userBranch &&
        (listing.targetBranch === userBranch || listing.targetBranch === "All Branches")
      ) {
        relevanceScore += 50;
      }
      if (userYear && (listing.targetYear === userYear || listing.targetYear === "All Years")) {
        relevanceScore += 30;
      }
      if (seller?.isVerified) relevanceScore += 15;
      if (seller?.trustScore) relevanceScore += seller.trustScore * 2;

      return {
        ...listing,
        ...computeExpiryMeta(listing),
        isHidden: Boolean(listing.isHidden),
        hiddenReason: listing.hiddenReason || null,
        seller: buildSellerSummary(seller),
        relevanceScore,
      };
    });

    enriched.sort(compareListings);
    const total = enriched.length;

    const decoded = decodeCursor(cursor);
    let afterCursor = enriched;
    if (decoded) {
      afterCursor = enriched.filter((item) => {
        if (item.relevanceScore < decoded.score) return true;
        if (item.relevanceScore > decoded.score) return false;
        const itemTs = new Date(item.createdAt).getTime();
        const cursorTs = new Date(decoded.createdAt).getTime();
        if (itemTs < cursorTs) return true;
        if (itemTs > cursorTs) return false;
        return item.id.localeCompare(decoded.id) < 0;
      });
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const page = afterCursor.slice(0, safeLimit);
    const hasMore = afterCursor.length > safeLimit;
    const last = page[page.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({
            score: last.relevanceScore,
            createdAt: last.createdAt,
            id: last.id,
          })
        : null;

    return { listings: page, total, nextCursor, hasMore };
  },

  async findById(id, { incrementViews = false } = {}) {
    const listing = listings.find((l) => l.id === id);
    if (!listing) return null;

    if (incrementViews) {
      listing.views = (listing.views || 0) + 1;
      saveDB();
    }

    const seller = users.find((u) => u.id === listing.userId);
    return {
      ...listing,
      ...computeExpiryMeta(listing),
      isHidden: Boolean(listing.isHidden),
      hiddenReason: listing.hiddenReason || null,
      seller: seller
        ? {
            ...buildSellerSummary(seller),
            dealsCount: seller.dealsCount,
          }
        : null,
    };
  },

  async countByUserId(userId) {
    return listings.filter((l) => l.userId === userId).length;
  },

  async create(data) {
    const now = Date.now();
    const newListing = {
      id: data.id || `item_${now}_${crypto.randomBytes(3).toString("hex")}`,
      campusId: data.campusId || process.env.DEFAULT_CAMPUS_SLUG || "nit-pune",
      userId: data.userId,
      type: data.type,
      category: data.category,
      subcategory: data.subcategory || "General",
      title: data.title,
      description: data.description || "",
      condition: data.condition,
      price: Number(data.price),
      rentDuration: data.type === "Rent" ? data.rentDuration || "per month" : null,
      location: data.location || "Campus / Hostel",
      status: "Available",
      genderTarget: data.genderTarget || (data.category === "Hostel & PG Living" ? "Girls Only" : "Any"),
      images:
        data.images && data.images.length > 0
          ? data.images
          : [
              "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80",
            ],
      targetBranch: data.targetBranch || "All Branches",
      targetYear: data.targetYear || "All Years",
      views: 0,
      isHidden: false,
      hiddenReason: null,
      createdAt: new Date(now).toISOString(),
      expiresAt: data.expiresAt || new Date(now + THIRTY_DAYS_MS).toISOString(),
    };

    listings.unshift(newListing);
    saveDB();

    const seller = users.find((u) => u.id === data.userId);
    return {
      ...newListing,
      ...computeExpiryMeta(newListing),
      seller: buildSellerSummary(seller),
    };
  },

  async updateById(id, updates) {
    const index = listings.findIndex((l) => l.id === id);
    if (index === -1) return null;

    listings[index] = {
      ...listings[index],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    saveDB();
    return listings[index];
  },

  async updateStatus(id, status) {
    const listing = listings.find((l) => l.id === id);
    if (!listing) return null;

    listing.status = status;
    listing.updatedAt = new Date().toISOString();
    saveDB();
    return listing;
  },

  async renew(id) {
    const listing = listings.find((l) => l.id === id);
    if (!listing) return null;

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    listing.status = "Available";
    listing.createdAt = now;
    listing.updatedAt = now;
    listing.expiresAt = new Date(nowMs + THIRTY_DAYS_MS).toISOString();
    saveDB();
    return {
      ...listing,
      ...computeExpiryMeta(listing),
    };
  },

  async setHidden(id, isHidden, hiddenReason = null) {
    const listing = listings.find((l) => l.id === id);
    if (!listing) return null;

    listing.isHidden = Boolean(isHidden);
    listing.hiddenReason = listing.isHidden ? hiddenReason || "Hidden by moderation" : null;
    listing.updatedAt = new Date().toISOString();
    saveDB();
    return {
      ...listing,
      ...computeExpiryMeta(listing),
    };
  },

  async deleteById(id) {
    const index = listings.findIndex((l) => l.id === id);
    if (index === -1) return false;
    listings.splice(index, 1);
    saveDB();
    return true;
  },
};
