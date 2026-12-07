import { query, withTransaction } from "../../config/pg.js";
import { encodeCursor, decodeCursor } from "../../utils/pagination.js";
import { isUuid } from "../../utils/uuid.js";
import { RepoError } from "../errors.js";

const toPublicChatPeer = (row, prefix) =>
  row?.[`${prefix}_id`]
    ? {
        id: row[`${prefix}_id`],
        name: row[`${prefix}_name`],
        branch: row[`${prefix}_branch`],
        year: row[`${prefix}_year`],
        isVerified: Boolean(row[`${prefix}_is_verified`]),
        avatar: row[`${prefix}_avatar`],
        trustScore: Number(row[`${prefix}_trust_score`] ?? 5),
      }
    : null;

const mapMessageRow = (m) => ({
  id: m.id,
  senderId: m.is_system ? "system" : m.sender_id,
  type: m.type,
  offerAmount: m.offer_amount !== null ? Number(m.offer_amount) : null,
  isFinalPrice: Boolean(m.is_final_price),
  note: m.note || "",
  text: m.text,
  status: m.status || "sent",
  readAt: m.read_at instanceof Date ? m.read_at.toISOString() : m.read_at || null,
  timestamp: m.created_at instanceof Date ? m.created_at.toISOString() : m.created_at,
});

const hydrateChatRow = async (chatRow, forUserId = null) => {
  if (!chatRow) return null;

  // Expire stale pending offers automatically
  await query(
    "UPDATE offers SET status = 'expired' WHERE chat_id = $1 AND status = 'pending' AND expires_at <= NOW()",
    [chatRow.id]
  );

  const [offerRes, dealRes, msgsRes] = await Promise.all([
    query("SELECT * FROM offers WHERE chat_id = $1 ORDER BY created_at DESC LIMIT 1", [chatRow.id]),
    query("SELECT * FROM deals WHERE chat_id = $1 LIMIT 1", [chatRow.id]),
    query("SELECT * FROM messages WHERE chat_id = $1 ORDER BY created_at ASC, id ASC", [chatRow.id]),
  ]);

  const offer = offerRes.rows[0];
  const deal = dealRes.rows[0];
  const messages = msgsRes.rows.map(mapMessageRow);
  const unreadCount = forUserId
    ? messages.filter(
        (m) => m.senderId !== forUserId && m.senderId !== "system" && m.status !== "read"
      ).length
    : 0;

  return {
    id: chatRow.id,
    listingId: chatRow.listing_id,
    buyerId: chatRow.buyer_id,
    sellerId: chatRow.seller_id,
    finalAmount: chatRow.final_amount !== null ? Number(chatRow.final_amount) : undefined,
    unreadCount,
    activeOffer: offer
      ? {
          amount: Number(offer.amount),
          offeredBy: offer.offered_by,
          status: offer.status,
          counterAmount: offer.counter_amount !== null ? Number(offer.counter_amount) : null,
          isFinalPrice: Boolean(offer.is_final_price),
          note: offer.note || "",
          createdAt: offer.created_at instanceof Date ? offer.created_at.toISOString() : offer.created_at,
          expiresAt: offer.expires_at instanceof Date ? offer.expires_at.toISOString() : offer.expires_at,
        }
      : null,
    dealConfirmation: deal
      ? {
          buyerConfirmed: Boolean(deal.buyer_confirmed),
          sellerConfirmed: Boolean(deal.seller_confirmed),
          completedAt:
            deal.completed_at instanceof Date ? deal.completed_at.toISOString() : deal.completed_at,
        }
      : {
          buyerConfirmed: false,
          sellerConfirmed: false,
          completedAt: null,
        },
    messages,
    updatedAt:
      chatRow.updated_at instanceof Date ? chatRow.updated_at.toISOString() : chatRow.updated_at,
  };
};

