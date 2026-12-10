import { z } from "zod";

const ALLOWED_AVATAR_EXACT_HOSTS = new Set(["ui-avatars.com", "images.unsplash.com"]);

const isAllowedAvatarUrl = (val) => {
  if (val === "") return true;
  if (val.startsWith("/uploads/")) {
    return process.env.NODE_ENV !== "production" && !val.includes("..");
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_AVATAR_EXACT_HOSTS.has(host)) return true;
    if (host.endsWith(".googleusercontent.com") || host.endsWith(".supabase.co") || host.endsWith(".supabase.in")) {
      return true;
    }
    if (process.env.SUPABASE_URL) {
      try {
        const supaHost = new URL(process.env.SUPABASE_URL).hostname.toLowerCase();
        if (host === supaHost) return true;
      } catch {
        /* ignore invalid SUPABASE_URL */
      }
    }
    return false;
  } catch {
    return false;
  }
};

const nonEmptyStr = (max = 500) => z.string().trim().min(1).max(max);
const optionalStr = (max = 500) => z.string().trim().max(max).optional();
const safeAvatarUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .refine(isAllowedAvatarUrl, {
    message: "Avatar URL must use HTTPS on an approved image host (Google, UI Avatars, Supabase, or /uploads/ in dev).",
  })
  .optional();
const idParamSchema = z.object({ id: nonEmptyStr(120) });

// ─── Auth Schemas ────────────────────────────────────────────────────────────
export const googleVerifySchema = z.object({
  credential: nonEmptyStr(4096),
  captchaToken: optionalStr(4096),
});

export const storeLoginSchema = z.object({
  passcode: nonEmptyStr(200),
});

export const storeChangePasscodeSchema = z
  .object({
    currentPasscode: nonEmptyStr(200),
    newPasscode: z
      .string()
      .trim()
      .min(16, "New passcode must be at least 16 characters.")
      .max(128),
  })
  .refine((d) => d.currentPasscode !== d.newPasscode, {
    message: "New passcode must be different from the current passcode.",
    path: ["newPasscode"],
  });

export const storeForgotPasscodeSchema = z.object({
  contactEmail: z.string().trim().email().max(150).optional().or(z.literal("")),
  note: optionalStr(400),
  captchaToken: optionalStr(4096),
});

export const adminResetStorePasscodeSchema = z.object({
  newPasscode: z
    .string()
    .trim()
    .min(16, "Passcode must be at least 16 characters.")
    .max(128),
});

export const completeProfileSchema = z.object({
  name: nonEmptyStr(100),
  avatar: safeAvatarUrlSchema,
  bio: optionalStr(500),
  college: optionalStr(150),
  rollNo: optionalStr(50),
  branch: nonEmptyStr(100),
  year: nonEmptyStr(50),
  semester: optionalStr(50),
  addressType: optionalStr(80),
  roomNo: optionalStr(100),
  buildingName: optionalStr(150),
  streetArea: optionalStr(200),
  landmark: optionalStr(150),
  city: optionalStr(100),
  state: optionalStr(100),
  pincode: optionalStr(20),
  pickupLocation: optionalStr(200),
  fullAddress: optionalStr(500),
  hostel: optionalStr(150),
  phone: optionalStr(30),
});

// ─── User Schemas ────────────────────────────────────────────────────────────
export const userIdParamSchema = idParamSchema;

export const updateUserProfileSchema = z.object({
  name: nonEmptyStr(100).optional(),
  avatar: safeAvatarUrlSchema,
  bio: optionalStr(500),
  college: optionalStr(150),
  rollNo: optionalStr(50),
  branch: optionalStr(100),
  year: optionalStr(50),
  semester: optionalStr(50),
  addressType: optionalStr(80),
  roomNo: optionalStr(100),
  buildingName: optionalStr(150),
  streetArea: optionalStr(200),
  landmark: optionalStr(150),
  city: optionalStr(100),
  state: optionalStr(100),
  pincode: optionalStr(20),
  pickupLocation: optionalStr(200),
  fullAddress: optionalStr(500),
  hostel: optionalStr(150),
  phone: optionalStr(30),
});

// ─── Listing Schemas ─────────────────────────────────────────────────────────
export const listingIdParamSchema = idParamSchema;

