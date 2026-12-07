import React, { createContext, useContext, useState, useEffect } from "react";
import { useAuth } from "./AuthContext";
import { storeApi } from "../services/api";

const StoreContext = createContext();

export const StoreProvider = ({ children }) => {
  const { currentUser } = useAuth();

  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [activePickupPass, setActivePickupPass] = useState(null);

  // Fetch products and orders from backend API (source of truth)
  const fetchStoreData = async () => {
    try {
      const [prodRes, orderRes] = await Promise.all([
        storeApi.getProducts().catch(() => ({ products: [] })),
        currentUser ? storeApi.getOrders().catch(() => ({ orders: [] })) : Promise.resolve({ orders: [] }),
      ]);

      if (Array.isArray(prodRes.products)) {
        setProducts(prodRes.products);
      }
      if (Array.isArray(orderRes.orders)) {
        setOrders(orderRes.orders);
      }
    } catch (err) {
      console.warn("Store data fetch error:", err.message);
    }
  };

  useEffect(() => {
    fetchStoreData();
  }, [currentUser?.id]);

  // Pay at Counter (UPI): creates pending_payment order (no pickup pass until merchant confirms payment)
  const createCounterUpiOrder = async (cartItems) => {
    const items = cartItems.map((ci) => ({ productId: ci.productId, quantity: ci.quantity }));
    const res = await storeApi.createOrder({ items, paymentMethod: "counter_upi" });
    const newOrder = res.order;
    setOrders((prev) => [newOrder, ...prev]);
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
    setOrders((prev) => {
      const exists = prev.some((o) => o.id === finalized.id);
      return exists ? prev.map((o) => (o.id === finalized.id ? finalized : o)) : [finalized, ...prev];
    });
    setActivePickupPass(finalized);
    await fetchStoreData();
    return finalized;
  };

  // Merchant confirms counter UPI payment -> issues pickup pass
  const confirmCounterPayment = async (orderId) => {
    try {
      const res = await storeApi.confirmCounterPayment(orderId);
      const updated = res.order;
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      await fetchStoreData();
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
      setOrders((prev) => prev.map((o) => (o.id === verifiedOrder.id ? verifiedOrder : o)));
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
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      await fetchStoreData();
      return { success: true, message: res.message, order: updated };
    } catch (err) {
      return { success: false, message: err.message || "Failed to cancel order." };
    }
  };

  const addStoreProduct = async (newProductData) => {
    const res = await storeApi.createProduct(newProductData);
    const newProduct = res.product;
    setProducts((prev) => [newProduct, ...prev]);
    return newProduct;
  };

  const updateStoreProduct = (id, updates) => {
    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, ...updates } : p)));
  };

  const deleteStoreProduct = (id) => {
    setProducts((prev) => prev.filter((p) => p.id !== id));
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
        refreshStore: fetchStoreData,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => useContext(StoreContext);
