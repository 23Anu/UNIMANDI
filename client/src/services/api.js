const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";

const extractErrorMessage = (data, res) => {
  if (data?.error && typeof data.error === "object" && data.error.message) {
    return data.error.message;
  }
  if (typeof data?.error === "string") {
    return data.error;
  }
  if (data?.message) {
    return data.message;
  }
  return `API Error: ${res.status}`;
};

const request = async (url, options = {}) => {
  const headers = {
    "Content-Type": "application/json",
    ...options.headers,
  };

  try {
    const res = await fetch(`${API_BASE}${url}`, {
      ...options,
      credentials: "include",
      headers,
    });

    let data;
    try {
      data = await res.json();
    } catch {
      if (!res.ok) {
        throw new Error(`Server returned ${res.status}: ${res.statusText}`);
      }
      return null;
    }

    if (!res.ok) {
      throw new Error(extractErrorMessage(data, res));
    }
    return data;
  } catch (error) {
    console.error(`API Error on ${url}:`, error);
    throw error;
  }
};

// 1. Auth API
export const authApi = {
  googleVerify: (credential, captchaToken) =>
    request("/auth/google-verify", {
      method: "POST",
      body: JSON.stringify({
        credential,
        ...(captchaToken ? { captchaToken } : {}),
      }),
    }),
  getMe: () => request("/auth/me"),
  completeProfile: (profileData) =>
    request("/auth/complete-profile", { method: "POST", body: JSON.stringify(profileData) }),
  getAllUsers: () => request("/auth/users"),
  storeLogin: (passcode) =>
    request("/auth/store-login", { method: "POST", body: JSON.stringify({ passcode }) }),
  storeForgotPasscode: (payload) =>
    request("/auth/store-forgot-passcode", {
      method: "POST",
      body: JSON.stringify(payload || {}),
    }),
  storeChangePasscode: ({ currentPasscode, newPasscode }) =>
    request("/auth/store-change-passcode", {
      method: "POST",
      body: JSON.stringify({ currentPasscode, newPasscode }),
    }),
  logout: () => request("/auth/logout", { method: "POST" }),
};

