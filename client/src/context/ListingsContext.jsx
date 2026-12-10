import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { CATEGORY_TREE } from "../data/seedListings";
import { useAuth } from "./AuthContext";
import { listingsApi, wishlistApi } from "../services/api";
import { subscribeActiveSocket } from "../services/socket";
import { trackOncePerUser } from "../utils/analytics";

const ListingsContext = createContext();

export const CAMPUS_LOCATIONS = [
  "All Campus Areas",
  "Boys Hostels (Blocks 1-4)",
  "Girls Hostels (Blocks A-B)",
  "Academic Depts & Central Library",
  "Off-Campus PGs (Gate 1 & 2)",
];

const DEFAULT_FILTERS = {
  cat: "All",
  sub: "All Items",
  type: "All",
  q: "",
  branch: "All",
  cond: "All",
  loc: "All Campus Areas",
  gender: "All",
  sort: "relevance",
};

export const ListingsProvider = ({ children }) => {
  const auth = useAuth() || {};
  const currentUser = auth.currentUser;
  const availableUsers = useMemo(
    () => auth.availableUsers || auth.registeredUsers || [],
    [auth.availableUsers, auth.registeredUsers]
  );
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const listingsQueryKey = useMemo(
    () => ["listings", currentUser?.branch || "all", currentUser?.year || "all"],
    [currentUser?.branch, currentUser?.year]
  );

  const listingsQuery = useQuery({
    queryKey: listingsQueryKey,
    queryFn: () =>
      listingsApi.getListings({
        userBranch: currentUser?.branch,
        userYear: currentUser?.year,
      }),
    enabled: Boolean(currentUser),
    staleTime: 30_000,
  });

  const listings = useMemo(() => listingsQuery.data?.listings || [], [listingsQuery.data?.listings]);

  const setListingsCache = useCallback(
    (updater) => {
      queryClient.setQueryData(listingsQueryKey, (old) => {
        const prev = old?.listings || [];
        const next = typeof updater === "function" ? updater(prev) : updater;
        return { ...(old || {}), listings: next };
      });
    },
    [queryClient, listingsQueryKey]
  );

  // Persist last known listings offline snapshot
  useEffect(() => {
    if (listings.length > 0) {
      try {
        localStorage.setItem("unimandi_listings_v5", JSON.stringify(listings));
      } catch {
        /* ignore quota errors */
      }
    }
  }, [listings]);

  // Wishlist / Favorites State (backed by /api/wishlist when authenticated)
  const [wishlist, setWishlist] = useState(() => {
    try {
      const saved = localStorage.getItem("unimandi_wishlist");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const wishlistQuery = useQuery({
    queryKey: ["wishlist", currentUser?.id],
    queryFn: () => wishlistApi.getWishlist(),
    enabled: Boolean(currentUser),
    staleTime: 30_000,
  });

  useEffect(() => {
    if (Array.isArray(wishlistQuery.data?.listingIds)) {
      setWishlist(wishlistQuery.data.listingIds);
    }
  }, [wishlistQuery.data]);

  // URL-backed feed filters
  const selectedCategory = searchParams.get("cat") || DEFAULT_FILTERS.cat;
  const selectedSubcategory = searchParams.get("sub") || DEFAULT_FILTERS.sub;
  const selectedType = searchParams.get("type") || DEFAULT_FILTERS.type;
  const searchQuery = searchParams.get("q") || DEFAULT_FILTERS.q;
  const filterBranch = searchParams.get("branch") || DEFAULT_FILTERS.branch;
  const filterCondition = searchParams.get("cond") || DEFAULT_FILTERS.cond;
  const filterLocation = searchParams.get("loc") || DEFAULT_FILTERS.loc;
  const filterGender = searchParams.get("gender") || DEFAULT_FILTERS.gender;
  const sortBy = searchParams.get("sort") || DEFAULT_FILTERS.sort;

  const [priceRange, setPriceRange] = useState({ min: 0, max: 15000 });

  const updateFilterParam = useCallback(
    (patch) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(patch).forEach(([key, val]) => {
            const def = DEFAULT_FILTERS[key];
            if (!val || val === def) {
              next.delete(key);
            } else {
              next.set(key, val);
            }
          });
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const setSelectedCategory = useCallback(
    (cat) => {
      const subcats = CATEGORY_TREE[cat]?.subcategories || ["All"];
      updateFilterParam({ cat, sub: subcats[0] || "All" });
    },
    [updateFilterParam]
  );

  const setSelectedSubcategory = useCallback(
    (sub) => updateFilterParam({ sub }),
    [updateFilterParam]
  );
  const setSelectedType = useCallback((type) => updateFilterParam({ type }), [updateFilterParam]);
  const setSearchQuery = useCallback((q) => updateFilterParam({ q }), [updateFilterParam]);
  const setFilterBranch = useCallback(
    (branch) => updateFilterParam({ branch }),
    [updateFilterParam]
  );
  const setFilterCondition = useCallback(
    (cond) => updateFilterParam({ cond }),
    [updateFilterParam]
  );
  const setFilterLocation = useCallback((loc) => updateFilterParam({ loc }), [updateFilterParam]);
  const setFilterGender = useCallback(
    (gender) => updateFilterParam({ gender }),
    [updateFilterParam]
  );
  const setSortBy = useCallback((sort) => updateFilterParam({ sort }), [updateFilterParam]);

  const resetFilters = useCallback(() => {
    setPriceRange({ min: 0, max: 15000 });
    updateFilterParam(DEFAULT_FILTERS);
  }, [updateFilterParam]);

  // Listen for real-time listing broadcasts on whichever active authenticated socket is mounted
  useEffect(() => {
    const handleNewListing = (newListing) => {
      setListingsCache((prev) => {
        if (prev.some((l) => l.id === newListing.id)) return prev;
        return [newListing, ...prev];
      });
    };

    const handleListingUpdate = (updatedListing) => {
      setListingsCache((prev) =>
        prev.map((l) => (l.id === updatedListing.id ? { ...l, ...updatedListing } : l))
      );
    };

    let boundSocket = null;
    const detach = (sock) => {
      if (!sock) return;
      sock.off("new_listing_posted", handleNewListing);
      sock.off("listing_updated", handleListingUpdate);
    };

    const unsubscribe = subscribeActiveSocket((socket) => {
      if (boundSocket && boundSocket !== socket) {
        detach(boundSocket);
      }
      boundSocket = socket;
      if (socket) {
        socket.on("new_listing_posted", handleNewListing);
        socket.on("listing_updated", handleListingUpdate);
      }
    });

    return () => {
      unsubscribe();
      detach(boundSocket);
    };
  }, [setListingsCache]);

  useEffect(() => {
    try {
      localStorage.setItem("unimandi_wishlist", JSON.stringify(wishlist));
    } catch {
      /* ignore quota errors */
    }
  }, [wishlist]);

  const toggleWishlist = async (listingId) => {
    const currentlySaved = wishlist.includes(listingId);
    setWishlist((prev) =>
      currentlySaved ? prev.filter((id) => id !== listingId) : [...prev, listingId]
    );
    if (!currentUser) return;
    try {
      const res = currentlySaved
        ? await wishlistApi.removeItem(listingId)
        : await wishlistApi.saveItem(listingId);
      if (Array.isArray(res?.listingIds)) {
        setWishlist(res.listingIds);
        queryClient.setQueryData(["wishlist", currentUser.id], res);
      }
    } catch (err) {
      console.warn("Wishlist sync warning:", err.message);
    }
  };

  const isItemSaved = (listingId) => wishlist.includes(listingId);

  // Enriched listings with seller, trust score, and branch matching
  const enrichedListings = useMemo(() => {
    const usersList = Array.isArray(availableUsers) ? availableUsers : [];
    return listings.map((item) => {
      const seller = item.seller || usersList.find((u) => u.id === item.userId);

      let score = 0;
      if (currentUser) {
        if (item.targetBranch === currentUser.branch || item.targetBranch === "All Branches") {
          score += 50;
        }
        if (item.targetYear === currentUser.year || item.targetYear === "All Years") {
          score += 30;
        }
      }
      if (item.isFeatured) score += 25;
      if (item.isUrgent) score += 20;
      if (seller?.isVerified) score += 15;
      if (seller?.trustScore) score += seller.trustScore * 2;

      return {
        ...item,
        isSaved: wishlist.includes(item.id),
        seller: seller || {
          id: item.userId,
          name: "Campus Senior",
          branch: "Engineering",
          year: "4th Year",
          isVerified: true,
          trustScore: 4.8,
          avatar:
            "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80",
        },
        relevanceScore: score,
      };
    });
  }, [listings, availableUsers, currentUser, wishlist]);

  const filteredListings = useMemo(() => {
    return enrichedListings
      .filter((item) => {
        if (
          item.isExpired ||
          item.isHidden ||
          item.status === "Sold" ||
          item.status === "Rented Out" ||
          item.status === "Sold / Rented Out"
        ) {
          return false;
        }
        if (selectedCategory !== "All" && item.category !== selectedCategory) {
          return false;
        }

        if (selectedSubcategory && !selectedSubcategory.startsWith("All")) {
          if (selectedSubcategory === "Urgent Deals") {
            if (!item.isUrgent) return false;
          } else if (selectedSubcategory === "Senior Picks") {
            if (!item.isFeatured) return false;
          } else if (selectedSubcategory === "Under ₹500") {
            if (item.price > 500) return false;
          } else if (selectedSubcategory === "Rentals Only") {
            if (item.type !== "Rent") return false;
          } else if (selectedSubcategory === "Girls Only PG") {
            if (
              item.genderTarget !== "Girls Only" &&
              !item.title?.toLowerCase().includes("girl") &&
              item.subcategory !== "Girls Only PG"
            ) {
              return false;
            }
          } else if (selectedSubcategory === "Boys Only PG") {
            if (
              item.genderTarget !== "Boys Only" &&
              !item.title?.toLowerCase().includes("boy") &&
              item.subcategory !== "Boys Only PG"
            ) {
              return false;
            }
          } else if (
            selectedSubcategory === "Co-ed Flats" ||
            selectedSubcategory === "Roommate Openings"
          ) {
            if (
              item.genderTarget !== "Co-ed / Any" &&
              !item.title?.toLowerCase().includes("flat") &&
              !item.title?.toLowerCase().includes("roommate") &&
              item.subcategory !== selectedSubcategory
            ) {
              return false;
            }
          } else if (
            item.subcategory &&
            item.subcategory.toLowerCase() === selectedSubcategory.toLowerCase()
          ) {
            // exact match
          } else {
            const subLower = selectedSubcategory.toLowerCase();
            const titleLower = (item.title || "").toLowerCase();
            const descLower = (item.description || "").toLowerCase();
            const keywords = subLower
              .replace("&", " ")
              .split(" ")
              .filter((w) => w.length > 2);
            const hasKeywordMatch = keywords.some(
              (kw) =>
                titleLower.includes(kw) ||
                descLower.includes(kw) ||
                item.subcategory?.toLowerCase().includes(kw)
            );
            if (!hasKeywordMatch) return false;
          }
        }

        if (selectedType !== "All" && item.type !== selectedType) {
          return false;
        }

        if (filterLocation !== "All Campus Areas") {
          const loc = item.location?.toLowerCase() || "";
          if (
            filterLocation.includes("Boys") &&
            !loc.includes("block 1") &&
            !loc.includes("block 2") &&
            !loc.includes("block 3") &&
            !loc.includes("block 4")
          ) {
            return false;
          }
          if (
            filterLocation.includes("Girls") &&
            !loc.includes("girls") &&
            !loc.includes("hostel b")
          ) {
            return false;
          }
          if (
            filterLocation.includes("Academic") &&
            !loc.includes("library") &&
            !loc.includes("dept") &&
            !loc.includes("lab")
          ) {
            return false;
          }
          if (
            filterLocation.includes("Off-Campus") &&
            !loc.includes("gate") &&
            !loc.includes("heights") &&
            !loc.includes("pg")
          ) {
            return false;
          }
        }

        if (item.price < priceRange.min || item.price > priceRange.max) {
          return false;
        }

        if (
          filterBranch !== "All" &&
          item.targetBranch !== filterBranch &&
          item.targetBranch !== "All Branches"
        ) {
          return false;
        }

        if (filterCondition !== "All" && item.condition !== filterCondition) {
          return false;
        }

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchesTitle = item.title?.toLowerCase().includes(q);
          const matchesDesc = item.description?.toLowerCase().includes(q);
          const matchesCat = item.category?.toLowerCase().includes(q);
          const matchesSubcat = item.subcategory?.toLowerCase().includes(q);
          const matchesLoc = item.location?.toLowerCase().includes(q);

          let matchesPriceTerm = false;
          if (q.includes("under") || q.includes("<") || q.includes("below")) {
            const numMatch = q.match(/\d+/);
            if (numMatch && item.price <= parseInt(numMatch[0], 10)) {
              matchesPriceTerm = true;
            }
          }

          if (
            !matchesTitle &&
            !matchesDesc &&
            !matchesCat &&
            !matchesSubcat &&
            !matchesLoc &&
            !matchesPriceTerm
          ) {
            return false;
          }
        }

        if (filterGender !== "All") {
          if (filterGender === "Girls Only") {
            const isGirls =
              item.genderTarget === "Girls Only" ||
              item.subcategory === "Girls Only PG" ||
              item.title?.toLowerCase().includes("girls") ||
              item.location?.toLowerCase().includes("girls");
            if (!isGirls) return false;
          } else if (filterGender === "Boys Only") {
            const isBoys =
              item.genderTarget === "Boys Only" ||
              item.subcategory === "Boys Only PG" ||
              item.title?.toLowerCase().includes("boys") ||
              item.location?.toLowerCase().includes("boys");
            if (!isBoys) return false;
          } else if (filterGender === "Co-ed / Any") {
            const isCoed =
              item.genderTarget === "Co-ed / Any" ||
              item.genderTarget === "Any" ||
              item.subcategory === "Co-ed Flats" ||
              item.title?.toLowerCase().includes("flat");
            if (!isCoed) return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === "price_asc") return a.price - b.price;
        if (sortBy === "price_desc") return b.price - a.price;
        if (sortBy === "urgent") return (b.isUrgent ? 1 : 0) - (a.isUrgent ? 1 : 0);
        if (sortBy === "featured") return (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0);
        return b.relevanceScore - a.relevanceScore || new Date(b.createdAt) - new Date(a.createdAt);
      });
  }, [
    enrichedListings,
    selectedCategory,
    selectedSubcategory,
    selectedType,
    priceRange,
    filterBranch,
    filterCondition,
    filterLocation,
    filterGender,
    searchQuery,
    sortBy,
  ]);

  const savedListings = useMemo(
    () => enrichedListings.filter((item) => wishlist.includes(item.id)),
    [enrichedListings, wishlist]
  );

  const addListing = async (newListingData) => {
    const res = await listingsApi.createListing(newListingData);
    const createdItem = res.listing;
    setListingsCache((prev) => [createdItem, ...prev.filter((i) => i.id !== createdItem.id)]);
    trackOncePerUser(currentUser?.id, "first_listing", { category: createdItem?.category });
    void queryClient.invalidateQueries({ queryKey: ["listings"] });
    return createdItem;
  };

  const updateListing = async (id, updates) => {
    await listingsApi.updateListing(id, updates);
    setListingsCache((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );
  };

  const updateListingStatus = async (id, status) => {
    await listingsApi.updateStatus(id, status);
    setListingsCache((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status } : item))
    );
  };

  const renewListing = async (id) => {
    const res = await listingsApi.renewListing(id);
    const updated = res?.listing;
    if (updated) {
      setListingsCache((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...updated } : item))
      );
    }
    return updated;
  };

  const deleteListing = async (id) => {
    await listingsApi.deleteListing(id);
    setListingsCache((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <ListingsContext.Provider
      value={{
        listings: enrichedListings,
        filteredListings,
        savedListings,
        wishlist,
        toggleWishlist,
        isItemSaved,
        isLoading: listingsQuery.isLoading,
        isFetching: listingsQuery.isFetching,
        isError: listingsQuery.isError,
        error: listingsQuery.error,
        selectedCategory,
        setSelectedCategory,
        selectedSubcategory,
        setSelectedSubcategory,
        selectedType,
        setSelectedType,
        searchQuery,
        setSearchQuery,
        priceRange,
        setPriceRange,
        filterBranch,
        setFilterBranch,
        filterCondition,
        setFilterCondition,
        filterLocation,
        setFilterLocation,
        filterGender,
        setFilterGender,
        sortBy,
        setSortBy,
        resetFilters,
        addListing,
        updateListing,
        updateListingStatus,
        renewListing,
        deleteListing,
        refreshListings: () => listingsQuery.refetch(),
      }}
    >
      {children}
    </ListingsContext.Provider>
  );
};

export const useListings = () => useContext(ListingsContext);
