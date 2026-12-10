import { query, withTransaction } from "../../config/pg.js";
import { isUuid } from "../../utils/uuid.js";
import { RepoError } from "../errors.js";
import {
  generateCryptographicPickupCode,
  hashPickupCode,
  normalizePickupCode,
} from "../../utils/pickupCode.js";

const mapProductRow = (row) => ({
  id: row.id,
  name: row.name,
  category: row.category,
  price: Number(row.price),
  originalPrice: row.original_price !== null ? Number(row.original_price) : Number(row.price),
  inStock: Boolean(row.in_stock),
  stockCount: Number(row.stock_count),
  unit: row.unit,
  image: row.image,
  description: row.description,
  isBestseller: Boolean(row.is_bestseller),
  createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
});

const mapOrderRow = (row, items = []) => ({
  id: row.id,
  pickupCode: row.pickup_code || null,
  razorpayOrderId: row.razorpay_order_id || null,
  studentId: row.student_id,
  studentName: row.student_name,
  studentRoll: row.student_roll,
  studentBranch: row.student_branch,
  items,
  totalAmount: Number(row.total_amount),
  status: row.status,
  statusHistory: Array.isArray(row.status_history) ? row.status_history : [],
  placedAt: row.placed_at instanceof Date ? row.placed_at.toISOString() : row.placed_at,
  completedAt:
    row.completed_at instanceof Date ? row.completed_at.toISOString() : row.completed_at,
  cancelledAt:
    row.cancelled_at instanceof Date ? row.cancelled_at.toISOString() : row.cancelled_at,
  refundedAt:
    row.refunded_at instanceof Date ? row.refunded_at.toISOString() : row.refunded_at,
  cancelReason: row.cancel_reason || null,
  pickupSlot: row.pickup_slot,
  pickupLocation: row.pickup_location,
  qrDataPayload: row.qr_data_payload || null,
  paymentMethod: row.payment_method,
  paymentId: row.payment_id,
  paymentStatus: row.payment_status,
});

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

const fetchOrderItems = async (clientOrQuery, orderId) => {
  const fn = typeof clientOrQuery === "function" ? clientOrQuery : (q, p) => clientOrQuery.query(q, p);
  const itemsRes = await fn("SELECT * FROM store_order_items WHERE order_id = $1", [orderId]);
  return itemsRes.rows.map((it) => ({
    productId: it.product_id,
    name: it.product_name,
    price: Number(it.unit_price),
    quantity: Number(it.quantity),
  }));
};

