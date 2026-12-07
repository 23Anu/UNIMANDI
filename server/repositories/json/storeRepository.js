import { products, orders, saveDB } from "../../data/store.js";
import { RepoError } from "../errors.js";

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
    const newProduct = {
      id: `sac_prod_${Date.now()}`,
      name: data.name,
      category: data.category,
      price: Number(data.price),
      originalPrice: data.originalPrice ? Number(data.originalPrice) : Number(data.price),
      inStock: data.stockCount === undefined ? true : Number(data.stockCount) > 0,
      stockCount: data.stockCount !== undefined ? Number(data.stockCount) : 50,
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

  async createOrder(orderData) {
    const newOrder = {
      id: `ord_${Date.now()}`,
      pickupCode: orderData.pickupCode,
      studentId: orderData.studentId,
      studentName: orderData.studentName,
      studentRoll: orderData.studentRoll || "",
      studentBranch: orderData.studentBranch || "",
      items: orderData.items,
      totalAmount: Number(orderData.totalAmount),
      status: "Ready for Pickup",
      placedAt: new Date().toISOString(),
      pickupSlot: "Today, Counter Pickup (SAC Counter #2)",
      pickupLocation: "UniMandi SAC Central Store Counter #2",
      qrDataPayload: orderData.qrDataPayload,
      paymentMethod: orderData.paymentMethod || "Razorpay UPI",
      paymentId: orderData.paymentId || `pay_sim_${Date.now()}`,
      paymentStatus: "Paid & Verified",
    };

    orders.unshift(newOrder);

    orderData.items.forEach((item) => {
      const prod = products.find((p) => p.id === item.productId);
      if (prod && prod.stockCount !== undefined) {
        prod.stockCount = Math.max(0, prod.stockCount - item.quantity);
        prod.inStock = prod.stockCount > 0;
      }
    });

    saveDB();
    return newOrder;
  },

  async verifyPickup({ id, pickupCode, qrPayload }) {
    const order = orders.find(
      (o) =>
        o.id === id ||
        (pickupCode &&
          (o.pickupCode === pickupCode ||
            o.pickupCode === `UM-${pickupCode}` ||
            o.pickupCode === `KM-${pickupCode}` ||
            o.pickupCode === `TN-${pickupCode}`)) ||
        (qrPayload && o.qrDataPayload === qrPayload)
    );

    if (!order) {
      throw new RepoError(
        404,
        "ORDER_NOT_FOUND",
        "Order not found with provided QR or Pickup Code."
      );
    }

    if (order.status === "Picked Up / Completed") {
      throw new RepoError(
        400,
        "ORDER_ALREADY_PICKED_UP",
        "This order has already been verified and picked up!"
      );
    }

    order.status = "Picked Up / Completed";
    order.completedAt = new Date().toISOString();
    saveDB();
    return order;
  },
};
