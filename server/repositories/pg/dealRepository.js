import crypto from "crypto";
import { query, withTransaction } from "../../config/pg.js";
import { isUuid } from "../../utils/uuid.js";
import {
  generateCryptographicPickupCode,
  hashPickupCode,
} from "../../utils/pickupCode.js";
import { extractDealPassCode, sanitizeDealForUser } from "../../utils/dealPass.js";
import { RepoError } from "../errors.js";

const CHECKOUT_RESERVATION_MS = 5 * 60 * 1000;
const REDEEM_LOCK_MS = 60 * 60 * 1000;
const MAX_FAILED_REDEEM_ATTEMPTS = 5;

const mapDealRowFields = (deal) => ({
  buyerId: deal.buyer_id,
  sellerId: deal.seller_id,
  agreedPrice: Number(deal.agreed_price),
  paymentStatus: deal.payment_status,
  razorpayOrderId: deal.razorpay_order_id,
  paidAt: deal.paid_at instanceof Date ? deal.paid_at.toISOString() : deal.paid_at,
  passCode: deal.pass_code,
  passStatus: deal.pass_status,
  passIssuedAt: deal.pass_issued_at instanceof Date ? deal.pass_issued_at.toISOString() : deal.pass_issued_at,
  qrDataPayload: deal.qr_data_payload,
  redeemedAt: deal.redeemed_at instanceof Date ? deal.redeemed_at.toISOString() : deal.redeemed_at,
  refundId: deal.refund_id || null,
});