export const getListingsQuerySchema = z.object({
  category: optionalStr(100),
  type: optionalStr(20),
  minPrice: z.coerce.number().min(0).max(1000000).optional(),
  maxPrice: z.coerce.number().min(0).max(1000000).optional(),
  search: optionalStr(200),
  userBranch: optionalStr(100),
  userYear: optionalStr(50),
  status: optionalStr(40),
  gender: optionalStr(40),
  genderTarget: optionalStr(40),
  subcategory: optionalStr(100),
  location: optionalStr(150),
  cursor: optionalStr(500),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const imageUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2000)
  .refine(
    (val) => val.startsWith("https://") || val.startsWith("http://") || val.startsWith("/uploads/"),
    { message: "Listing images must be uploaded URLs (not inline data URIs)." }
  );

export const createListingSchema = z.object({
  type: z.enum(["Rent", "Sell"]),
  category: nonEmptyStr(100),
  subcategory: optionalStr(100),
  title: nonEmptyStr(160),
  description: optionalStr(2000),
  condition: z.enum(["New", "Good", "Fair", "Like New"]).default("Good"),
  price: z.coerce.number().positive("Price must be greater than 0").max(500000),
  rentDuration: z.string().trim().max(50).nullable().optional(),
  location: optionalStr(150),
  genderTarget: optionalStr(40),
  images: z.array(imageUrlSchema).max(5).optional(),
  targetBranch: optionalStr(100),
  targetYear: optionalStr(50),
});

export const updateListingSchema = createListingSchema.partial().extend({
  status: z.enum(["Available", "Reserved", "Sold", "Rented Out"]).optional(),
});

export const updateListingStatusSchema = z.object({
  status: z.enum(["Available", "Reserved", "Sold", "Rented Out"]),
});

// ─── Chat & Offer Schemas ────────────────────────────────────────────────────
export const chatIdParamSchema = idParamSchema;

export const getChatsQuerySchema = z.object({
  userId: optionalStr(120), // ignored server-side; retained for transitional client compatibility
});

export const getMessagesQuerySchema = z.object({
  cursor: optionalStr(500),
  since: optionalStr(60),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const startChatSchema = z.object({
  listingId: nonEmptyStr(120),
});

export const sendMessageSchema = z.object({
  id: optionalStr(120),
  clientId: optionalStr(120),
  text: nonEmptyStr(2000),
  type: z.enum(["text", "offer", "system"]).optional().default("text"),
  offerAmount: z.coerce.number().positive().max(500000).nullable().optional(),
});

export const makeOfferSchema = z.object({
  amount: z.coerce.number().positive("Offer amount must be positive").max(500000),
  note: optionalStr(300),
  isFinalPrice: z.boolean().optional().default(false),
});

export const respondOfferSchema = z
  .object({
    action: z.enum(["accept", "decline", "counter"]),
    counterAmount: z.coerce.number().positive().max(500000).nullable().optional(),
    note: optionalStr(300),
  })
  .refine((data) => data.action !== "counter" || (data.counterAmount && data.counterAmount > 0), {
    message: "counterAmount must be a positive number when countering an offer.",
    path: ["counterAmount"],
  });

// ─── Deal Schemas ────────────────────────────────────────────────────────────
export const dealListingParamSchema = z.object({
  listingId: nonEmptyStr(120),
});

export const dealChatParamSchema = z.object({
  chatId: nonEmptyStr(120),
});

export const confirmDealSchema = z.object({
  chatId: optionalStr(120),
});

export const verifyDealPaymentSchema = z.object({
  razorpayOrderId: nonEmptyStr(150),
  razorpayPaymentId: nonEmptyStr(150),
  razorpaySignature: nonEmptyStr(300),
});

export const createDealPaymentOrderSchema = z.object({
  buyAtOriginalPrice: z.boolean().optional().default(false),
});

export const redeemDealPassSchema = z.object({
  passCode: nonEmptyStr(160),
});

// ─── Store Schemas ───────────────────────────────────────────────────────────
export const getProductsQuerySchema = z.object({
  category: optionalStr(100),
  search: optionalStr(200),
});

export const createProductSchema = z.object({
  name: nonEmptyStr(200),
  category: nonEmptyStr(100),
  price: z.coerce.number().positive().max(100000),
  originalPrice: z.coerce.number().positive().max(100000).optional(),
  stockCount: z.coerce.number().int().min(0).max(100000).optional(),
  unit: optionalStr(30),
  image: imageUrlSchema.optional().or(z.literal("")),
  description: optionalStr(1000),
});

export const productIdParamSchema = idParamSchema;

export const updateProductSchema = z.object({
  name: nonEmptyStr(200).optional(),
  category: nonEmptyStr(100).optional(),
  price: z.coerce.number().positive().max(100000).optional(),
  originalPrice: z.coerce.number().positive().max(100000).nullable().optional(),
  stockCount: z.coerce.number().int().min(0).max(100000).optional(),
  inStock: z.boolean().optional(),
  description: optionalStr(1000),
});

export const getOrdersQuerySchema = z.object({
  studentId: optionalStr(120), // ignored for non-merchant users
  status: optionalStr(60),
});

const orderItemSchema = z.object({
  productId: nonEmptyStr(120),
  quantity: z.coerce.number().int().min(1).max(100),
});

export const createPaymentOrderSchema = z.object({
  items: z.array(orderItemSchema).min(1).max(50),
  pickupSlot: optionalStr(120),
});

export const createOrderSchema = z.object({
  items: z.array(orderItemSchema).min(1).max(50),
  paymentMethod: z.enum(["counter_upi"]).optional().default("counter_upi"),
  pickupSlot: optionalStr(120),
});

export const verifyPaymentSchema = z.object({
  orderId: nonEmptyStr(120),
  razorpayOrderId: nonEmptyStr(150),
  razorpayPaymentId: nonEmptyStr(150),
  razorpaySignature: nonEmptyStr(300),
});

export const orderIdParamSchema = idParamSchema;

export const cancelOrderSchema = z.object({
  reason: optionalStr(300),
  refund: z.boolean().optional().default(false),
});

export const verifyPickupParamSchema = idParamSchema;

export const verifyPickupSchema = z
  .object({
    pickupCode: optionalStr(60),
    qrPayload: optionalStr(300),
  })
  .refine((data) => Boolean(data.pickupCode || data.qrPayload), {
    message: "Either pickupCode or qrPayload is required.",
  });

// ─── Ratings & Safety Schemas ────────────────────────────────────────────────
export const ratingUserParamSchema = z.object({
  userId: nonEmptyStr(120),
});

export const submitRatingSchema = z.object({
  toUserId: nonEmptyStr(120),
  dealListingId: nonEmptyStr(120),
  rating: z.coerce.number().min(1).max(5),
  tags: z.array(nonEmptyStr(50)).max(10).optional(),
  comment: optionalStr(500),
});

export const reportSchema = z.object({
  targetType: z.enum(["listing", "user", "message"]),
  targetId: nonEmptyStr(120),
  reason: nonEmptyStr(150),
  description: optionalStr(1000),
});

// ─── Wishlist Schemas ────────────────────────────────────────────────────────
export const wishlistAddSchema = z.object({
  listingId: nonEmptyStr(120),
});

export const wishlistParamSchema = z.object({
  listingId: nonEmptyStr(120),
});

export const blockUserParamSchema = idParamSchema;

// ─── Web Push Schemas ────────────────────────────────────────────────────────
export const pushSubscribeSchema = z.object({
  endpoint: z.string().trim().url().max(2000),
  keys: z.object({
    p256dh: nonEmptyStr(500),
    auth: nonEmptyStr(500),
  }),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: z.string().trim().url().max(2000),
});

// ─── Admin Moderation Schemas ────────────────────────────────────────────────
export const adminIdParamSchema = idParamSchema;

export const adminReportUpdateSchema = z.object({
  status: z.enum(["Pending Review", "Reviewed", "Action Taken", "Dismissed"]),
  moderatorNote: optionalStr(500),
});

export const adminHideListingSchema = z.object({
  isHidden: z.boolean(),
  reason: optionalStr(300),
});

export const adminBanUserSchema = z.object({
  isBanned: z.boolean(),
  reason: optionalStr(300),
});
