import { listings, users, saveDB } from "../data/store.js";
import { broadcastNewListing } from "../socket.js";
import { sendError } from "../utils/errors.js";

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
      }
    : null;

export const getListings = (req, res) => {
  const {
    category,
    type,
    minPrice,
    maxPrice,
    search,
    userBranch,
    userYear,
    status,
    gender,
    genderTarget,
    subcategory,
    location,
  } = req.validated?.query || req.query;

  let filtered = [...listings];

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
    const seller = users.find((u) => u.id === listing.userId);

    let relevanceScore = 0;
    if (userBranch && (listing.targetBranch === userBranch || listing.targetBranch === "All Branches")) {
      relevanceScore += 50;
    }
    if (userYear && (listing.targetYear === userYear || listing.targetYear === "All Years")) {
      relevanceScore += 30;
    }
    if (seller?.isVerified) {
      relevanceScore += 15;
    }
    if (seller?.trustScore) {
      relevanceScore += seller.trustScore * 2;
    }

    return {
      ...listing,
      seller: buildSellerSummary(seller),
      relevanceScore,
    };
  });

  enriched.sort(
    (a, b) => b.relevanceScore - a.relevanceScore || new Date(b.createdAt) - new Date(a.createdAt)
  );

  return res.json({ listings: enriched, total: enriched.length });
};

export const getListingById = (req, res) => {
  const { id } = req.params;
  const listing = listings.find((l) => l.id === id);
  if (!listing) {
    return sendError(res, 404, "LISTING_NOT_FOUND", "Listing not found.");
  }

  listing.views = (listing.views || 0) + 1;
  saveDB();

  const seller = users.find((u) => u.id === listing.userId);
  return res.json({
    ...listing,
    seller: seller
      ? {
          ...buildSellerSummary(seller),
          dealsCount: seller.dealsCount,
        }
      : null,
  });
};

export const createListing = (req, res) => {
  const userId = req.user.id;
  const {
    type,
    category,
    subcategory,
    title,
    description,
    condition,
    price,
    rentDuration,
    location,
    images,
    targetBranch,
    targetYear,
    genderTarget,
  } = req.body;

  const newListing = {
    id: `item_${Date.now()}`,
    userId,
    type,
    category,
    subcategory: subcategory || "General",
    title,
    description: description || "",
    condition,
    price: Number(price),
    rentDuration: type === "Rent" ? rentDuration || "per month" : null,
    location: location || "Campus / Hostel",
    status: "Available",
    genderTarget: genderTarget || (category === "Hostel & PG Living" ? "Girls Only" : "Any"),
    images:
      images && images.length > 0
        ? images
        : [
            "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80",
          ],
    targetBranch: targetBranch || "All Branches",
    targetYear: targetYear || "All Years",
    views: 0,
    createdAt: new Date().toISOString(),
  };

  listings.unshift(newListing);
  saveDB();

  const seller = users.find((u) => u.id === userId);
  const enrichedNewListing = {
    ...newListing,
    seller: buildSellerSummary(seller),
  };

  broadcastNewListing(enrichedNewListing);

  return res.status(201).json({
    success: true,
    listing: enrichedNewListing,
  });
};

export const updateListing = (req, res) => {
  const { id } = req.params;
  const index = listings.findIndex((l) => l.id === id);
  if (index === -1) {
    return sendError(res, 404, "LISTING_NOT_FOUND", "Listing not found.");
  }

  if (listings[index].userId !== req.user.id && req.user.role !== "admin") {
    return sendError(res, 403, "FORBIDDEN", "You can only edit your own listings.");
  }

  const {
    type,
    category,
    subcategory,
    title,
    description,
    condition,
    price,
    rentDuration,
    location,
    images,
    targetBranch,
    targetYear,
    genderTarget,
    status,
  } = req.body;

  listings[index] = {
    ...listings[index],
    ...(type !== undefined && { type }),
    ...(category !== undefined && { category }),
    ...(subcategory !== undefined && { subcategory }),
    ...(title !== undefined && { title }),
    ...(description !== undefined && { description }),
    ...(condition !== undefined && { condition }),
    ...(price !== undefined && { price: Number(price) }),
    ...(rentDuration !== undefined && { rentDuration }),
    ...(location !== undefined && { location }),
    ...(images !== undefined && { images }),
    ...(targetBranch !== undefined && { targetBranch }),
    ...(targetYear !== undefined && { targetYear }),
    ...(genderTarget !== undefined && { genderTarget }),
    ...(status !== undefined && { status }),
    updatedAt: new Date().toISOString(),
  };

  saveDB();
  return res.json({ success: true, listing: listings[index] });
};

export const updateListingStatus = (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  const listing = listings.find((l) => l.id === id);
  if (!listing) {
    return sendError(res, 404, "LISTING_NOT_FOUND", "Listing not found.");
  }

  if (listing.userId !== req.user.id && req.user.role !== "admin") {
    return sendError(res, 403, "FORBIDDEN", "You can only update status on your own listings.");
  }

  listing.status = status;
  listing.updatedAt = new Date().toISOString();
  saveDB();

  return res.json({ success: true, listing });
};

export const deleteListing = (req, res) => {
  const { id } = req.params;
  const index = listings.findIndex((l) => l.id === id);
  if (index === -1) {
    return sendError(res, 404, "LISTING_NOT_FOUND", "Listing not found.");
  }

  if (listings[index].userId !== req.user.id && req.user.role !== "admin") {
    return sendError(res, 403, "FORBIDDEN", "You can only delete your own listings.");
  }

  listings.splice(index, 1);
  saveDB();

  return res.json({ success: true, message: "Listing removed successfully" });
};