export const dealRepo = {
  /**
   * Row-locked transactional two-sided deal confirmation.
   * Two concurrent confirmations can never double-sell or corrupt counts.
   */
  async confirmDeal({ listingId, chatId, userId, agreedPrice = null }) {
    return withTransaction(async (client) => {
      // 1. Lock listing row first in consistent lock order to prevent deadlocks & double-sell
      const listingRes = await client.query(
        `SELECT * FROM listings WHERE ${isUuid(listingId) ? "id = $1" : "external_id = $1"} FOR UPDATE`,
        [listingId]
      );
      const listing = listingRes.rows[0];
      if (!listing) {
        throw new RepoError(404, "LISTING_NOT_FOUND", "Listing not found.");
      }
      if (listing.status === "Sold" || listing.status === "Rented Out") {
        throw new RepoError(400, "LISTING_CLOSED", "This listing is already sold or rented out.");
      }

      // 2. Lock chat row
      let chatRes;
      if (chatId) {
        chatRes = await client.query(
          `SELECT * FROM chats WHERE ${isUuid(chatId) ? "id = $1" : "external_id = $1"} AND listing_id = $2 FOR UPDATE`,
          [chatId, listing.id]
        );
        if (!chatRes.rows[0]) {
          throw new RepoError(404, "CHAT_NOT_FOUND", "Deal conversation not found.");
        }
        if (chatRes.rows[0].buyer_id !== userId && chatRes.rows[0].seller_id !== userId) {
          throw new RepoError(403, "FORBIDDEN", "You are not a participant of this deal.");
        }
      } else {
        chatRes = await client.query(
          "SELECT * FROM chats WHERE listing_id = $1 AND (buyer_id = $2 OR seller_id = $2) FOR UPDATE",
          [listing.id, userId]
        );
        if (!chatRes.rows[0]) {
          const anyChat = await client.query(
            "SELECT id FROM chats WHERE listing_id = $1 LIMIT 1",
            [listing.id]
          );
          if (anyChat.rows[0]) {
            throw new RepoError(403, "FORBIDDEN", "You are not a participant of this deal.");
          }
          throw new RepoError(
            404,
            "DEAL_NOT_FOUND",
            "No active deal conversation found for this listing."
          );
        }
      }

      const chat = chatRes.rows[0];

      // 3. Determine agreed price from stored server offer/listing state (never untrusted body)
      const offerRes = await client.query(
        "SELECT amount FROM offers WHERE chat_id = $1 AND status IN ('accepted', 'pending') ORDER BY created_at DESC LIMIT 1",
        [chat.id]
      );
      const finalAmount = chat.final_amount
        ? Number(chat.final_amount)
        : offerRes.rows[0]?.amount
          ? Number(offerRes.rows[0].amount)
          : Number(listing.price);
      void agreedPrice;

      // 4. Lock or create deal row
      let dealRes = await client.query(
        "SELECT * FROM deals WHERE chat_id = $1 FOR UPDATE",
        [chat.id]
      );
      let deal = dealRes.rows[0];

      if (!deal) {
        const ins = await client.query(
          `INSERT INTO deals (chat_id, listing_id, buyer_id, seller_id, agreed_price)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING *`,
          [chat.id, listing.id, chat.buyer_id, chat.seller_id, finalAmount]
        );
        deal = ins.rows[0];
      }

      if (deal.buyer_confirmed && deal.seller_confirmed) {
        throw new RepoError(400, "DEAL_ALREADY_COMPLETED", "This deal has already been completed.");
      }

      let buyerConfirmed = Boolean(deal.buyer_confirmed);
      let sellerConfirmed = Boolean(deal.seller_confirmed);

      if (chat.buyer_id === userId) {
        if (buyerConfirmed) {
          throw new RepoError(409, "ALREADY_CONFIRMED", "You have already confirmed this deal.");
        }
        buyerConfirmed = true;
      } else if (chat.seller_id === userId) {
        if (sellerConfirmed) {
          throw new RepoError(409, "ALREADY_CONFIRMED", "You have already confirmed this deal.");
        }
        sellerConfirmed = true;
      }

      const isBothConfirmed = buyerConfirmed && sellerConfirmed;
      const completedAt = isBothConfirmed ? new Date().toISOString() : null;
      const nextListingStatus = isBothConfirmed
        ? listing.type === "Rent"
          ? "Rented Out"
          : "Sold"
        : listing.status;

      await client.query(
        `UPDATE deals
         SET buyer_confirmed = $1, seller_confirmed = $2, agreed_price = $3, completed_at = $4
         WHERE id = $5`,
        [buyerConfirmed, sellerConfirmed, finalAmount, completedAt, deal.id]
      );
      await client.query("UPDATE chats SET final_amount = $1, updated_at = NOW() WHERE id = $2", [
        finalAmount,
        chat.id,
      ]);

      if (isBothConfirmed) {
        await client.query("UPDATE listings SET status = $1 WHERE id = $2", [
          nextListingStatus,
          listing.id,
        ]);
        await client.query(
          "UPDATE users SET deals_count = deals_count + 1 WHERE id IN ($1, $2)",
          [chat.buyer_id, chat.seller_id]
        );

        const sysText = `🎉 Deal Sealed at ₹${finalAmount.toLocaleString("en-IN")}! Both parties confirmed the exchange. You can now view your digital deal receipt and leave ratings & reviews.`;
        await client.query(
          "INSERT INTO messages (chat_id, sender_id, is_system, type, text) VALUES ($1, NULL, TRUE, 'system', $2)",
          [chat.id, sysText]
        );
      } else {
        const partyName = chat.buyer_id === userId ? "Buyer" : "Seller";
        const sysText = `⏳ ${partyName} confirmed & locked the deal at ₹${finalAmount.toLocaleString("en-IN")}. Waiting for the other party to confirm.`;
        await client.query(
          "INSERT INTO messages (chat_id, sender_id, is_system, type, text) VALUES ($1, NULL, TRUE, 'system', $2)",
          [chat.id, sysText]
        );
      }

      return {
        chatId: chat.id,
        buyerId: chat.buyer_id,
        sellerId: chat.seller_id,
        isBothConfirmed,
        dealConfirmation: {
          buyerConfirmed,
          sellerConfirmed,
          completedAt,
        },
        listingStatus: nextListingStatus,
        listing: {
          id: listing.id,
          userId: listing.user_id,
          type: listing.type,
          title: listing.title,
          price: Number(listing.price),
          status: nextListingStatus,
        },
        finalAmount,
      };
    });
  },

  async hasCompletedDeal(dealListingId, userA, userB) {
    const res = await query(
      `SELECT 1 FROM deals
       WHERE listing_id = $1 AND buyer_confirmed = TRUE AND seller_confirmed = TRUE
         AND ((buyer_id = $2 AND seller_id = $3) OR (seller_id = $2 AND buyer_id = $3))
       LIMIT 1`,
      [dealListingId, userA, userB]
    );
    return res.rowCount > 0;
  },

  async preparePaymentOrder({ chatId, buyerId, buyAtOriginalPrice = false }) {
    return withTransaction(async (client) => {
      const chatRes = await client.query(
        `SELECT * FROM chats WHERE ${isUuid(chatId) ? "id = $1" : "external_id = $1"} FOR UPDATE`,
        [chatId]
      );
      const chat = chatRes.rows[0];
      if (!chat) throw new RepoError(404, "CHAT_NOT_FOUND", "Deal conversation not found.");
      if (chat.buyer_id !== buyerId) {
        throw new RepoError(403, "ONLY_BUYER_CAN_PAY", "Only the buyer can initiate payment for this deal.");
      }

      const listingRes = await client.query(
        "SELECT * FROM listings WHERE id = $1 FOR UPDATE",
        [chat.listing_id]
      );
      const listing = listingRes.rows[0];
      if (!listing) throw new RepoError(404, "LISTING_NOT_FOUND", "Listing not found.");
      if (listing.status === "Sold" || listing.status === "Rented Out") {
        throw new RepoError(400, "LISTING_CLOSED", "This listing is already sold or rented out.");
      }

      const dealRes = await client.query("SELECT * FROM deals WHERE chat_id = $1 FOR UPDATE", [chat.id]);
      const deal = dealRes.rows[0];
      if (deal && (deal.payment_status === "paid" || deal.payment_status === "redeemed")) {
        throw new RepoError(409, "DEAL_ALREADY_PAID", "Payment for this deal has already been verified.");
      }

      const offerRes = await client.query(
        "SELECT * FROM offers WHERE chat_id = $1 ORDER BY created_at DESC LIMIT 1",
        [chat.id]
      );
      const latestOffer = offerRes.rows[0];

      if (
        listing.reserved_by_chat_id &&
        listing.reserved_by_chat_id !== chat.id &&
        listing.reserved_until &&
        new Date(listing.reserved_until).getTime() > Date.now()
      ) {
        throw new RepoError(
          409,
          "LISTING_RESERVED",
          "Another buyer is currently completing checkout for this item. Please retry in a few minutes."
        );
      }

      let agreedPrice = 0;
      if (latestOffer && latestOffer.status === "accepted" && Number(latestOffer.amount || chat.final_amount) > 0) {
        agreedPrice = Number(latestOffer.amount || chat.final_amount);
      } else if (buyAtOriginalPrice && Number(listing.price) > 0) {
        agreedPrice = Number(listing.price);
      } else {
        throw new RepoError(
          400,
          "OFFER_NOT_ACCEPTED",
          "Accept an offer price or pay at the original listed price to proceed."
        );
      }

      await client.query(
        `UPDATE listings
         SET reserved_by_chat_id = $1,
             reserved_until = NOW() + ($2 || ' milliseconds')::interval
         WHERE id = $3`,
        [chat.id, String(CHECKOUT_RESERVATION_MS), listing.id]
      );

      await client.query(
        `INSERT INTO deals (chat_id, listing_id, buyer_id, seller_id, agreed_price, payment_status)
         VALUES ($1, $2, $3, $4, $5, 'unpaid')
         ON CONFLICT (chat_id) DO UPDATE SET agreed_price = EXCLUDED.agreed_price`,
        [chat.id, listing.id, chat.buyer_id, chat.seller_id, agreedPrice]
      );

      return {
        chat: { id: chat.id, listingId: chat.listing_id, buyerId: chat.buyer_id, sellerId: chat.seller_id },
        listing: { id: listing.id, title: listing.title, status: listing.status, type: listing.type },
        agreedPrice,
      };
    });
  },

  async attachPaymentOrder({ chatId, razorpayOrderId }) {
    if (!isUuid(chatId)) {
      await query(
        `UPDATE deals d
         SET razorpay_order_id = $1,
             payment_status = CASE WHEN payment_status IN ('paid', 'redeemed') THEN payment_status ELSE 'pending_payment' END
         FROM chats c
         WHERE d.chat_id = c.id AND c.external_id = $2`,
        [razorpayOrderId, chatId]
      );
      return;
    }
    await query(
      `UPDATE deals
       SET razorpay_order_id = $1,
           payment_status = CASE WHEN payment_status IN ('paid', 'redeemed') THEN payment_status ELSE 'pending_payment' END
       WHERE chat_id = $2`,
      [razorpayOrderId, chatId]
    );
  },

  async getDealForVerify({ chatId = null, razorpayOrderId = null, buyerId = null } = {}) {
    let res;
    if (chatId) {
      res = await query(
        `SELECT d.*, c.buyer_id AS c_buyer, c.seller_id AS c_seller, c.listing_id AS c_listing, c.final_amount
         FROM deals d JOIN chats c ON c.id = d.chat_id
         WHERE ${isUuid(chatId) ? "d.chat_id = $1" : "c.external_id = $1"} LIMIT 1`,
        [chatId]
      );
    } else if (razorpayOrderId) {
      res = await query(
        `SELECT d.*, c.buyer_id AS c_buyer, c.seller_id AS c_seller, c.listing_id AS c_listing, c.final_amount
         FROM deals d JOIN chats c ON c.id = d.chat_id
         WHERE d.razorpay_order_id = $1 LIMIT 1`,
        [razorpayOrderId]
      );
    }
    const row = res?.rows[0];
    if (!row) return null;

    if (buyerId && row.c_buyer !== buyerId) {
      throw new RepoError(403, "ONLY_BUYER_CAN_VERIFY", "Only the buyer can verify this payment.");
    }
    if (razorpayOrderId && row.razorpay_order_id && row.razorpay_order_id !== razorpayOrderId) {
      throw new RepoError(400, "ORDER_MISMATCH", "Razorpay order ID does not match this deal.");
    }

    const mapped = mapDealRowFields(row);

    return {
      chat: { id: row.chat_id, buyerId: row.c_buyer, sellerId: row.c_seller, listingId: row.c_listing },
      deal: mapped,
      agreedPrice: Number(row.agreed_price),
      alreadyPaid: row.payment_status === "paid" || row.payment_status === "redeemed",
      buyerDeal: sanitizeDealForUser(mapped, row.c_buyer),
      sellerDeal: sanitizeDealForUser(mapped, row.c_seller),
    };
  },

  async settleDealPayment({
    chatId = null,
    razorpayOrderId = null,
    paymentId = "",
    eventId = null,
  }) {
    return withTransaction(async (client) => {
      if (eventId) {
        const dup = await client.query(
          "SELECT 1 FROM razorpay_webhook_events WHERE event_id = $1 LIMIT 1",
          [eventId]
        );
        if (dup.rowCount > 0) {
          return { duplicate: true, alreadyPaid: true, message: null };
        }
      }

      const lookupRes = chatId
        ? await client.query(
            `SELECT d.id, d.listing_id FROM deals d JOIN chats c ON c.id = d.chat_id
             WHERE ${isUuid(chatId) ? "d.chat_id = $1" : "c.external_id = $1"} LIMIT 1`,
            [chatId]
          )
        : await client.query(
            "SELECT id, listing_id FROM deals WHERE razorpay_order_id = $1 LIMIT 1",
            [razorpayOrderId]
          );
      const lookupRow = lookupRes.rows[0];
      if (!lookupRow) {
        throw new RepoError(404, "DEAL_NOT_FOUND", "Deal not found for Razorpay order.");
      }

      // Lock listing row BEFORE deal row (consistent order with confirmDeal & preparePaymentOrder)
      const listingRes = await client.query(
        "SELECT * FROM listings WHERE id = $1 FOR UPDATE",
        [lookupRow.listing_id]
      );
      const listingRow = listingRes.rows[0];

      const dealRes = await client.query("SELECT * FROM deals WHERE id = $1 FOR UPDATE", [lookupRow.id]);
      const deal = dealRes.rows[0];

      if (deal.pass_code && (deal.payment_status === "paid" || deal.payment_status === "redeemed")) {
        if (eventId) {
          await client.query(
            `INSERT INTO razorpay_webhook_events (event_id, event_type, deal_id)
             VALUES ($1, 'payment.captured', $2) ON CONFLICT (event_id) DO NOTHING`,
            [eventId, deal.id]
          );
        }
        const existingMapped = mapDealRowFields(deal);
        return {
          duplicate: Boolean(eventId),
          alreadyPaid: true,
          chatId: deal.chat_id,
          buyerId: deal.buyer_id,
          sellerId: deal.seller_id,
          buyerDeal: sanitizeDealForUser(existingMapped, deal.buyer_id),
          sellerDeal: sanitizeDealForUser(existingMapped, deal.seller_id),
          message: null,
        };
      }

      if (listingRow && (listingRow.status === "Sold" || listingRow.status === "Rented Out")) {
        if (listingRow.reserved_by_chat_id === deal.chat_id) {
          await client.query(
            "UPDATE listings SET reserved_by_chat_id = NULL, reserved_until = NULL WHERE id = $1",
            [listingRow.id]
          );
        }
        const conflictReason = "Listing was already sold to another buyer.";
        await client.query(
          `UPDATE deals
           SET payment_status = 'refund_required',
               razorpay_order_id = COALESCE($1, razorpay_order_id),
               razorpay_payment_id = $2,
               refund_reason = $3
           WHERE id = $4`,
          [razorpayOrderId, paymentId || "", conflictReason, deal.id]
        );
        const nowIso = new Date().toISOString();
        const conflictText =
          "⚠️ This listing was purchased by another buyer moments earlier. An automatic refund is being processed for your payment.";
        const conflictMsgRes = await client.query(
          `INSERT INTO messages (chat_id, sender_id, is_system, type, text, status)
           VALUES ($1, NULL, TRUE, 'system', $2, 'sent')
           RETURNING *`,
          [deal.chat_id, conflictText]
        );
        if (eventId) {
          await client.query(
            `INSERT INTO razorpay_webhook_events (event_id, event_type, deal_id)
             VALUES ($1, 'payment.captured', $2) ON CONFLICT (event_id) DO NOTHING`,
            [eventId, deal.id]
          );
        }
        const conflictMapped = {
          ...mapDealRowFields(deal),
          paymentStatus: "refund_required",
          razorpayOrderId: razorpayOrderId || deal.razorpay_order_id,
        };
        const msgRow = conflictMsgRes.rows[0];
        return {
          conflictAlreadySold: true,
          duplicate: false,
          alreadyPaid: false,
          chatId: deal.chat_id,
          buyerId: deal.buyer_id,
          sellerId: deal.seller_id,
          agreedPrice: Number(deal.agreed_price),
          paymentId: paymentId || deal.razorpay_payment_id || "",
          listing: {
            id: listingRow.id,
            userId: listingRow.user_id,
            type: listingRow.type,
            title: listingRow.title,
            price: Number(listingRow.price),
            status: listingRow.status,
          },
          listingStatus: listingRow.status,
          buyerDeal: sanitizeDealForUser(conflictMapped, deal.buyer_id),
          sellerDeal: sanitizeDealForUser(conflictMapped, deal.seller_id),
          message: {
            id: msgRow.id,
            senderId: "system",
            type: "system",
            text: msgRow.text,
            status: msgRow.status,
            readAt: null,
            timestamp: msgRow.created_at instanceof Date ? msgRow.created_at.toISOString() : nowIso,
          },
        };
      }

      const passCode = generateCryptographicPickupCode();
      const passCodeHash = hashPickupCode(passCode);
      const qrDataPayload = `UNIMANDI-DEAL-${passCode}-${deal.chat_id}`;
      const nowIso = new Date().toISOString();

      await client.query(
        `UPDATE deals
         SET payment_status = 'paid',
             razorpay_order_id = COALESCE($1, razorpay_order_id),
             razorpay_payment_id = $2,
             paid_at = NOW(),
             pass_code = $3,
             pass_code_hash = $4,
             pass_status = 'active',
             pass_issued_at = NOW(),
             qr_data_payload = $5
         WHERE id = $6`,
        [razorpayOrderId, paymentId || "", passCode, passCodeHash, qrDataPayload, deal.id]
      );

      const agreedPrice = Number(deal.agreed_price);
      const nextListingStatus = listingRow?.type === "Rent" ? "Rented Out" : "Sold";

      if (listingRow) {
        await client.query(
          "UPDATE listings SET status = $1, reserved_by_chat_id = NULL, reserved_until = NULL WHERE id = $2",
          [nextListingStatus, listingRow.id]
        );
      }

      const buyerRes = await client.query("SELECT name FROM users WHERE id = $1 LIMIT 1", [deal.buyer_id]);
      const buyerName = buyerRes.rows[0]?.name || "Buyer";

      await client.query("UPDATE chats SET final_amount = $1, updated_at = NOW() WHERE id = $2", [
        agreedPrice,
        deal.chat_id,
      ]);
      await client.query(
        "UPDATE offers SET status = 'accepted' WHERE chat_id = $1 AND status = 'pending'",
        [deal.chat_id]
      );

      const sysText = `💳 Verified payment of ₹${agreedPrice.toLocaleString("en-IN")} received! Item marked as ${nextListingStatus} & single-use Handover Pass issued to buyer.`;
      const msgRes = await client.query(
        `INSERT INTO messages (chat_id, sender_id, is_system, type, text, status)
         VALUES ($1, NULL, TRUE, 'system', $2, 'sent')
         RETURNING *`,
        [deal.chat_id, sysText]
      );

      if (eventId) {
        await client.query(
          `INSERT INTO razorpay_webhook_events (event_id, event_type, deal_id)
           VALUES ($1, 'payment.captured', $2) ON CONFLICT (event_id) DO NOTHING`,
          [eventId, deal.id]
        );
      }

      const updatedMapped = {
        buyerId: deal.buyer_id,
        sellerId: deal.seller_id,
        agreedPrice,
        paymentStatus: "paid",
        razorpayOrderId: razorpayOrderId || deal.razorpay_order_id,
        paidAt: nowIso,
        passCode,
        passStatus: "active",
        passIssuedAt: nowIso,
        qrDataPayload,
        redeemedAt: null,
      };
      const row = msgRes.rows[0];
      return {
        duplicate: false,
        alreadyPaid: false,
        chatId: deal.chat_id,
        buyerId: deal.buyer_id,
        sellerId: deal.seller_id,
        buyerName,
        listing: listingRow
          ? {
              id: listingRow.id,
              userId: listingRow.user_id,
              type: listingRow.type,
              title: listingRow.title,
              price: Number(listingRow.price),
              status: nextListingStatus,
            }
          : null,
        listingStatus: nextListingStatus,
        agreedPrice,
        buyerDeal: sanitizeDealForUser(updatedMapped, deal.buyer_id),
        sellerDeal: sanitizeDealForUser(updatedMapped, deal.seller_id),
        message: {
          id: row.id,
          senderId: "system",
          type: "system",
          text: row.text,
          status: row.status,
          readAt: null,
          timestamp: row.created_at instanceof Date ? row.created_at.toISOString() : nowIso,
        },
      };
    });
  },

  async redeemDealPass({ chatId, sellerId, passCode }) {
    const outcome = await withTransaction(async (client) => {
      const chatRes = await client.query(
        `SELECT * FROM chats WHERE ${isUuid(chatId) ? "id = $1" : "external_id = $1"} FOR UPDATE`,
        [chatId]
      );
      const chat = chatRes.rows[0];
      if (!chat) throw new RepoError(404, "CHAT_NOT_FOUND", "Deal conversation not found.");
      if (chat.seller_id !== sellerId) {
        throw new RepoError(403, "ONLY_SELLER_CAN_REDEEM", "Only the seller can redeem the handover pass.");
      }

      const listingRes = await client.query(
        "SELECT * FROM listings WHERE id = $1 FOR UPDATE",
        [chat.listing_id]
      );
      const listing = listingRes.rows[0];
      if (!listing) throw new RepoError(404, "LISTING_NOT_FOUND", "Listing not found.");

      const dealRes = await client.query("SELECT * FROM deals WHERE chat_id = $1 FOR UPDATE", [chat.id]);
      const deal = dealRes.rows[0];
      if (!deal || (deal.payment_status !== "paid" && deal.payment_status !== "redeemed") || !deal.pass_code_hash) {
        throw new RepoError(400, "PASS_NOT_ISSUED", "Cannot redeem pass until the buyer completes verified payment.");
      }
      if (deal.pass_status === "redeemed" || deal.payment_status === "redeemed") {
        throw new RepoError(400, "PASS_ALREADY_REDEEMED", "This deal handover pass has already been redeemed and cannot be reused.");
      }
      if (deal.redeem_locked_until && new Date(deal.redeem_locked_until).getTime() > Date.now()) {
        throw new RepoError(
          429,
          "REDEEM_LOCKED",
          "Too many incorrect handover pass attempts. Redemption is locked for 1 hour."
        );
      }

      const extracted = extractDealPassCode(passCode);
      const submittedHash = hashPickupCode(extracted);
      const storedBuf = Buffer.from(deal.pass_code_hash, "utf8");
      const submittedBuf = Buffer.from(submittedHash, "utf8");
      if (!submittedHash || storedBuf.length !== submittedBuf.length || !crypto.timingSafeEqual(storedBuf, submittedBuf)) {
        const failed = Number(deal.failed_redeem_attempts || 0) + 1;
        const locked = failed >= MAX_FAILED_REDEEM_ATTEMPTS;
        await client.query(
          `UPDATE deals
           SET failed_redeem_attempts = $1,
               redeem_locked_until = CASE WHEN $2 THEN NOW() + ($3 || ' milliseconds')::interval ELSE redeem_locked_until END
           WHERE id = $4`,
          [failed, locked, String(REDEEM_LOCK_MS), deal.id]
        );
        // Return error so transaction commits the failed attempt counter
        return {
          error: locked
            ? {
                status: 429,
                code: "REDEEM_LOCKED",
                message: "5 incorrect pass attempts reached. Handover pass redemption is locked for 1 hour.",
              }
            : {
                status: 400,
                code: "INVALID_PASS_CODE",
                message: "Invalid handover pass code. Check with the buyer.",
              },
        };
      }

      const nowIso = new Date().toISOString();
      const nextStatus = listing.type === "Rent" ? "Rented Out" : "Sold";
      const wasCompleted = Boolean(deal.buyer_confirmed && deal.seller_confirmed);

      await client.query(
        `UPDATE deals
         SET pass_status = 'redeemed',
             payment_status = 'redeemed',
             redeemed_at = NOW(),
             redeemed_by = $1,
             failed_redeem_attempts = 0,
             redeem_locked_until = NULL,
             buyer_confirmed = TRUE,
             seller_confirmed = TRUE,
             completed_at = COALESCE(completed_at, NOW())
         WHERE id = $2`,
        [sellerId, deal.id]
      );

      await client.query(
        "UPDATE listings SET status = $1, reserved_by_chat_id = NULL, reserved_until = NULL WHERE id = $2",
        [nextStatus, listing.id]
      );

      if (!wasCompleted) {
        await client.query(
          "UPDATE users SET deals_count = deals_count + 1 WHERE id IN ($1, $2)",
          [chat.buyer_id, chat.seller_id]
        );
      }

      const agreedPrice = Number(deal.agreed_price);
      const sysText = `🎉 Handover Pass Redeemed & Deal Sealed at ₹${agreedPrice.toLocaleString("en-IN")}! Item marked as ${nextStatus}.`;
      const msgRes = await client.query(
        `INSERT INTO messages (chat_id, sender_id, is_system, type, text, status)
         VALUES ($1, NULL, TRUE, 'system', $2, 'sent')
         RETURNING *`,
        [chat.id, sysText]
      );
      await client.query("UPDATE chats SET updated_at = NOW() WHERE id = $1", [chat.id]);

      const updatedMapped = {
        buyerId: deal.buyer_id,
        sellerId: deal.seller_id,
        agreedPrice,
        paymentStatus: "redeemed",
        razorpayOrderId: deal.razorpay_order_id,
        paidAt: deal.paid_at instanceof Date ? deal.paid_at.toISOString() : deal.paid_at,
        passCode: deal.pass_code,
        passStatus: "redeemed",
        passIssuedAt: deal.pass_issued_at instanceof Date ? deal.pass_issued_at.toISOString() : deal.pass_issued_at,
        qrDataPayload: deal.qr_data_payload,
        redeemedAt: nowIso,
      };
      const row = msgRes.rows[0];
      return {
        chatId: chat.id,
        buyerId: chat.buyer_id,
        sellerId: chat.seller_id,
        listingStatus: nextStatus,
        listing: {
          id: listing.id,
          userId: listing.user_id,
          type: listing.type,
          title: listing.title,
          price: Number(listing.price),
          status: nextStatus,
        },
        dealConfirmation: {
          buyerConfirmed: true,
          sellerConfirmed: true,
          completedAt: deal.completed_at instanceof Date ? deal.completed_at.toISOString() : nowIso,
        },
        finalAmount: agreedPrice,
        message: {
          id: row.id,
          senderId: "system",
          type: "system",
          text: row.text,
          status: row.status,
          readAt: null,
          timestamp: row.created_at instanceof Date ? row.created_at.toISOString() : nowIso,
        },
        buyerDeal: sanitizeDealForUser(updatedMapped, chat.buyer_id),
        sellerDeal: sanitizeDealForUser(updatedMapped, chat.seller_id),
      };
    });

    if (outcome?.error) {
      throw new RepoError(outcome.error.status, outcome.error.code, outcome.error.message);
    }
    return outcome;
  },

  async markDealRefundOutcome({ chatId, refunded, refundId = null, reason = "" }) {
    return withTransaction(async (client) => {
      const nextStatus = refunded ? "refunded" : "refund_required";
      const upd = await client.query(
        `UPDATE deals
         SET payment_status = $1,
             refund_id = COALESCE($2, refund_id),
             refund_reason = COALESCE(NULLIF($3, ''), refund_reason)
         WHERE ${isUuid(chatId) ? "chat_id = $4" : "chat_id = (SELECT id FROM chats WHERE external_id = $4 LIMIT 1)"}
         RETURNING *`,
        [nextStatus, refundId, reason, chatId]
      );
      const deal = upd.rows[0];
      if (!deal) return null;

      let message = null;
      if (refunded) {
        const msgRes = await client.query(
          `INSERT INTO messages (chat_id, sender_id, is_system, type, text, status)
           VALUES ($1, NULL, TRUE, 'system', $2, 'sent')
           RETURNING *`,
          [
            deal.chat_id,
            `💸 Automatic Razorpay refund issued${refundId ? ` (${refundId})` : ""}. Funds typically reflect within 5–7 business days.`,
          ]
        );
        const r = msgRes.rows[0];
        message = {
          id: r.id,
          senderId: "system",
          type: "system",
          text: r.text,
          status: r.status,
          readAt: null,
          timestamp: r.created_at instanceof Date ? r.created_at.toISOString() : new Date().toISOString(),
        };
      }

      const mapped = mapDealRowFields(deal);
      return {
        buyerDeal: sanitizeDealForUser(mapped, deal.buyer_id),
        sellerDeal: sanitizeDealForUser(mapped, deal.seller_id),
        message,
      };
    });
  },

  async releaseReservation({ chatId = null, razorpayOrderId = null }) {
    if (chatId && isUuid(chatId)) {
      await query(
        "UPDATE listings SET reserved_by_chat_id = NULL, reserved_until = NULL WHERE reserved_by_chat_id = $1",
        [chatId]
      );
      return;
    }
    if (razorpayOrderId) {
      await query(
        `UPDATE listings l
         SET reserved_by_chat_id = NULL, reserved_until = NULL
         FROM deals d
         WHERE d.razorpay_order_id = $1 AND l.reserved_by_chat_id = d.chat_id`,
        [razorpayOrderId]
      );
    }
  },
};
