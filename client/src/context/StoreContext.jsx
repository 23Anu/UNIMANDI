import React, { createContext, useContext, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "./AuthContext";
import { storeApi } from "../services/api";

const StoreContext = createContext();

export const StoreProvider = ({ children }) => {
  const { currentUser } = useAuth();
  const queryClient = useQueryClient();
  const [activePickupPass, setActivePickupPass] = useState(null);

  const productsQuery = useQuery({
    queryKey: ["store", "products"],
    queryFn: () => storeApi.getProducts(),
    staleTime: 30_000,
  });

  const ordersQuery = useQuery({
    queryKey: ["store", "orders", currentUser?.id],
    queryFn: () => storeApi.getOrders(),
    enabled: Boolean(currentUser),
    staleTime: 15_000,
  });

  const products = productsQuery.data?.products || [];
  const orders = ordersQuery.data?.orders || [];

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

  // Pay at Counter (UPI): creates pending_payment order (no pickup pass until merchant confirms payment)
  const createCounterUpiOrder = async (cartItems) => {
    const items = cartItems.map((ci) => ({ productId: ci.productId, quantity: ci.quantity }));
    const res = await storeApi.createOrder({ items, paymentMethod: "counter_upi" });
    const newOrder = res.order;
    setOrdersCache((prev) => [newOrder, ...prev]);
    return newOrder;
  };

  // Verify Razorpay signature on server -> marks paid & ready, decrements stock, returns pickup pass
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
    await refreshStore();
    return finalized;
  };

  // Merchant confirms counter UPI payment -> issues pickup pass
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

  // Merchant verifies pickup pass (single-use: ready -> picked_up)
  const verifyAndDispenseOrder = async (pickupCode) => {
    const code = pickupCode.trim().toUpperCase();
    try {
      const res = await storeApi.verifyPickup("verify", code, code);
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

  // Merchant cancels / refunds order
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

  const updateStoreProduct = (id, updates) => {
    setProductsCache((prev) => prev.map((p) => (p.id === id ? { ...p, ...updates } : p)));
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
