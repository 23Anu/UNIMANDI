import { query, withTransaction } from "../../config/pg.js";
import { isUuid } from "../../utils/uuid.js";
import { RepoError } from "../errors.js";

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
  pickupCode: row.pickup_code,
  studentId: row.student_id,
  studentName: row.student_name,
  studentRoll: row.student_roll,
  studentBranch: row.student_branch,
  items,
  totalAmount: Number(row.total_amount),
  status: row.status,
  placedAt: row.placed_at instanceof Date ? row.placed_at.toISOString() : row.placed_at,
  completedAt:
    row.completed_at instanceof Date ? row.completed_at.toISOString() : row.completed_at,
  pickupSlot: row.pickup_slot,
  pickupLocation: row.pickup_location,
  qrDataPayload: row.qr_data_payload,
  paymentMethod: row.payment_method,
  paymentId: row.payment_id,
  paymentStatus: row.payment_status,
});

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

    const hydrated = await Promise.all(
      res.rows.map(async (orderRow) => {
        const itemsRes = await query(
          "SELECT * FROM store_order_items WHERE order_id = $1",
          [orderRow.id]
        );
        const items = itemsRes.rows.map((it) => ({
          productId: it.product_id,
          name: it.product_name,
          price: Number(it.unit_price),
          quantity: Number(it.quantity),
        }));
        return mapOrderRow(orderRow, items);
      })
    );
    return hydrated;
  },

  async createOrder(orderData) {
    return withTransaction(async (client) => {
      const ins = await client.query(
        `INSERT INTO store_orders (
          pickup_code, student_id, student_name, student_roll, student_branch,
          total_amount, status, pickup_slot, pickup_location, qr_data_payload,
          payment_method, payment_id, payment_status
        ) VALUES ($1, $2, $3, $4, $5, $6, 'Ready for Pickup', $7, $8, $9, $10, $11, 'paid')
        RETURNING *`,
        [
          orderData.pickupCode,
          orderData.studentId,
          orderData.studentName,
          orderData.studentRoll || "",
          orderData.studentBranch || "",
          Number(orderData.totalAmount),
          "Today, Counter Pickup (SAC Counter #2)",
          "UniMandi SAC Central Store Counter #2",
          orderData.qrDataPayload,
          orderData.paymentMethod || "Razorpay UPI",
          orderData.paymentId || `pay_sim_${Date.now()}`,
        ]
      );
      const orderRow = ins.rows[0];

      for (const item of orderData.items) {
        const prodRes = await client.query(
          `SELECT id, name, price FROM store_products WHERE ${isUuid(item.productId) ? "id = $1" : "external_id = $1"} LIMIT 1`,
          [item.productId]
        );
        const prod = prodRes.rows[0];
        if (prod) {
          await client.query(
            `UPDATE store_products
             SET stock_count = GREATEST(0, stock_count - $1),
                 in_stock = (stock_count - $1) > 0
             WHERE id = $2`,
            [item.quantity, prod.id]
          );
        }
        await client.query(
          `INSERT INTO store_order_items (order_id, product_id, product_name, unit_price, quantity)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            orderRow.id,
            prod ? prod.id : null,
            item.name || prod?.name || "Store Item",
            Number(item.price ?? prod?.price ?? 0),
            Number(item.quantity),
          ]
        );
      }

      return mapOrderRow(orderRow, orderData.items);
    });
  },

  async verifyPickup({ id, pickupCode, qrPayload }) {
    return withTransaction(async (client) => {
      const candidates = [pickupCode, `UM-${pickupCode}`, `KM-${pickupCode}`, `TN-${pickupCode}`].filter(
        Boolean
      );
      const res = await client.query(
        `SELECT * FROM store_orders
         WHERE ${isUuid(id) ? "id = $1" : "external_id = $1"}
            OR pickup_code = ANY($2::text[])
            OR ($3::text IS NOT NULL AND qr_data_payload = $3)
         FOR UPDATE`,
        [id, candidates, qrPayload || null]
      );
      const orderRow = res.rows[0];
      if (!orderRow) {
        throw new RepoError(
          404,
          "ORDER_NOT_FOUND",
          "Order not found with provided QR or Pickup Code."
        );
      }
      if (orderRow.status === "Picked Up / Completed") {
        throw new RepoError(
          400,
          "ORDER_ALREADY_PICKED_UP",
          "This order has already been verified and picked up!"
        );
      }

      const upd = await client.query(
        `UPDATE store_orders
         SET status = 'Picked Up / Completed', completed_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [orderRow.id]
      );

      const itemsRes = await client.query("SELECT * FROM store_order_items WHERE order_id = $1", [
        orderRow.id,
      ]);
      const items = itemsRes.rows.map((it) => ({
        productId: it.product_id,
        name: it.product_name,
        price: Number(it.unit_price),
        quantity: Number(it.quantity),
      }));

      return mapOrderRow(upd.rows[0], items);
    });
  },
};
