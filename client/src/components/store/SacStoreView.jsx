import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  Store,
  ShoppingBag,
  QrCode,
  ShieldCheck,
  Plus,
  Minus,
  Trash2,
  MapPin,
  Clock,
  X,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { useStore } from "../../context/StoreContext";
import { useAuth } from "../../context/AuthContext";
import { storeApi } from "../../services/api";
import { loadRazorpayScript } from "../../utils/loadRazorpay";
import { PickupPassModal } from "./PickupPassModal";
import { Badge, Button, Card, Chip, EmptyState, ListingGridSkeleton } from "../ui";

const STORE_CATEGORIES = [
  "All",
  "Drawing & Drafting",
  "Lab Records & Manuals",
  "Notebooks & Stationery",
  "Electronics & Tech",
];

const PICKUP_SLOTS = [
  "Today, 12:30 PM – 1:30 PM (Lunch)",
  "Today, 4:30 PM – 6:00 PM (Evening)",
  "Tomorrow, 9:30 AM – 11:00 AM",
  "Immediate Counter Pickup (SAC Counter #2)",
];

export const SacStoreView = () => {
  const { currentUser } = useAuth();
  const {
    products,
    isLoading,
    isError,
    error,
    refreshStore,
    createCounterUpiOrder,
    verifyRazorpayOrder,
    studentOrders,
    activePickupPass,
    setActivePickupPass,
  } = useStore();

  const [selectedCategory, setSelectedCategory] = useState("All");
  const [cart, setCart] = useState([]);
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);
  const [pickupSlot, setPickupSlot] = useState(PICKUP_SLOTS[0]);
  const [paymentMethod, setPaymentMethod] = useState("razorpay");

  // Payment-state machine: "idle" | "processing" | "success" | "failed"
  const [paymentState, setPaymentState] = useState("idle");
  const [completedOrder, setCompletedOrder] = useState(null);
  const [checkoutError, setCheckoutError] = useState("");
  const [selectedPassToView, setSelectedPassToView] = useState(null);

  const filteredProducts = products.filter((p) => {
    if (selectedCategory !== "All" && p.category !== selectedCategory) {
      return false;
    }
    return true;
  });

  const addToCart = (product) => {
    const maxStock = Number(product.stockCount ?? 0);
    if (!product.inStock || maxStock <= 0) return;

    setCart((prev) => {
      const existing = prev.find((item) => item.productId === product.id);
      if (existing) {
        if (existing.quantity >= maxStock) return prev;
        return prev.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          price: Number(product.price),
          unit: product.unit,
          image: product.image,
          maxStock,
          quantity: 1,
        },
      ];
    });
  };

  const updateQuantity = (productId, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId === productId) {
            const nextQty = item.quantity + delta;
            if (nextQty <= 0) return null;
            if (item.maxStock && nextQty > item.maxStock) return item;
            return { ...item, quantity: nextQty };
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  const removeFromCart = (productId) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const totalCartAmount = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const totalCartItemsCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const openCartDrawer = () => {
    setPaymentState("idle");
    setCheckoutError("");
    setIsCartDrawerOpen(true);
  };

  const handleCheckout = async (e) => {
    e?.preventDefault();
    if (cart.length === 0) return;

    setCheckoutError("");
    setPaymentState("processing");

    try {
      if (paymentMethod === "counter_upi") {
        const pendingOrder = await createCounterUpiOrder(cart, pickupSlot);
        setCart([]);
        setCompletedOrder(pendingOrder);
        setPaymentState("success");
        return;
      }

      const [payRes, rzpLoaded] = await Promise.all([
        storeApi.createPaymentOrder({
          items: cart.map((c) => ({ productId: c.productId, quantity: c.quantity })),
          pickupSlot,
        }),
        loadRazorpayScript(),
      ]);

      const razorpayKeyId = payRes.keyId || import.meta.env.VITE_RAZORPAY_KEY_ID;
      if (!payRes.razorpayOrderId || !rzpLoaded || !window.Razorpay || !razorpayKeyId) {
        throw new Error(
          "Online Razorpay checkout is unavailable right now. Retry or switch to Pay at Counter (UPI)."
        );
      }

      const options = {
        key: razorpayKeyId,
        amount: payRes.amount,
        currency: payRes.currency || "INR",
        name: "UniMandi SAC Store",
        description: `${totalCartItemsCount} items • ${pickupSlot}`,
        order_id: payRes.razorpayOrderId,
        prefill: {
          name: currentUser?.name || "Campus Student",
          email: currentUser?.email || "",
          contact: currentUser?.phone || "",
        },
        theme: { color: "#FF8A2A" },
        handler: async (response) => {
          try {
            const finalizedOrder = await verifyRazorpayOrder({
              orderId: payRes.orderId,
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
            setCart([]);
            setCompletedOrder(finalizedOrder);
            setPaymentState("success");
          } catch (err) {
            setCheckoutError(
              err.message || "Payment verification failed. Please retry or contact SAC counter."
            );
            setPaymentState("failed");
          }
        },
        modal: {
          ondismiss: () => {
            setCheckoutError("Payment window was closed before completion.");
            setPaymentState("failed");
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", (resp) => {
        setCheckoutError(resp.error?.description || "Payment declined. Please retry.");
        setPaymentState("failed");
      });
      rzp.open();
    } catch (err) {
      setCheckoutError(err.message || "Checkout failed. Please retry.");
      setPaymentState("failed");
    }
  };

  return (
    <div className="space-y-6 text-left animate-reveal-up pb-16">
      {/* Official SAC Store Header Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-[#1B2A47] text-white p-6 sm:p-8 border border-slate-700 shadow-card">
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FF8A2A] text-white text-[11px] font-bold uppercase tracking-wider shadow-sm">
                <Store className="w-3.5 h-3.5" />
                <span>Official SAC Counter</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold border border-emerald-400/30">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Instant QR Pickup</span>
              </span>
            </div>

            <h1 className="font-heading font-black text-2xl sm:text-3xl text-white tracking-tight">
              UniMandi SAC Store &amp; Stationery
            </h1>

            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              Pre-order lab manuals, mini drafters, notebooks, and calculators online. Choose a pickup slot and flash your Digital QR Pass at SAC Counter #2.
            </p>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 pt-1">
              <span className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#FF8A2A]" />
                <span>SAC Counter #2 (Near Central Canteen)</span>
              </span>
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-slate-300" />
                <span>9:00 AM – 7:30 PM Open</span>
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 w-full md:w-auto shrink-0">
            <Button onClick={openCartDrawer} variant="primary" size="md">
              <ShoppingBag className="w-4 h-4" />
              <span>
                Cart ({totalCartItemsCount}) • ₹{totalCartAmount.toLocaleString("en-IN")}
              </span>
            </Button>
            <Link to="/orders" className="w-full">
              <Button variant="secondary" size="sm" className="w-full">
                <QrCode className="w-4 h-4 text-[#1B2A47]" />
                <span>My Order History ({studentOrders.length})</span>
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Category Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {STORE_CATEGORIES.map((cat) => (
          <Chip
            key={cat}
            selected={selectedCategory === cat}
            onClick={() => setSelectedCategory(cat)}
          >
            {cat}
          </Chip>
        ))}
      </div>

      {/* Product Grid */}
      {isLoading ? (
        <ListingGridSkeleton count={6} />
      ) : isError ? (
        <EmptyState
          isError
          title="Could not load SAC Store catalog"
          message={error?.message || "Failed to fetch store inventory."}
          actionText="Retry"
          onAction={refreshStore}
        />
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          title="No store items in this category"
          message="Try switching back to All categories."
          actionText="Show All Products"
          onAction={() => setSelectedCategory("All")}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredProducts.map((prod) => {
            const cartItem = cart.find((item) => item.productId === prod.id);
            const stockCount = Number(prod.stockCount ?? 0);
            const isOutOfStock = !prod.inStock || stockCount <= 0;
            const isLowStock = !isOutOfStock && stockCount <= 5;

            return (
              <Card key={prod.id} padding="none" className="overflow-hidden flex flex-col justify-between">
                <div>
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                    <img
                      src={prod.image}
                      alt={prod.name}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                    {prod.isBestseller && (
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FF8A2A] text-white shadow-sm">
                        Bestseller
                      </span>
                    )}
                    <div className="absolute top-2.5 right-2.5">
                      {isOutOfStock ? (
                        <Badge variant="danger">Out of Stock</Badge>
                      ) : isLowStock ? (
                        <Badge variant="warning">Only {stockCount} left</Badge>
                      ) : (
                        <Badge variant="success">In Stock ({stockCount})</Badge>
                      )}
                    </div>
                  </div>

                  <div className="p-4 space-y-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                      {prod.category}
                    </span>
                    <h2 className="font-heading font-bold text-base text-[#1B2A47] line-clamp-2">
                      {prod.name}
                    </h2>
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {prod.description}
                    </p>
                    <div className="flex items-baseline gap-2 pt-1">
                      <span className="font-heading font-black text-xl text-[#1B2A47]">
                        ₹{prod.price}
                      </span>
                      {prod.originalPrice && prod.originalPrice > prod.price && (
                        <span className="text-xs text-slate-400 line-through">
                          ₹{prod.originalPrice}
                        </span>
                      )}
                      <span className="text-[10px] font-semibold text-slate-500">
                        /{prod.unit || "piece"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 pt-0">
                  {cartItem ? (
                    <div className="flex items-center justify-between p-1 bg-slate-100 rounded-xl border border-slate-200">
                      <button
                        type="button"
                        aria-label={`Decrease quantity of ${prod.name}`}
                        onClick={() => updateQuantity(prod.id, -1)}
                        className="min-w-[44px] min-h-[40px] rounded-lg bg-white text-[#1B2A47] flex items-center justify-center font-bold hover:bg-slate-200"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="font-bold text-sm text-[#1B2A47]">
                        {cartItem.quantity} in cart
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase quantity of ${prod.name}`}
                        disabled={cartItem.quantity >= stockCount}
                        onClick={() => updateQuantity(prod.id, 1)}
                        className="min-w-[44px] min-h-[40px] rounded-lg bg-[#FF8A2A] hover:bg-[#E57416] text-white flex items-center justify-center font-bold disabled:opacity-50"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <Button
                      variant="primary"
                      disabled={isOutOfStock}
                      onClick={() => addToCart(prod)}
                      className="w-full"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>{isOutOfStock ? "Out of Stock" : "Add to Cart"}</span>
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Floating Cart Bar */}
      {cart.length > 0 && !isCartDrawerOpen && (
        <div className="fixed bottom-16 md:bottom-6 left-4 right-4 max-w-xl mx-auto z-40 animate-reveal-up">
          <div className="p-3.5 bg-[#1B2A47] text-white rounded-2xl shadow-modal border border-slate-700 flex items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold text-slate-300 block">
                {totalCartItemsCount} item{totalCartItemsCount > 1 ? "s" : ""} in SAC cart
              </span>
              <p className="font-heading font-black text-lg text-white">
                ₹{totalCartAmount.toLocaleString("en-IN")}
              </p>
            </div>
            <Button onClick={openCartDrawer} variant="primary" size="sm">
              <ShoppingBag className="w-4 h-4" />
              <span>Open Cart &amp; Checkout</span>
            </Button>
          </div>
        </div>
      )}

      {/* Recent Orders Quick Strip */}
      {studentOrders.length > 0 && (
        <div className="pt-6 border-t border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-heading font-bold text-lg text-[#1B2A47] flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#FF8A2A]" />
              <span>Your SAC Store Pickup Passes</span>
            </h2>
            <Link to="/orders" className="text-xs font-bold text-[#1B2A47] hover:text-[#FF8A2A] underline">
              View All Orders &rarr;
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {studentOrders.slice(0, 4).map((ord) => (
              <Card key={ord.id} padding="sm" className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-black text-sm text-[#1B2A47]">
                      {ord.pickupCode || "Awaiting Payment"}
                    </span>
                    <Badge
                      variant={
                        ord.status === "picked_up" || ord.status === "ready" || ord.status === "paid"
                          ? "success"
                          : ord.status === "pending_payment"
                          ? "warning"
                          : "danger"
                      }
                    >
                      {ord.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 truncate">
                    {(ord.items || []).length} items • ₹{ord.totalAmount} • {ord.pickupSlot || "SAC Counter #2"}
                  </p>
                </div>

                <Button variant="secondary" size="sm" onClick={() => setSelectedPassToView(ord)}>
                  <QrCode className="w-4 h-4 text-[#FF8A2A]" />
                  <span>Pass</span>
                </Button>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* SLIDE-OVER CART DRAWER & CHECKOUT STATES */}
      {isCartDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="SAC Store Cart Drawer"
          className="fixed inset-0 z-50 flex justify-end bg-[#1B2A47]/65 backdrop-blur-xs"
        >
          <div className="fixed inset-0" onClick={() => setIsCartDrawerOpen(false)} aria-hidden="true" />
          <div className="relative z-10 w-full max-w-md bg-[#FDFDFB] h-full shadow-modal border-l border-slate-200 flex flex-col">
            {/* Drawer Header */}
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <Store className="w-5 h-5 text-[#FF8A2A]" />
                <h2 className="font-heading font-bold text-lg text-[#1B2A47]">
                  SAC Store Cart
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close cart drawer"
                onClick={() => setIsCartDrawerOpen(false)}
                className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-100 text-[#1B2A47] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Body based on paymentState */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {paymentState === "processing" && (
                <div className="py-16 text-center space-y-3">
                  <Loader2 className="w-12 h-12 text-[#FF8A2A] animate-spin mx-auto" />
                  <h3 className="font-heading font-bold text-lg text-[#1B2A47]">
                    Processing Order &amp; Payment...
                  </h3>
                  <p className="text-xs text-slate-600">
                    Please do not refresh while we lock stock and generate your pickup pass.
                  </p>
                </div>
              )}

              {paymentState === "success" && completedOrder && (
                <div className="py-10 text-center space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <h3 className="font-heading font-extrabold text-xl text-[#1B2A47]">
                    {completedOrder.status === "pending_payment"
                      ? "Counter Order Reserved (Unpaid)"
                      : "Payment Verified & Pass Issued!"}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Order <strong>#{completedOrder.id}</strong> for{" "}
                    <strong>{completedOrder.pickupSlot || pickupSlot}</strong>.{" "}
                    {completedOrder.status === "pending_payment" &&
                      "Pay at SAC Counter #2 — the operator will verify payment before issuing your pickup code."}
                  </p>
                  <div className="flex flex-col gap-2.5 pt-2">
                    <Button
                      variant="primary"
                      size="lg"
                      onClick={() => {
                        setIsCartDrawerOpen(false);
                        setSelectedPassToView(completedOrder);
                      }}
                    >
                      <QrCode className="w-4 h-4" />
                      <span>Open Digital Pickup Pass</span>
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setPaymentState("idle");
                        setIsCartDrawerOpen(false);
                      }}
                    >
                      Continue Browsing
                    </Button>
                  </div>
                </div>
              )}

              {paymentState === "failed" && (
                <div className="py-10 text-center space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
                    <AlertTriangle className="w-9 h-9" />
                  </div>
                  <h3 className="font-heading font-bold text-xl text-[#1B2A47]">
                    Payment Not Completed
                  </h3>
                  <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                    {checkoutError || "Payment failed or was cancelled."}
                  </p>
                  <div className="flex flex-col gap-2.5">
                    <Button variant="primary" size="lg" onClick={handleCheckout}>
                      <RotateCcw className="w-4 h-4" />
                      <span>Retry Checkout</span>
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setPaymentMethod("counter_upi");
                        setPaymentState("idle");
                        setCheckoutError("");
                      }}
                    >
                      Switch to Pay at Counter (UPI)
                    </Button>
                  </div>
                </div>
              )}

              {paymentState === "idle" && (
                <>
                  {cart.length === 0 ? (
                    <EmptyState
                      title="Your cart is empty"
                      message="Add notebooks, lab manuals, or drawing kits from the store grid."
                      actionText="Browse Items"
                      onAction={() => setIsCartDrawerOpen(false)}
                    />
                  ) : (
                    <>
                      {/* Cart Items */}
                      <div className="space-y-2.5">
                        {cart.map((item) => (
                          <div
                            key={item.productId}
                            className="p-3 rounded-2xl bg-white border border-slate-200 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-heading font-bold text-xs text-[#1B2A47] truncate">
                                {item.name}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                ₹{item.price} × {item.quantity} ={" "}
                                <strong className="text-[#1B2A47]">
                                  ₹{item.price * item.quantity}
                                </strong>
                              </p>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label="Decrease item"
                                onClick={() => updateQuantity(item.productId, -1)}
                                className="w-8 h-8 rounded-lg bg-slate-100 text-[#1B2A47] flex items-center justify-center font-bold"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Increase item"
                                onClick={() => updateQuantity(item.productId, 1)}
                                className="w-8 h-8 rounded-lg bg-slate-100 text-[#1B2A47] flex items-center justify-center font-bold"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Remove item"
                                onClick={() => removeFromCart(item.productId)}
                                className="w-8 h-8 rounded-lg text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Pickup Time Slot Selector */}
                      <div className="space-y-2 pt-2 border-t border-slate-200">
                        <label
                          htmlFor="pickup-slot-select"
                          className="block text-xs font-bold text-[#1B2A47]"
                        >
                          Select Pickup Time Slot (SAC Counter #2)
                        </label>
                        <select
                          id="pickup-slot-select"
                          value={pickupSlot}
                          onChange={(e) => setPickupSlot(e.target.value)}
                          className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-[#1B2A47]"
                        >
                          {PICKUP_SLOTS.map((slot) => (
                            <option key={slot} value={slot}>
                              {slot}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Payment Method */}
                      <div className="space-y-2 pt-2 border-t border-slate-200">
                        <span className="block text-xs font-bold text-[#1B2A47]">
                          Payment Method
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          {[
                            {
                              id: "razorpay",
                              label: "Razorpay Online",
                              sub: "Instant QR pass",
                            },
                            {
                              id: "counter_upi",
                              label: "Pay at Counter",
                              sub: "Pay & verify at SAC #2",
                            },
                          ].map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setPaymentMethod(m.id)}
                              className={`min-h-[48px] p-2.5 rounded-xl border text-left transition-all ${
                                paymentMethod === m.id
                                  ? "bg-[#1B2A47] text-white border-[#1B2A47]"
                                  : "bg-white text-[#1B2A47] border-slate-200"
                              }`}
                            >
                              <span className="font-bold text-xs block">{m.label}</span>
                              <span
                                className={`text-[10px] ${
                                  paymentMethod === m.id ? "text-slate-300" : "text-slate-500"
                                }`}
                              >
                                {m.sub}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Order Summary */}
                      <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-1.5 text-xs">
                        <div className="flex justify-between text-slate-600">
                          <span>Items ({totalCartItemsCount})</span>
                          <span>₹{totalCartAmount.toLocaleString("en-IN")}</span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>SAC Pickup Fee</span>
                          <span className="text-emerald-700 font-bold">FREE</span>
                        </div>
                        <div className="flex justify-between font-heading font-black text-base text-[#1B2A47] pt-2 border-t border-slate-100">
                          <span>Total Payable</span>
                          <span className="text-[#FF8A2A]">
                            ₹{totalCartAmount.toLocaleString("en-IN")}
                          </span>
                        </div>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>

            {paymentState === "idle" && cart.length > 0 && (
              <div className="p-4 bg-white border-t border-slate-200">
                <Button onClick={handleCheckout} variant="primary" size="lg" className="w-full">
                  <QrCode className="w-4 h-4" />
                  <span>
                    {paymentMethod === "counter_upi"
                      ? `Place Counter Order (₹${totalCartAmount})`
                      : `Pay ₹${totalCartAmount} with Razorpay`}
                  </span>
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      <PickupPassModal
        isOpen={Boolean(selectedPassToView || activePickupPass)}
        order={selectedPassToView || activePickupPass}
        onClose={() => {
          setSelectedPassToView(null);
          setActivePickupPass(null);
        }}
      />
    </div>
  );
};
