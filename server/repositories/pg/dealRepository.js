import { query, withTransaction } from "../../config/pg.js";
import { isUuid } from "../../utils/uuid.js";
import { RepoError } from "../errors.js";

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

      // 3. Determine agreed price
      const offerRes = await client.query(
        "SELECT amount FROM offers WHERE chat_id = $1 ORDER BY created_at DESC LIMIT 1",
        [chat.id]
      );
      const finalAmount = agreedPrice
        ? Number(agreedPrice)
        : chat.final_amount
          ? Number(chat.final_amount)
          : offerRes.rows[0]?.amount
            ? Number(offerRes.rows[0].amount)
            : Number(listing.price);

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
};
