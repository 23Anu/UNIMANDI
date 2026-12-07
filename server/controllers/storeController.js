import Razorpay from "razorpay";
import crypto from "crypto";
import { storeRepo, userRepo } from "../repositories/index.js";
import { sendError } from "../utils/errors.js";

const razorpayKeyId = process.env.RAZORPAY_KEY_ID;
const razorpaySecret = process.env.RAZORPAY_KEY_SECRET;

let razorpay = null;
if (razorpayKeyId && razorpaySecret) {
  try {
    razorpay = new Razorpay({
      key_id: razorpayKeyId,
      key_secret: razorpaySecret,
    });
    console.log("💳 Razorpay Payment Gateway Initialized!");
  } catch (err) {
    console.warn("⚠️ Razorpay init warning:", err.message);
  }
}

export const getProducts = async (req, res) => {
  const queryParams = req.validated?.query || req.query;
  const items = await storeRepo.listProducts(queryParams);
  return res.json({ products: items, total: items.length });
};

export const createProduct = async (req, res) => {
  const product = await storeRepo.createProduct(req.body);
  return res.status(201).json({ success: true, product });
};

export const getOrders = async (req, res) => {
  const { studentId, status } = req.validated?.query || req.query;
  const isStaff = req.user.role === "merchant" || req.user.role === "admin";
  const effectiveStudentId = isStaff ? studentId : req.user.id;

  const filtered = await storeRepo.listOrders({ studentId: effectiveStudentId, status });
  return res.json({ orders: filtered, total: filtered.length });
};

export const createPaymentOrder = async (req, res) => {
  const studentId = req.user.id;
  const { items, totalAmount } = req.body;

  const amountInPaise = Math.round(Number(totalAmount) * 100);
  const receipt = `um_rcpt_${Date.now()}`;

  if (razorpay) {
    try {
      const order = await razorpay.orders.create({
        amount: amountInPaise,
        currency: "INR",
        receipt,
        notes: {
          studentId,
          itemCount: items.length,
          store: "UniMandi Official SAC Store",
        },
      });

      return res.json({
        success: true,
        mode: "live_razorpay",
        keyId: razorpayKeyId,
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        receipt,
      });
    } catch (err) {
      console.error("Razorpay order creation error:", err);
    }
  }

  const simulatedOrderId = `order_sim_${Date.now()}`;
  return res.json({
    success: true,
    mode: "campus_upi_instant",
    orderId: simulatedOrderId,
    amount: amountInPaise,
    currency: "INR",
    receipt,
    upiVpa: process.env.SAC_UPI_VPA || "unimandi.sac@icici",
  });
};

export const createOrder = async (req, res) => {
  const studentId = req.user.id;
  const studentUser = await userRepo.findById(studentId);
  const {
    studentName,
    studentRoll,
    studentBranch,
    items,
    totalAmount,
    paymentMethod,
    paymentId,
  } = req.body;

  const randomCode = crypto.randomInt(100000, 1000000);
  const pickupCode = `UM-${randomCode}`;
  const qrDataPayload = `UNIMANDI-SAC-${randomCode}-${studentId}-${Date.now()}`;

  const newOrder = await storeRepo.createOrder({
    pickupCode,
    qrDataPayload,
    studentId,
    studentName: studentUser?.name || studentName || "Campus Student",
    studentRoll: studentUser?.rollNo || studentRoll || "",
    studentBranch: studentUser?.branch || studentBranch || "",
    items,
    totalAmount,
    paymentMethod,
    paymentId,
  });

  return res.status(201).json({ success: true, order: newOrder });
};

export const verifyPickup = async (req, res) => {
  try {
    const { id } = req.params;
    const { pickupCode, qrPayload } = req.body;

    const order = await storeRepo.verifyPickup({ id, pickupCode, qrPayload });
    return res.json({
      success: true,
      message: `Order #${order.pickupCode} verified! Handed over to ${order.studentName} (${order.studentRoll}). Total: ₹${order.totalAmount}`,
      order,
    });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Pickup verify error:", err);
    return sendError(res, 500, "PICKUP_VERIFY_ERROR", "Failed to verify pickup.");
  }
};
