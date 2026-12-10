import crypto from "crypto";
import { products, orders, webhookEvents, saveDB } from "../../data/store.js";
import { RepoError } from "../errors.js";
import {
  generateCryptographicPickupCode,
  hashPickupCode,
  normalizePickupCode,
} from "../../utils/pickupCode.js";

// Serialize order/stock/webhook mutations in JSON mode
let storeLock = Promise.resolve();
const withStoreLock = async (fn) => {
  const prev = storeLock;
  let release;
  storeLock = new Promise((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
};

const mergeCartQuantities = (items) => {
  const byId = new Map();
  for (const item of items) {
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      throw new RepoError(400, "INVALID_QUANTITY", "Item quantity must be a positive integer.");
    }
    byId.set(item.productId, (byId.get(item.productId) || 0) + qty);
  }
  return byId;
};

export const storeRepo = {
  async listProducts({ category, search } = {}) {
    let filtered = [...products];
    if (category && category !== "All") {
      filtered = filtered.filter((p) => p.category.toLowerCase() === category.toLowerCase());
    }
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter(
        (p) => p.name.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q)
      );
    }
    return filtered;
  },

  async createProduct(data) {
    const stockCount = data.stockCount !== undefined ? Number(data.stockCount) : 50;
    const newProduct = {
      id: `sac_prod_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      name: data.name,
      category: data.category,
      price: Number(data.price),
      originalPrice: data.originalPrice ? Number(data.originalPrice) : Number(data.price),
      inStock: stockCount > 0,
      stockCount,
      unit: data.unit || "piece",
      image:
        data.image ||
        "https://images.unsplash.com/photo-1583485088034-697b5bc54ccd?w=600&auto=format&fit=crop&q=80",
      description: data.description || "",
      isBestseller: false,
      createdAt: new Date().toISOString(),
    };
    products.push(newProduct);
    saveDB();
    return newProduct;
  },

  async updateProduct(id, updates) {
    return withStoreLock(async () => {
      const prod = products.find((p) => p.id === id);
      if (!prod) throw new RepoError(404, "PRODUCT_NOT_FOUND", "Store product not found.");

      if (updates.name !== undefined) prod.name = updates.name;
      if (updates.category !== undefined) prod.category = updates.category;
      if (updates.price !== undefined) prod.price = Number(updates.price);
      if (updates.originalPrice !== undefined) prod.originalPrice = updates.originalPrice;
      if (updates.description !== undefined) prod.description = updates.description;
      if (updates.stockCount !== undefined) {
        const nextStock = Math.max(0, Number(updates.stockCount));
        prod.stockCount = nextStock;
        prod.inStock = nextStock > 0;
      } else if (updates.inStock !== undefined) {
        prod.inStock = Boolean(updates.inStock);
      }
      prod.updatedAt = new Date().toISOString();
      saveDB();
      return prod;
    });
  },

  async calculateOrderFromItems(items) {
    const merged = mergeCartQuantities(items);
    const pricedItems = [];
    let totalAmount = 0;

    for (const [productId, quantity] of merged.entries()) {
      const prod = products.find((p) => p.id === productId);
      if (!prod) {
        throw new RepoError(404, "PRODUCT_NOT_FOUND", `Store product not found: ${productId}`);
      }
      if (!prod.inStock || (prod.stockCount ?? 0) < quantity) {
        throw new RepoError(
          400,
          "INSUFFICIENT_STOCK",
          `Insufficient stock for "${prod.name}" (available: ${prod.stockCount ?? 0}).`
        );
      }
      const lineTotal = Number(prod.price) * quantity;
      totalAmount += lineTotal;
      pricedItems.push({
        productId: prod.id,
        name: prod.name,
        price: Number(prod.price),
        unit: prod.unit || "piece",
        quantity,
      });
    }

    return { pricedItems, totalAmount };
  },

  async listOrders({ studentId, status } = {}) {
    let filtered = [...orders];
    if (studentId) {
      filtered = filtered.filter((o) => o.studentId === studentId);
    }
    if (status) {
      filtered = filtered.filter((o) => o.status.toLowerCase() === status.toLowerCase());
    }
    filtered.sort((a, b) => new Date(b.placedAt) - new Date(a.placedAt));
    return filtered;
  },

  async findOrderById(id) {
    return orders.find((o) => o.id === id) || null;
  },

  async createPendingOrder({
    studentId,
    studentName,
    studentRoll,
    studentBranch,
    items,
    totalAmount,
    paymentMethod,
    pickupSlot,
    razorpayOrderId = null,
    note = "Order created awaiting payment confirmation",
  }) {
    return withStoreLock(async () => {
      const now = new Date().toISOString();
      const newOrder = {
        id: `ord_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
        pickupCode: null,
        pickupCodeHash: null,
        razorpayOrderId,
        studentId,
        studentName: studentName || "Campus Student",
        studentRoll: studentRoll || "",
        studentBranch: studentBranch || "",
        items,
        totalAmount: Number(totalAmount),
        status: "pending_payment",
        paymentStatus: "pending_payment",
        paymentMethod,
        paymentId: "",
        placedAt: now,
        pickupSlot: pickupSlot || "Today, Counter Pickup (SAC Counter #2)",
        pickupLocation: "UniMandi SAC Central Store Counter #2",
        qrDataPayload: null,
        statusHistory: [{ status: "pending_payment", at: now, note }],
      };

      orders.unshift(newOrder);
      saveDB();
      return newOrder;
    });
  },

  async attachRazorpayOrderId(orderId, razorpayOrderId) {
    return withStoreLock(async () => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return null;
      order.razorpayOrderId = razorpayOrderId;
      saveDB();
      return order;
    });
  },

  async finalizePaidOrder({
    orderId = null,
    razorpayOrderId = null,
    paymentId = "",
    eventId = null,
    paidAmountPaise = null,
    currency = null,
    paymentStatus = null,
    note = "Payment verified",
  }) {
    return withStoreLock(async () => {
      if (eventId && webhookEvents.some((e) => e.eventId === eventId)) {
        const existingOrder = orders.find(
          (o) => (orderId && o.id === orderId) || (razorpayOrderId && o.razorpayOrderId === razorpayOrderId)
        );
        return { duplicate: true, order: existingOrder || null };
      }

      const order = orders.find(
        (o) =>
          (orderId && o.id === orderId) ||
          (razorpayOrderId && o.razorpayOrderId === razorpayOrderId)
      );

      if (!order) {
        throw new RepoError(404, "ORDER_NOT_FOUND", "Order not found.");
      }

      if (currency && currency !== "INR") {
        throw new RepoError(400, "WEBHOOK_CURRENCY_MISMATCH", "Payment currency does not match INR.");
      }
      if (paidAmountPaise !== null && paidAmountPaise !== undefined) {
        const expectedPaise = Math.round(Number(order.totalAmount || 0) * 100);
        if (Number(paidAmountPaise) !== expectedPaise) {
          throw new RepoError(400, "WEBHOOK_AMOUNT_MISMATCH", "Webhook payment amount does not match order total.");
        }
      }
      if (paymentStatus && paymentStatus !== "captured") {
        throw new RepoError(409, "PAYMENT_NOT_CAPTURED", `Payment status is "${paymentStatus}".`);
      }

      if (["paid", "ready", "picked_up", "Ready for Pickup", "Picked Up / Completed"].includes(order.status)) {
        if (eventId) {
          webhookEvents.push({ eventId, orderId: order.id, processedAt: new Date().toISOString() });
          saveDB();
        }
        return { alreadyPaid: true, order };
      }

      if (["cancelled", "refunded"].includes(order.status)) {
        throw new RepoError(400, "ORDER_CANCELLED", "Cannot finalize a cancelled or refunded order.");
      }

      // Check stock atomically before decrementing
      for (const item of order.items) {
        const prod = products.find((p) => p.id === item.productId);
        if (!prod || (prod.stockCount ?? 0) < item.quantity) {
          throw new RepoError(
            409,
            "INSUFFICIENT_STOCK",
            `Insufficient stock to fulfill "${item.name}".`
          );
        }
      }

      for (const item of order.items) {
        const prod = products.find((p) => p.id === item.productId);
        prod.stockCount = Math.max(0, prod.stockCount - item.quantity);
        prod.inStock = prod.stockCount > 0;
      }

      const pickupCode = generateCryptographicPickupCode();
      const pickupCodeHash = hashPickupCode(pickupCode);
      const now = new Date().toISOString();

      order.pickupCode = pickupCode;
      order.pickupCodeHash = pickupCodeHash;
      order.qrDataPayload = `UNIMANDI-SAC-${pickupCode}-${order.id}`;
      order.paymentId = paymentId || order.paymentId;
      order.paymentStatus = "paid";
      order.status = "ready";
      order.statusHistory = [
        ...(order.statusHistory || []),
        { status: "paid", at: now, note },
        { status: "ready", at: now, note: "Pickup pass generated" },
      ];

      if (eventId) {
        webhookEvents.push({ eventId, orderId: order.id, processedAt: now });
      }

      saveDB();
      return { duplicate: false, alreadyPaid: false, order };
    });
  },

  async verifyPickup({ id, pickupCode, qrPayload }) {
    return withStoreLock(async () => {
      const normalized = pickupCode ? normalizePickupCode(pickupCode) : "";
      const codeHash = normalized ? hashPickupCode(normalized) : "";

      const order = orders.find(
        (o) =>
          (id && id !== "verify" && o.id === id) ||
          (codeHash && o.pickupCodeHash === codeHash) ||
          (normalized && o.pickupCode === normalized) ||
          (pickupCode && o.pickupCode === pickupCode.trim().toUpperCase()) ||
          (qrPayload && o.qrDataPayload === qrPayload)
      );

      if (!order) {
        throw new RepoError(
          404,
          "ORDER_NOT_FOUND",
          "Order not found with provided QR or Pickup Code."
        );
      }

      if (order.status === "pending_payment") {
        throw new RepoError(
          400,
          "PAYMENT_PENDING",
          "Payment has not been confirmed for this order yet."
        );
      }

      if (order.status === "picked_up" || order.status === "Picked Up / Completed") {
        throw new RepoError(
          400,
          "ORDER_ALREADY_PICKED_UP",
          "This pickup code has already been used and cannot be reused!"
        );
      }

      if (order.status === "cancelled" || order.status === "refunded") {
        throw new RepoError(
          400,
          "ORDER_CANCELLED",
          "This order has been cancelled or refunded."
        );
      }

      const now = new Date().toISOString();
      order.status = "picked_up";
      order.completedAt = now;
      order.statusHistory = [
        ...(order.statusHistory || []),
        { status: "picked_up", at: now, note: "Verified and dispensed at SAC counter" },
      ];
      saveDB();
      return order;
    });
  },

  async cancelOrRefundOrder({ id, reason = "Cancelled by store operator", refund = false, refundId = null }) {
    return withStoreLock(async () => {
      const order = orders.find((o) => o.id === id);
      if (!order) {
        throw new RepoError(404, "ORDER_NOT_FOUND", "Order not found.");
      }

      if (order.status === "picked_up" || order.status === "Picked Up / Completed") {
        throw new RepoError(400, "ALREADY_PICKED_UP", "Cannot cancel an order that was already picked up.");
      }

      if (order.status === "cancelled" || order.status === "refunded") {
        throw new RepoError(400, "ALREADY_CANCELLED", "Order is already cancelled or refunded.");
      }

      const wasStockDecremented = ["paid", "ready", "Ready for Pickup"].includes(order.status);
      if (wasStockDecremented) {
        for (const item of order.items) {
          const prod = products.find((p) => p.id === item.productId);
          if (prod) {
            prod.stockCount = (prod.stockCount || 0) + item.quantity;
            prod.inStock = prod.stockCount > 0;
          }
        }
      }

      const now = new Date().toISOString();
      const nextStatus = refund ? "refunded" : "cancelled";
      order.status = nextStatus;
      order.cancelReason = reason;
      order.cancelledAt = now;
      if (refund) {
        order.paymentStatus = "refunded";
        order.refundedAt = now;
        if (refundId) order.refundId = refundId;
      }
      order.statusHistory = [
        ...(order.statusHistory || []),
        { status: nextStatus, at: now, note: reason },
      ];

      saveDB();
      return order;
    });
  },

  async markOrderReady(id, note = "Order packed and ready at SAC Counter #2") {
    return withStoreLock(async () => {
      const order = orders.find((o) => o.id === id);
      if (!order) throw new RepoError(404, "ORDER_NOT_FOUND", "Order not found.");
      if (order.status === "pending_payment") {
        throw new RepoError(400, "PAYMENT_REQUIRED", "Order must be paid before marking ready.");
      }
      if (order.status === "picked_up" || order.status === "cancelled" || order.status === "refunded") {
        throw new RepoError(400, "INVALID_STATUS", `Cannot mark ${order.status} order as ready.`);
      }
      const now = new Date().toISOString();
      order.status = "ready";
      order.statusHistory = [...(order.statusHistory || []), { status: "ready", at: now, note }];
      saveDB();
      return order;
    });
  },
};