export const storeRepo = {
  async listProducts({ category, search } = {}) {
    const where = [];
    const params = [];
    let i = 1;
    if (category && category !== "All") {
      where.push(`LOWER(category) = LOWER($${i++})`);
      params.push(category);
    }
    if (search) {
      where.push(`(name ILIKE $${i} OR description ILIKE $${i})`);
      params.push(`%${search}%`);
      i++;
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const res = await query(
      `SELECT * FROM store_products ${whereSql} ORDER BY created_at DESC`,
      params
    );
    return res.rows.map(mapProductRow);
  },

  async createProduct(data) {
    const stockCount = data.stockCount !== undefined ? Number(data.stockCount) : 50;
    const res = await query(
      `INSERT INTO store_products (
        name, category, price, original_price, in_stock, stock_count, unit, image, description
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [
        data.name,
        data.category,
        Number(data.price),
        data.originalPrice ? Number(data.originalPrice) : Number(data.price),
        stockCount > 0,
        stockCount,
        data.unit || "piece",
        data.image ||
          "https://images.unsplash.com/photo-1583485088034-697b5bc54ccd?w=600&auto=format&fit=crop&q=80",
        data.description || "",
      ]
    );
    return mapProductRow(res.rows[0]);
  },

  async updateProduct(id, updates) {
    const sets = [];
    const vals = [];
    let i = 1;
    if (updates.name !== undefined) {
      sets.push(`name = $${i++}`);
      vals.push(updates.name);
    }
    if (updates.category !== undefined) {
      sets.push(`category = $${i++}`);
      vals.push(updates.category);
    }
    if (updates.price !== undefined) {
      sets.push(`price = $${i++}`);
      vals.push(Number(updates.price));
    }
    if (updates.originalPrice !== undefined) {
      sets.push(`original_price = $${i++}`);
      vals.push(updates.originalPrice);
    }
    if (updates.description !== undefined) {
      sets.push(`description = $${i++}`);
      vals.push(updates.description);
    }
    if (updates.stockCount !== undefined) {
      const nextStock = Math.max(0, Number(updates.stockCount));
      sets.push(`stock_count = $${i++}`);
      vals.push(nextStock);
      sets.push(`in_stock = $${i++}`);
      vals.push(nextStock > 0);
    } else if (updates.inStock !== undefined) {
      sets.push(`in_stock = $${i++}`);
      vals.push(Boolean(updates.inStock));
    }
    if (sets.length === 0) {
      throw new RepoError(400, "NO_UPDATES", "No valid fields provided.");
    }
    vals.push(id);
    const res = await query(
      `UPDATE store_products SET ${sets.join(", ")}
       WHERE ${isUuid(id) ? `id = $${i}` : `external_id = $${i}`}
       RETURNING *`,
      vals
    );
    if (!res.rows[0]) throw new RepoError(404, "PRODUCT_NOT_FOUND", "Store product not found.");
    return mapProductRow(res.rows[0]);
  },

  async calculateOrderFromItems(items) {
    const merged = mergeCartQuantities(items);
    const pricedItems = [];
    let totalAmount = 0;

    for (const [productId, quantity] of merged.entries()) {
      const res = await query(
        `SELECT * FROM store_products WHERE ${isUuid(productId) ? "id = $1" : "external_id = $1"} LIMIT 1`,
        [productId]
      );
      const prod = res.rows[0];
      if (!prod) {
        throw new RepoError(404, "PRODUCT_NOT_FOUND", `Store product not found: ${productId}`);
      }
      if (!prod.in_stock || Number(prod.stock_count) < quantity) {
        throw new RepoError(
          400,
          "INSUFFICIENT_STOCK",
          `Insufficient stock for "${prod.name}" (available: ${prod.stock_count}).`
        );
      }
      totalAmount += Number(prod.price) * quantity;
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
    const where = [];
    const params = [];
    let i = 1;
    if (studentId) {
      where.push(`student_id = $${i++}`);
      params.push(studentId);
    }
    if (status) {
      where.push(`LOWER(status::text) = LOWER($${i++})`);
      params.push(status);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const res = await query(
      `SELECT * FROM store_orders ${whereSql} ORDER BY placed_at DESC`,
      params
    );
    if (res.rows.length === 0) return [];

    const orderIds = res.rows.map((r) => r.id);
    const itemsRes = await query(
      "SELECT * FROM store_order_items WHERE order_id = ANY($1::uuid[])",
      [orderIds]
    );
    const itemsByOrder = new Map();
    for (const it of itemsRes.rows) {
      const list = itemsByOrder.get(it.order_id) || [];
      list.push({
        productId: it.product_id,
        name: it.product_name,
        price: Number(it.unit_price),
        quantity: Number(it.quantity),
      });
      itemsByOrder.set(it.order_id, list);
    }

    return res.rows.map((orderRow) => mapOrderRow(orderRow, itemsByOrder.get(orderRow.id) || []));
  },

  async findOrderById(id) {
    if (!id) return null;
    const res = await query(
      `SELECT * FROM store_orders WHERE ${isUuid(id) ? "id = $1" : "external_id = $1"} LIMIT 1`,
      [id]
    );
    if (!res.rows[0]) return null;
    const items = await fetchOrderItems(query, res.rows[0].id);
    return mapOrderRow(res.rows[0], items);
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
    return withTransaction(async (client) => {
      const now = new Date().toISOString();
      const history = [{ status: "pending_payment", at: now, note }];
      const ins = await client.query(
        `INSERT INTO store_orders (
          razorpay_order_id, student_id, student_name, student_roll, student_branch,
          total_amount, status, status_history, pickup_slot, pickup_location,
          payment_method, payment_status
        ) VALUES ($1, $2, $3, $4, $5, $6, 'pending_payment', $7::jsonb, $8, $9, $10, 'pending_payment')
        RETURNING *`,
        [
          razorpayOrderId,
          studentId,
          studentName || "Campus Student",
          studentRoll || "",
          studentBranch || "",
          Number(totalAmount),
          JSON.stringify(history),
          pickupSlot || "Today, Counter Pickup (SAC Counter #2)",
          "UniMandi SAC Central Store Counter #2",
          paymentMethod,
        ]
      );
      const orderRow = ins.rows[0];

      for (const item of items) {
        await client.query(
          `INSERT INTO store_order_items (order_id, product_id, product_name, unit_price, quantity)
           VALUES ($1, $2, $3, $4, $5)`,
          [orderRow.id, item.productId, item.name, Number(item.price), Number(item.quantity)]
        );
      }

      return mapOrderRow(orderRow, items);
    });
  },

  async attachRazorpayOrderId(orderId, razorpayOrderId) {
    const res = await query(
      "UPDATE store_orders SET razorpay_order_id = $1 WHERE id = $2 RETURNING *",
      [razorpayOrderId, orderId]
    );
    if (!res.rows[0]) return null;
    const items = await fetchOrderItems(query, orderId);
    return mapOrderRow(res.rows[0], items);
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
    return withTransaction(async (client) => {
      if (eventId) {
        const existingEvt = await client.query(
          "SELECT event_id, order_id FROM razorpay_webhook_events WHERE event_id = $1 FOR UPDATE",
          [eventId]
        );
        if (existingEvt.rows[0]) {
          const ord = existingEvt.rows[0].order_id
            ? await client.query("SELECT * FROM store_orders WHERE id = $1", [existingEvt.rows[0].order_id])
            : { rows: [] };
          const items = ord.rows[0] ? await fetchOrderItems(client, ord.rows[0].id) : [];
          return { duplicate: true, order: ord.rows[0] ? mapOrderRow(ord.rows[0], items) : null };
        }
      }

      const ordRes = await client.query(
        `SELECT * FROM store_orders
         WHERE ($1::uuid IS NOT NULL AND id = $1)
            OR ($2::text IS NOT NULL AND razorpay_order_id = $2)
         FOR UPDATE`,
        [isUuid(orderId) ? orderId : null, razorpayOrderId || null]
      );
      const orderRow = ordRes.rows[0];
      if (!orderRow) {
        throw new RepoError(404, "ORDER_NOT_FOUND", "Order not found.");
      }

      if (currency && currency !== "INR") {
        throw new RepoError(400, "WEBHOOK_CURRENCY_MISMATCH", "Payment currency does not match INR.");
      }
      if (paidAmountPaise !== null && paidAmountPaise !== undefined) {
        const expectedPaise = Math.round(Number(orderRow.total_amount || 0) * 100);
        if (Number(paidAmountPaise) !== expectedPaise) {
          throw new RepoError(400, "WEBHOOK_AMOUNT_MISMATCH", "Webhook payment amount does not match order total.");
        }
      }
      if (paymentStatus && paymentStatus !== "captured") {
        throw new RepoError(409, "PAYMENT_NOT_CAPTURED", `Payment status is "${paymentStatus}".`);
      }

      const items = await fetchOrderItems(client, orderRow.id);

      if (["paid", "ready", "picked_up"].includes(orderRow.status)) {
        if (eventId) {
          await client.query(
            `INSERT INTO razorpay_webhook_events (event_id, event_type, order_id)
             VALUES ($1, 'payment.captured', $2)
             ON CONFLICT (event_id) DO NOTHING`,
            [eventId, orderRow.id]
          );
        }
        return { alreadyPaid: true, order: mapOrderRow(orderRow, items) };
      }

      if (["cancelled", "refunded"].includes(orderRow.status)) {
        throw new RepoError(400, "ORDER_CANCELLED", "Cannot finalize a cancelled or refunded order.");
      }

      // Atomic stock decrement inside transaction with row lock
      for (const item of items) {
        const decRes = await client.query(
          `UPDATE store_products
           SET stock_count = stock_count - $1,
               in_stock = (stock_count - $1) > 0
           WHERE id = $2 AND stock_count >= $1
           RETURNING id`,
          [item.quantity, item.productId]
        );
        if (decRes.rowCount === 0) {
          throw new RepoError(
            409,
            "INSUFFICIENT_STOCK",
            `Insufficient stock to fulfill "${item.name}".`
          );
        }
      }

      const pickupCode = generateCryptographicPickupCode();
      const pickupCodeHash = hashPickupCode(pickupCode);
      const qrDataPayload = `UNIMANDI-SAC-${pickupCode}-${orderRow.id}`;
      const now = new Date().toISOString();
      const nextHistory = [
        ...(Array.isArray(orderRow.status_history) ? orderRow.status_history : []),
        { status: "paid", at: now, note },
        { status: "ready", at: now, note: "Pickup pass generated" },
      ];

      const updRes = await client.query(
        `UPDATE store_orders
         SET pickup_code = $1,
             pickup_code_hash = $2,
             qr_data_payload = $3,
             payment_id = COALESCE(NULLIF($4, ''), payment_id),
             payment_status = 'paid',
             status = 'ready',
             status_history = $5::jsonb
         WHERE id = $6
         RETURNING *`,
        [
          pickupCode,
          pickupCodeHash,
          qrDataPayload,
          paymentId,
          JSON.stringify(nextHistory),
          orderRow.id,
        ]
      );

      if (eventId) {
        await client.query(
          `INSERT INTO razorpay_webhook_events (event_id, event_type, order_id)
           VALUES ($1, 'payment.captured', $2)
           ON CONFLICT (event_id) DO NOTHING`,
          [eventId, orderRow.id]
        );
      }

      return { duplicate: false, alreadyPaid: false, order: mapOrderRow(updRes.rows[0], items) };
    });
  },

  async verifyPickup({ id, pickupCode, qrPayload }) {
    return withTransaction(async (client) => {
      const normalized = pickupCode ? normalizePickupCode(pickupCode) : "";
      const codeHash = normalized ? hashPickupCode(normalized) : "";

      const res = await client.query(
        `SELECT * FROM store_orders
         WHERE ($1::uuid IS NOT NULL AND id = $1)
            OR ($2::text <> '' AND pickup_code_hash = $2)
            OR ($3::text <> '' AND pickup_code = $3)
            OR ($4::text IS NOT NULL AND qr_data_payload = $4)
         FOR UPDATE`,
        [isUuid(id) ? id : null, codeHash, normalized, qrPayload || null]
      );
      const orderRow = res.rows[0];
      if (!orderRow) {
        throw new RepoError(
          404,
          "ORDER_NOT_FOUND",
          "Order not found with provided QR or Pickup Code."
        );
      }

      if (orderRow.status === "pending_payment") {
        throw new RepoError(
          400,
          "PAYMENT_PENDING",
          "Payment has not been confirmed for this order yet."
        );
      }
      if (orderRow.status === "picked_up") {
        throw new RepoError(
          400,
          "ORDER_ALREADY_PICKED_UP",
          "This pickup code has already been used and cannot be reused!"
        );
      }
      if (orderRow.status === "cancelled" || orderRow.status === "refunded") {
        throw new RepoError(400, "ORDER_CANCELLED", "This order has been cancelled or refunded.");
      }

      const now = new Date().toISOString();
      const nextHistory = [
        ...(Array.isArray(orderRow.status_history) ? orderRow.status_history : []),
        { status: "picked_up", at: now, note: "Verified and dispensed at SAC counter" },
      ];

      const upd = await client.query(
        `UPDATE store_orders
         SET status = 'picked_up', completed_at = NOW(), status_history = $1::jsonb
         WHERE id = $2
         RETURNING *`,
        [JSON.stringify(nextHistory), orderRow.id]
      );

      const items = await fetchOrderItems(client, orderRow.id);
      return mapOrderRow(upd.rows[0], items);
    });
  },

  async cancelOrRefundOrder({ id, reason = "Cancelled by store operator", refund = false }) {
    return withTransaction(async (client) => {
      const ordRes = await client.query(
        `SELECT * FROM store_orders WHERE ${isUuid(id) ? "id = $1" : "external_id = $1"} FOR UPDATE`,
        [id]
      );
      const orderRow = ordRes.rows[0];
      if (!orderRow) {
        throw new RepoError(404, "ORDER_NOT_FOUND", "Order not found.");
      }
      if (orderRow.status === "picked_up") {
        throw new RepoError(
          400,
          "ALREADY_PICKED_UP",
          "Cannot cancel an order that was already picked up."
        );
      }
      if (orderRow.status === "cancelled" || orderRow.status === "refunded") {
        throw new RepoError(400, "ALREADY_CANCELLED", "Order is already cancelled or refunded.");
      }

      const items = await fetchOrderItems(client, orderRow.id);

      if (["paid", "ready"].includes(orderRow.status)) {
        for (const item of items) {
          if (item.productId) {
            await client.query(
              `UPDATE store_products
               SET stock_count = stock_count + $1, in_stock = TRUE
               WHERE id = $2`,
              [item.quantity, item.productId]
            );
          }
        }
      }

      const now = new Date().toISOString();
      const nextStatus = refund ? "refunded" : "cancelled";
      const nextHistory = [
        ...(Array.isArray(orderRow.status_history) ? orderRow.status_history : []),
        { status: nextStatus, at: now, note: reason },
      ];

      const upd = await client.query(
        `UPDATE store_orders
         SET status = $1,
             payment_status = CASE WHEN $2 THEN 'refunded'::payment_status ELSE payment_status END,
             cancel_reason = $3,
             cancelled_at = NOW(),
             refunded_at = CASE WHEN $2 THEN NOW() ELSE NULL END,
             status_history = $4::jsonb
         WHERE id = $5
         RETURNING *`,
        [nextStatus, Boolean(refund), reason, JSON.stringify(nextHistory), orderRow.id]
      );

      return mapOrderRow(upd.rows[0], items);
    });
  },

  async markOrderReady(id, note = "Order packed and ready at SAC Counter #2") {
    return withTransaction(async (client) => {
      const res = await client.query(
        `SELECT * FROM store_orders WHERE ${isUuid(id) ? "id = $1" : "external_id = $1"} FOR UPDATE`,
        [id]
      );
      const orderRow = res.rows[0];
      if (!orderRow) throw new RepoError(404, "ORDER_NOT_FOUND", "Order not found.");
      if (orderRow.status === "pending_payment") {
        throw new RepoError(400, "PAYMENT_REQUIRED", "Order must be paid before marking ready.");
      }
      if (["picked_up", "cancelled", "refunded"].includes(orderRow.status)) {
        throw new RepoError(400, "INVALID_STATUS", `Cannot mark ${orderRow.status} order as ready.`);
      }
      const nextHistory = [
        ...(Array.isArray(orderRow.status_history) ? orderRow.status_history : []),
        { status: "ready", at: new Date().toISOString(), note },
      ];
      const upd = await client.query(
        "UPDATE store_orders SET status = 'ready', status_history = $1::jsonb WHERE id = $2 RETURNING *",
        [JSON.stringify(nextHistory), orderRow.id]
      );
      const items = await fetchOrderItems(client, orderRow.id);
      return mapOrderRow(upd.rows[0], items);
    });
  },
};