export const chatRepo = {
  async listForUser(userId) {
    const res = await query(
      `SELECT c.*,
              l.id AS l_id, l.title AS l_title, l.price AS l_price, l.type AS l_type, l.status AS l_status,
              COALESCE(ARRAY(SELECT li.url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.position ASC), ARRAY[]::TEXT[]) AS l_images,
              b.id AS b_id, b.name AS b_name, b.branch AS b_branch, b.year AS b_year, b.is_verified AS b_is_verified, b.avatar AS b_avatar, b.trust_score AS b_trust_score,
              s.id AS s_id, s.name AS s_name, s.branch AS s_branch, s.year AS s_year, s.is_verified AS s_is_verified, s.avatar AS s_avatar, s.trust_score AS s_trust_score
       FROM chats c
       LEFT JOIN listings l ON l.id = c.listing_id
       LEFT JOIN users b ON b.id = c.buyer_id
       LEFT JOIN users s ON s.id = c.seller_id
       WHERE c.buyer_id = $1 OR c.seller_id = $1
       ORDER BY c.updated_at DESC`,
      [userId]
    );

    return Promise.all(
      res.rows.map(async (row) => {
        const base = await hydrateChatRow(row, userId);
        const otherPrefix = row.buyer_id === userId ? "s" : "b";
        return {
          ...base,
          listing: row.l_id
            ? {
                id: row.l_id,
                title: row.l_title,
                price: Number(row.l_price),
                type: row.l_type,
                status: row.l_status,
                images: row.l_images,
              }
            : null,
          otherUser: toPublicChatPeer(row, otherPrefix),
          lastMessage: base.messages[base.messages.length - 1] || null,
        };
      })
    );
  },

  async findById(id) {
    if (!id) return null;
    const res = await query(
      `SELECT * FROM chats WHERE ${isUuid(id) ? "id = $1" : "external_id = $1"} LIMIT 1`,
      [id]
    );
    return hydrateChatRow(res.rows[0]);
  },

  async findByListingAndParticipants(listingId, buyerId, sellerId) {
    const res = await query(
      "SELECT * FROM chats WHERE listing_id = $1 AND buyer_id = $2 AND seller_id = $3 LIMIT 1",
      [listingId, buyerId, sellerId]
    );
    return hydrateChatRow(res.rows[0]);
  },

  async findExistingSellerInquiry(listingId, sellerId) {
    const res = await query(
      `SELECT c.*,
              b.id AS b_id, b.name AS b_name, b.branch AS b_branch, b.year AS b_year,
              b.is_verified AS b_is_verified, b.avatar AS b_avatar, b.trust_score AS b_trust_score
       FROM chats c
       LEFT JOIN users b ON b.id = c.buyer_id
       WHERE c.listing_id = $1 AND c.seller_id = $2
       ORDER BY c.updated_at DESC LIMIT 1`,
      [listingId, sellerId]
    );
    if (!res.rows[0]) return null;
    const base = await hydrateChatRow(res.rows[0], sellerId);
    return {
      ...base,
      otherUser: toPublicChatPeer(res.rows[0], "b"),
    };
  },

  async createChat({ listingId, buyerId, sellerId, initialMessage }) {
    return withTransaction(async (client) => {
      const chatRes = await client.query(
        `INSERT INTO chats (listing_id, buyer_id, seller_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (listing_id, buyer_id) DO UPDATE SET updated_at = NOW()
         RETURNING *`,
        [listingId, buyerId, sellerId]
      );
      const chatRow = chatRes.rows[0];
      const existingMsgs = await client.query(
        "SELECT id FROM messages WHERE chat_id = $1 LIMIT 1",
        [chatRow.id]
      );
      if (existingMsgs.rowCount === 0) {
        await client.query(
          `INSERT INTO messages (chat_id, sender_id, is_system, type, text, status)
           VALUES ($1, $2, FALSE, 'text', $3, 'sent')`,
          [chatRow.id, buyerId, initialMessage]
        );
      }
      return hydrateChatRow(chatRow);
    });
  },

  async getMessagesPaginated(chatId, { cursor, since, limit = 50 } = {}) {
    const chat = await this.findById(chatId);
    if (!chat) return null;

    let messages;
    let hasMore = false;
    let nextCursor = null;

    if (since) {
      const missedRes = await query(
        `SELECT * FROM messages
         WHERE chat_id = $1 AND created_at > $2::timestamptz
         ORDER BY created_at ASC, id ASC`,
        [chat.id, since]
      );
      messages = missedRes.rows.map(mapMessageRow);
    } else {
      const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
      const decoded = decodeCursor(cursor);

      const params = [chat.id];
      let cursorClause = "";
      let idx = 2;
      if (decoded?.timestamp && decoded?.id) {
        cursorClause = `AND (created_at, id::text) < ($${idx}::timestamptz, $${idx + 1}::text)`;
        params.push(decoded.timestamp, decoded.id);
        idx += 2;
      }
      params.push(safeLimit + 1);

      const msgsRes = await query(
        `SELECT * FROM messages
         WHERE chat_id = $1 ${cursorClause}
         ORDER BY created_at DESC, id DESC
         LIMIT $${idx}`,
        params
      );

      hasMore = msgsRes.rows.length > safeLimit;
      const slicedDesc = hasMore ? msgsRes.rows.slice(0, safeLimit) : msgsRes.rows;
      messages = slicedDesc.reverse().map(mapMessageRow);
      const oldest = messages[0];
      nextCursor =
        hasMore && oldest
          ? encodeCursor({ id: oldest.id, timestamp: oldest.timestamp })
          : null;
    }

    const [listingRes, buyerRes, sellerRes] = await Promise.all([
      query(
        `SELECT l.*, COALESCE(ARRAY(SELECT li.url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.position ASC), ARRAY[]::TEXT[]) AS images
         FROM listings l WHERE l.id = $1`,
        [chat.listingId]
      ),
      query("SELECT * FROM users WHERE id = $1", [chat.buyerId]),
      query("SELECT * FROM users WHERE id = $1", [chat.sellerId]),
    ]);

    const formatPeer = (u) =>
      u
        ? {
            id: u.id,
            name: u.name,
            branch: u.branch,
            year: u.year,
            isVerified: Boolean(u.is_verified),
            avatar: u.avatar,
            trustScore: Number(u.trust_score ?? 5),
          }
        : null;

    return {
      chat,
      listing: listingRes.rows[0] || null,
      buyer: formatPeer(buyerRes.rows[0]),
      seller: formatPeer(sellerRes.rows[0]),
      messages,
      nextCursor,
      hasMore,
    };
  },

  async appendMessage(
    chatId,
    { id, senderId, text, type = "text", offerAmount = null, status = "sent" }
  ) {
    const cleanText = text.trim();
    const res = await withTransaction(async (client) => {
      const recent = await client.query(
        `SELECT * FROM messages
         WHERE chat_id = $1 AND (id::text = $4 OR (sender_id = $2 AND text = $3 AND created_at > NOW() - INTERVAL '3 seconds'))
         LIMIT 1`,
        [chatId, senderId, cleanText, id || ""]
      );
      if (recent.rows[0]) {
        return { deduplicated: true, row: recent.rows[0] };
      }

      const ins = await client.query(
        `INSERT INTO messages (id, chat_id, sender_id, is_system, type, text, offer_amount, status)
         VALUES (COALESCE($1::uuid, gen_random_uuid()), $2, $3, FALSE, $4, $5, $6, $7)
         RETURNING *`,
        [isUuid(id) ? id : null, chatId, senderId, type, cleanText, offerAmount, status]
      );
      await client.query("UPDATE chats SET updated_at = NOW() WHERE id = $1", [chatId]);
      return { deduplicated: false, row: ins.rows[0] };
    });

    const chat = await this.findById(chatId);
    return {
      deduplicated: res.deduplicated,
      message: mapMessageRow(res.row),
      chat,
    };
  },

  async markMessagesRead(chatId, readerId) {
    const res = await query(
      `UPDATE messages
       SET status = 'read', read_at = NOW()
       WHERE chat_id = $1
         AND is_system = FALSE
         AND sender_id IS DISTINCT FROM $2
         AND status <> 'read'
       RETURNING read_at`,
      [chatId, readerId]
    );
    return {
      updatedCount: res.rowCount,
      readAt: res.rows[0]?.read_at?.toISOString() || new Date().toISOString(),
    };
  },

  async createOffer(chatId, { offeredBy, amount, note = "", isFinalPrice = false }) {
    const numAmount = Number(amount);

    const msgRow = await withTransaction(async (client) => {
      const chatRes = await client.query(
        `SELECT c.*, l.price AS listing_price, l.status AS listing_status
         FROM chats c JOIN listings l ON l.id = c.listing_id
         WHERE c.id = $1 FOR UPDATE`,
        [chatId]
      );
      const chatRow = chatRes.rows[0];
      if (!chatRow) throw new RepoError(404, "CHAT_NOT_FOUND", "Chat not found.");

      if (chatRow.listing_status === "Sold" || chatRow.listing_status === "Rented Out") {
        throw new RepoError(400, "LISTING_CLOSED", "Cannot make an offer on a Sold or Rented listing.");
      }

      await client.query(
        "UPDATE offers SET status = 'expired' WHERE chat_id = $1 AND status = 'pending' AND expires_at <= NOW()",
        [chatId]
      );

      const pendingRes = await client.query(
        "SELECT 1 FROM offers WHERE chat_id = $1 AND status = 'pending' LIMIT 1",
        [chatId]
      );
      if (pendingRes.rowCount > 0) {
        throw new RepoError(
          409,
          "PENDING_OFFER_EXISTS",
          "There is already a pending offer in this chat. Wait for a response or expiry."
        );
      }

      const maxBound = chatRow.listing_price
        ? Math.max(Number(chatRow.listing_price) * 5, 500000)
        : 500000;
      if (!Number.isFinite(numAmount) || numAmount < 1 || numAmount > maxBound) {
        throw new RepoError(
          400,
          "INVALID_OFFER_AMOUNT",
          `Offer amount must be between ₹1 and ₹${maxBound.toLocaleString("en-IN")}.`
        );
      }

      const offerMsgText = note
        ? `🤝 ${isFinalPrice ? "Set Final Deal Price" : "Proposed Offer"}: ₹${numAmount.toLocaleString("en-IN")} ("${note}")`
        : `🤝 ${isFinalPrice ? "Set Final Deal Price" : "Proposed Offer"}: ₹${numAmount.toLocaleString("en-IN")}`;

      await client.query(
        `INSERT INTO offers (chat_id, offered_by, amount, status, is_final_price, note, expires_at)
         VALUES ($1, $2, $3, 'pending', $4, $5, NOW() + INTERVAL '24 hours')`,
        [chatId, offeredBy, numAmount, Boolean(isFinalPrice), note || ""]
      );
      const insMsg = await client.query(
        `INSERT INTO messages (chat_id, sender_id, is_system, type, text, offer_amount, is_final_price, note, status)
         VALUES ($1, $2, FALSE, 'offer', $3, $4, $5, $6, 'sent')
         RETURNING *`,
        [chatId, offeredBy, offerMsgText, numAmount, Boolean(isFinalPrice), note || ""]
      );
      await client.query("UPDATE chats SET updated_at = NOW() WHERE id = $1", [chatId]);
      return insMsg.rows[0];
    });

    const chat = await this.findById(chatId);
    return {
      activeOffer: chat.activeOffer,
      message: mapMessageRow(msgRow),
      chat,
    };
  },

  async respondOffer(chatId, { responderId, responderName, action, counterAmount, note = "" }) {
    const msgRow = await withTransaction(async (client) => {
      const chatRes = await client.query(
        `SELECT c.*, l.price AS listing_price, l.status AS listing_status
         FROM chats c JOIN listings l ON l.id = c.listing_id
         WHERE c.id = $1 FOR UPDATE`,
        [chatId]
      );
      const chatRow = chatRes.rows[0];
      if (!chatRow) throw new RepoError(404, "CHAT_NOT_FOUND", "Chat not found.");

      if (chatRow.seller_id !== responderId) {
        throw new RepoError(
          403,
          "ONLY_SELLER_CAN_RESPOND",
          "Only the seller can accept, decline, or counter an offer."
        );
      }

      if (chatRow.listing_status === "Sold" || chatRow.listing_status === "Rented Out") {
        throw new RepoError(400, "LISTING_CLOSED", "Listing is already Sold or Rented Out.");
      }

      const offerRes = await client.query(
        "SELECT * FROM offers WHERE chat_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
        [chatId]
      );
      const offer = offerRes.rows[0];
      if (!offer) throw new RepoError(404, "OFFER_NOT_FOUND", "Active offer not found.");

      if (offer.status === "pending" && offer.expires_at && new Date(offer.expires_at).getTime() <= Date.now()) {
        await client.query("UPDATE offers SET status = 'expired' WHERE id = $1", [offer.id]);
        throw new RepoError(400, "OFFER_EXPIRED", "This offer has expired after 24 hours.");
      }

      if (offer.status === "expired") {
        throw new RepoError(400, "OFFER_EXPIRED", "This offer has expired after 24 hours.");
      }

      if (offer.status !== "pending") {
        throw new RepoError(400, "OFFER_NOT_PENDING", "This offer has already been resolved.");
      }

      let systemMsgText = "";
      if (action === "accept") {
        await client.query("UPDATE offers SET status = 'accepted' WHERE id = $1", [offer.id]);
        await client.query("UPDATE chats SET final_amount = $1, updated_at = NOW() WHERE id = $2", [
          offer.amount,
          chatId,
        ]);
        systemMsgText = `🎉 Final Price Agreed: ₹${Number(offer.amount).toLocaleString("en-IN")} accepted by ${responderName || "Seller"}! Both parties can now Lock Deal.`;
      } else if (action === "decline") {
        await client.query("UPDATE offers SET status = 'declined' WHERE id = $1", [offer.id]);
        await client.query("UPDATE chats SET updated_at = NOW() WHERE id = $1", [chatId]);
        systemMsgText = `❌ Offer of ₹${Number(offer.amount).toLocaleString("en-IN")} was declined.`;
      } else if (action === "counter") {
        const numCounter = Number(counterAmount);
        const maxBound = chatRow.listing_price
          ? Math.max(Number(chatRow.listing_price) * 5, 500000)
          : 500000;
        if (!Number.isFinite(numCounter) || numCounter < 1 || numCounter > maxBound) {
          throw new RepoError(400, "INVALID_OFFER_AMOUNT", "Invalid counter-offer amount.");
        }
        await client.query(
          "UPDATE offers SET status = 'countered', counter_amount = $1, note = $2 WHERE id = $3",
          [numCounter, note || "", offer.id]
        );
        await client.query("UPDATE chats SET final_amount = $1, updated_at = NOW() WHERE id = $2", [
          numCounter,
          chatId,
        ]);
        systemMsgText = `🔄 Counter-offer proposed: ₹${numCounter.toLocaleString("en-IN")} by ${responderName || "Seller"}${note ? ` ("${note}")` : ""}.`;
      }

      const insMsg = await client.query(
        `INSERT INTO messages (chat_id, sender_id, is_system, type, text, status)
         VALUES ($1, NULL, TRUE, 'system', $2, 'sent')
         RETURNING *`,
        [chatId, systemMsgText]
      );
      return insMsg.rows[0];
    });

    const chat = await this.findById(chatId);
    return {
      activeOffer: chat.activeOffer,
      message: mapMessageRow(msgRow),
      chat,
      finalAmount: chat.finalAmount,
    };
  },
};
