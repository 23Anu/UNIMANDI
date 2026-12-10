import React, { createContext, useContext, useState, useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "./AuthContext";
import { storeApi } from "../services/api";
import { trackOncePerUser } from "../utils/analytics";

const StoreContext = createContext();
const OFFLINE_PASSES_KEY = "unimandi_offline_passes_v1";

const readCachedOrders = (userId) => {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`${OFFLINE_PASSES_KEY}_${userId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const StoreProvider = ({ children }) => {
  const { currentUser } = useAuth();
  const queryClient = useQueryClient();
  const [activePickupPass, setActivePickupPass] = useState(null);

  const productsQuery = useQuery({
    queryKey: ["store", "products"],
    queryFn: () => storeApi.getProducts(),
    enabled: Boolean(currentUser),
    staleTime: 30_000,
  });

  const ordersQuery = useQuery({
    queryKey: ["store", "orders", currentUser?.id],
    queryFn: () => storeApi.getOrders(),
    enabled: Boolean(currentUser),
    staleTime: 15_000,
  });

  const products = productsQuery.data?.products || [];
  const orders = useMemo(() => {
    if (Array.isArray(ordersQuery.data?.orders)) {
      return ordersQuery.data.orders;
    }
    return readCachedOrders(currentUser?.id);
  }, [ordersQuery.data?.orders, currentUser?.id]);

  // Cache orders offline so pickup passes stay readable in SAC basements
  useEffect(() => {
    if (!currentUser?.id || !Array.isArray(ordersQuery.data?.orders)) return;
    try {
      localStorage.setItem(
        `${OFFLINE_PASSES_KEY}_${currentUser.id}`,
        JSON.stringify(ordersQuery.data.orders)
      );
    } catch {
      /* ignore storage quota errors */
    }
  }, [ordersQuery.data?.orders, currentUser?.id]);

  const setOrdersCache = (updater) => {
    queryClient.setQueryData(["store", "orders", currentUser?.id], (old) => {
      const prevOrders = old?.orders || [];
      const nextOrders = typeof updater === "function" ? updater(prevOrders) : updater;
      return { ...(old || {}), orders: nextOrders };
    });
  };

  const setProductsCache = (updater) => {
    queryClient.setQueryData(["store", "products"], (old) => {
      const prevProducts = old?.products || [];
      const nextProducts = typeof updater === "function" ? updater(prevProducts) : updater;
      return { ...(old || {}), products: nextProducts };
    });
  };

  const refreshStore = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["store", "products"] }),
      currentUser ? queryClient.invalidateQueries({ queryKey: ["store", "orders"] }) : Promise.resolve(),
    ]);
  };

  const createCounterUpiOrder = async (cartItems, pickupSlot) => {
    const items = cartItems.map((ci) => ({ productId: ci.productId, quantity: ci.quantity }));
    const res = await storeApi.createOrder({
      items,
      paymentMethod: "counter_upi",
      ...(pickupSlot ? { pickupSlot } : {}),
    });
    const newOrder = res.order;
    setOrdersCache((prev) => [newOrder, ...prev]);
    trackOncePerUser(currentUser?.id, "first_store_order", { method: "counter_upi" });
    return newOrder;
  };

  const verifyRazorpayOrder = async ({
    orderId,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  }) => {
    const res = await storeApi.verifyPayment({
      orderId,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    });
    const finalized = res.order;
    setOrdersCache((prev) => {
      const exists = prev.some((o) => o.id === finalized.id);
      return exists ? prev.map((o) => (o.id === finalized.id ? finalized : o)) : [finalized, ...prev];
    });
    setActivePickupPass(finalized);
    trackOncePerUser(currentUser?.id, "first_store_order", { method: "razorpay" });
    await refreshStore();
    return finalized;
  };

  const confirmCounterPayment = async (orderId) => {
    try {
      const res = await storeApi.confirmCounterPayment(orderId);
      const updated = res.order;
      setOrdersCache((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      await refreshStore();
      return { success: true, message: res.message, order: updated };
    } catch (err) {
      return { success: false, message: err.message || "Failed to confirm payment." };
    }
  };

  const markOrderReady = async (orderId) => {
    try {
      const res = await storeApi.markReady(orderId);
      const updated = res.order;
      setOrdersCache((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      return { success: true, message: res.message, order: updated };
    } catch (err) {
      return { success: false, message: err.message || "Failed to mark order ready." };
    }
  };

  const verifyAndDispenseOrder = async (pickupCode, qrPayload = null) => {
    const code = pickupCode ? pickupCode.trim().toUpperCase() : undefined;
    try {
      const res = await storeApi.verifyPickup("verify", code, qrPayload || code);
      const verifiedOrder = res.order;
      setOrdersCache((prev) => prev.map((o) => (o.id === verifiedOrder.id ? verifiedOrder : o)));
      return {
        success: true,
        message: res.message || `Verified! Handed over to ${verifiedOrder.studentName}`,
        order: verifiedOrder,
      };
    } catch (err) {
      return {
        success: false,
        message: err.message || "Invalid or already used pickup code.",
      };
    }
  };

  const cancelStoreOrder = async (orderId, { reason, refund = false } = {}) => {
    try {
      const res = await storeApi.cancelOrder(orderId, { reason, refund });
      const updated = res.order;
      setOrdersCache((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      await refreshStore();
      return { success: true, message: res.message, order: updated };
    } catch (err) {
      return { success: false, message: err.message || "Failed to cancel order." };
    }
  };

  const addStoreProduct = async (newProductData) => {
    const res = await storeApi.createProduct(newProductData);
    const newProduct = res.product;
    setProductsCache((prev) => [newProduct, ...prev]);
    return newProduct;
  };

  const updateStoreProduct = async (id, updates) => {
    setProductsCache((prev) => prev.map((p) => (p.id === id ? { ...p, ...updates } : p)));
    try {
      const res = await storeApi.updateProduct(id, updates);
      if (res?.product) {
        setProductsCache((prev) => prev.map((p) => (p.id === id ? res.product : p)));
      }
    } catch (err) {
      console.warn("Store product update warning:", err.message);
      await refreshStore();
    }
  };

  const deleteStoreProduct = (id) => {
    setProductsCache((prev) => prev.filter((p) => p.id !== id));
  };

  const studentOrders = currentUser
    ? orders.filter((o) => o.studentId === currentUser.id)
    : [];

  return (
    <StoreContext.Provider
      value={{
        products,
        orders,
        studentOrders,
        isLoading: productsQuery.isLoading || (Boolean(currentUser) && ordersQuery.isLoading),
        isError: productsQuery.isError || (Boolean(currentUser) && ordersQuery.isError),
        error: productsQuery.error || ordersQuery.error,
        activePickupPass,
        setActivePickupPass,
        createCounterUpiOrder,
        verifyRazorpayOrder,
        confirmCounterPayment,
        markOrderReady,
        verifyAndDispenseOrder,
        cancelStoreOrder,
        addStoreProduct,
        updateStoreProduct,
        deleteStoreProduct,
        refreshStore,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => useContext(StoreContext);