// 2. Listings API
export const listingsApi = {
  getListings: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== "" && val !== "All") {
        query.append(key, val);
      }
    });
    const queryString = query.toString() ? `?${query.toString()}` : "";
    return request(`/listings${queryString}`);
  },
  getListingById: (id) => request(`/listings/${id}`),
  createListing: (listingData) =>
    request("/listings", {
      method: "POST",
      body: JSON.stringify(listingData),
    }),
  updateListing: (id, updates) =>
    request(`/listings/${id}`, {
      method: "PUT",
      body: JSON.stringify(updates),
    }),
  updateStatus: (id, status) =>
    request(`/listings/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  renewListing: (id) =>
    request(`/listings/${id}/renew`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  deleteListing: (id) =>
    request(`/listings/${id}`, {
      method: "DELETE",
    }),
};

// 3. Chat & Offer Negotiation API
export const chatApi = {
  getUserChats: () => request("/chats"),
  startOrGetChat: (listingId) =>
    request("/chats", {
      method: "POST",
      body: JSON.stringify({ listingId }),
    }),
  getMessages: (chatId, params = {}) => {
    const search = new URLSearchParams();
    if (params.since) search.set("since", params.since);
    if (params.cursor) search.set("cursor", params.cursor);
    if (params.limit) search.set("limit", String(params.limit));
    const qs = search.toString();
    return request(`/chats/${chatId}/messages${qs ? `?${qs}` : ""}`);
  },
  markRead: (chatId) =>
    request(`/chats/${chatId}/read`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  sendMessage: (chatId, { id, clientId, text, type = "text", offerAmount = null }) =>
    request(`/chats/${chatId}/messages`, {
      method: "POST",
      body: JSON.stringify({ id, clientId: clientId || id, text, type, offerAmount }),
    }),
  makeOffer: (chatId, { amount, note, isFinalPrice = false }) =>
    request(`/chats/${chatId}/offer`, {
      method: "POST",
      body: JSON.stringify({ amount, note, isFinalPrice }),
    }),
  respondOffer: (chatId, { action, counterAmount, note }) =>
    request(`/chats/${chatId}/offer/respond`, {
      method: "POST",
      body: JSON.stringify({ action, counterAmount, note }),
    }),
};

// Web Push Subscriptions API
export const pushApi = {
  getVapidKey: () => request("/push/vapid-public-key"),
  subscribe: (subscription) =>
    request("/push/subscribe", {
      method: "POST",
      body: JSON.stringify(subscription),
    }),
  unsubscribe: (endpoint) =>
    request("/push/unsubscribe", {
      method: "POST",
      body: JSON.stringify({ endpoint }),
    }),
};

// 4. Two-Sided Deals, Verified Payment & Single-Use Handover Pass API
export const dealApi = {
  confirmDeal: (listingId, payload = {}) =>
    request(`/deals/${listingId}/confirm`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createPaymentOrder: (chatId, { buyAtOriginalPrice = false } = {}) =>
    request(`/deals/${chatId}/create-payment-order`, {
      method: "POST",
      body: JSON.stringify({ buyAtOriginalPrice: Boolean(buyAtOriginalPrice) }),
    }),
  verifyPayment: (chatId, { razorpayOrderId, razorpayPaymentId, razorpaySignature }) =>
    request(`/deals/${chatId}/verify-payment`, {
      method: "POST",
      body: JSON.stringify({ razorpayOrderId, razorpayPaymentId, razorpaySignature }),
    }),
  redeemPass: (chatId, { passCode }) =>
    request(`/deals/${chatId}/redeem`, {
      method: "POST",
      body: JSON.stringify({ passCode }),
    }),
};

// 5. SAC Store & Essentials API
export const storeApi = {
  getProducts: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/store/products${query ? `?${query}` : ""}`);
  },
  createProduct: (productData) =>
    request("/store/products", {
      method: "POST",
      body: JSON.stringify(productData),
    }),
  updateProduct: (productId, updates) =>
    request(`/store/products/${productId}`, {
      method: "PATCH",
      body: JSON.stringify(updates),
    }),
  getOrders: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/store/orders${query ? `?${query}` : ""}`);
  },
  createPaymentOrder: (paymentData) =>
    request("/store/create-payment-order", {
      method: "POST",
      body: JSON.stringify(paymentData),
    }),
  verifyPayment: (verificationData) =>
    request("/store/verify-payment", {
      method: "POST",
      body: JSON.stringify(verificationData),
    }),
  createOrder: (orderData) =>
    request("/store/orders", {
      method: "POST",
      body: JSON.stringify(orderData),
    }),
  confirmCounterPayment: (orderId) =>
    request(`/store/orders/${orderId}/confirm-payment`, {
      method: "PATCH",
      body: JSON.stringify({}),
    }),
  markReady: (orderId) =>
    request(`/store/orders/${orderId}/ready`, {
      method: "PATCH",
      body: JSON.stringify({}),
    }),
  verifyPickup: (orderId, pickupCode, qrPayload) =>
    request(`/store/orders/${orderId || "verify"}/pickup`, {
      method: "PATCH",
      body: JSON.stringify({ pickupCode, qrPayload }),
    }),
  cancelOrder: (orderId, { reason, refund = false } = {}) =>
    request(`/store/orders/${orderId}/cancel`, {
      method: "PATCH",
      body: JSON.stringify({ reason, refund }),
    }),
};

// 6. Ratings & Peer Reviews API
export const ratingApi = {
  submitRating: (ratingData) =>
    request("/ratings", {
      method: "POST",
      body: JSON.stringify(ratingData),
    }),
  getUserRatingSummary: (userId) => request(`/ratings/${userId}`),
};

// 7. Safety & Moderation API
export const safetyApi = {
  report: (reportData) =>
    request("/safety/reports", {
      method: "POST",
      body: JSON.stringify(reportData),
    }),
  getBlockedUsers: () => request("/safety/blocks"),
  blockUser: (targetUserId) =>
    request(`/safety/users/${targetUserId}/block`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  unblockUser: (targetUserId) =>
    request(`/safety/users/${targetUserId}/block`, {
      method: "DELETE",
    }),
};

// 8. Upload API
export const uploadApi = {
  uploadSingle: async (file) => {
    const formData = new FormData();
    formData.append("image", file);

    const res = await fetch(`${API_BASE}/upload/single`, {
      method: "POST",
      credentials: "include",
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(extractErrorMessage(data, res));
    return data;
  },
  uploadMultiple: async (files) => {
    const formData = new FormData();
    for (let i = 0; i < files.length; i++) {
      formData.append("images", files[i]);
    }

    const res = await fetch(`${API_BASE}/upload/multiple`, {
      method: "POST",
      credentials: "include",
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(extractErrorMessage(data, res));
    return data;
  },
};

// 9. Wishlist API
export const wishlistApi = {
  getWishlist: () => request("/wishlist"),
  saveItem: (listingId) =>
    request("/wishlist", {
      method: "POST",
      body: JSON.stringify({ listingId }),
    }),
  removeItem: (listingId) =>
    request(`/wishlist/${listingId}`, {
      method: "DELETE",
    }),
};

// 10. Users & Reviews API
export const userApi = {
  getProfile: (id) => request(`/users/${id}`),
  updateProfile: (id, updates) =>
    request(`/users/${id}`, {
      method: "PUT",
      body: JSON.stringify(updates),
    }),
  getRatings: (id) => request(`/users/${id}/ratings`),
  deleteMyAccount: () => request("/users/me", { method: "DELETE" }),
};

// 11. Admin Moderation API
export const adminApi = {
  getStats: () => request("/admin/stats"),
  getReports: (status) =>
    request(
      `/admin/reports${status && status !== "All" ? `?status=${encodeURIComponent(status)}` : ""}`
    ),
  updateReport: (id, payload) =>
    request(`/admin/reports/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  getListings: (search) =>
    request(`/admin/listings${search ? `?search=${encodeURIComponent(search)}` : ""}`),
  setListingVisibility: (id, { isHidden, reason }) =>
    request(`/admin/listings/${id}/visibility`, {
      method: "PATCH",
      body: JSON.stringify({ isHidden, reason }),
    }),
  getUsers: () => request("/admin/users"),
  banUser: (id, { isBanned, reason }) =>
    request(`/admin/users/${id}/ban`, {
      method: "PATCH",
      body: JSON.stringify({ isBanned, reason }),
    }),
  getUserHistory: (id) => request(`/admin/users/${id}/history`),
  resetStorePasscode: (newPasscode) =>
    request("/admin/store/reset-passcode", {
      method: "POST",
      body: JSON.stringify({ newPasscode }),
    }),
};
