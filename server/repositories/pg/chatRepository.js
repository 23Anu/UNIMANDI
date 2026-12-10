import { query, withTransaction } from "../../config/pg.js";
import { encodeCursor, decodeCursor } from "../../utils/pagination.js";
import { sanitizeDealForUser } from "../../utils/dealPass.js";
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
  clientId: m.client_id || null,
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

const mapPgDealRow = (deal) =>
  deal
    ? {
        buyerId: deal.buyer_id,
        sellerId: deal.seller_id,
        agreedPrice: deal.agreed_price !== null ? Number(deal.agreed_price) : null,
        paymentStatus: deal.payment_status || "unpaid",
        razorpayOrderId: deal.razorpay_order_id || null,
        paidAt: deal.paid_at instanceof Date ? deal.paid_at.toISOString() : deal.paid_at || null,
        passCode: deal.pass_code || null,
        passStatus: deal.pass_status || null,
        passIssuedAt:
          deal.pass_issued_at instanceof Date
            ? deal.pass_issued_at.toISOString()
            : deal.pass_issued_at || null,
        qrDataPayload: deal.qr_data_payload || null,
        redeemedAt:
          deal.redeemed_at instanceof Date
            ? deal.redeemed_at.toISOString()
            : deal.redeemed_at || null,
      }
    : null;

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
    deal: deal ? sanitizeDealForUser(mapPgDealRow(deal), forUserId, {
      buyerId: chatRow.buyer_id,
      sellerId: chatRow.seller_id,
      finalAmount: chatRow.final_amount !== null ? Number(chatRow.final_amount) : null,
    }) : null,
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

    if (res.rows.length === 0) return [];
    const chatIds = res.rows.map((r) => r.id);

    await query(
      "UPDATE offers SET status = 'expired' WHERE chat_id = ANY($1::uuid[]) AND status = 'pending' AND expires_at <= NOW()",
      [chatIds]
    );

    const [offersRes, dealsRes, msgsRes] = await Promise.all([
      query(
        `SELECT DISTINCT ON (chat_id) *
         FROM offers
         WHERE chat_id = ANY($1::uuid[])
         ORDER BY chat_id, created_at DESC`,
        [chatIds]
      ),
      query("SELECT * FROM deals WHERE chat_id = ANY($1::uuid[])", [chatIds]),
      query(
        `SELECT * FROM messages
         WHERE chat_id = ANY($1::uuid[])
         ORDER BY created_at ASC, id ASC`,
        [chatIds]
      ),
    ]);

    const offerByChat = new Map(offersRes.rows.map((o) => [o.chat_id, o]));
    const dealByChat = new Map(dealsRes.rows.map((d) => [d.chat_id, d]));
    const msgsByChat = new Map();
    for (const m of msgsRes.rows) {
      const list = msgsByChat.get(m.chat_id) || [];
      list.push(mapMessageRow(m));
      msgsByChat.set(m.chat_id, list);
    }

    return res.rows.map((row) => {
      const offer = offerByChat.get(row.id);
      const deal = dealByChat.get(row.id);
      const messages = msgsByChat.get(row.id) || [];
      const unreadCount = messages.filter(
        (m) => m.senderId !== userId && m.senderId !== "system" && m.status !== "read"
      ).length;
      const otherPrefix = row.buyer_id === userId ? "s" : "b";

      return {
        id: row.id,
        listingId: row.listing_id,
        buyerId: row.buyer_id,
        sellerId: row.seller_id,
        finalAmount: row.final_amount !== null ? Number(row.final_amount) : undefined,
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
        deal: deal
          ? sanitizeDealForUser(mapPgDealRow(deal), userId, {
              buyerId: row.buyer_id,
              sellerId: row.seller_id,
              finalAmount: row.final_amount !== null ? Number(row.final_amount) : null,
            })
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
        updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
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
        lastMessage: messages[messages.length - 1] || null,
      };
    });
  },

  async findById(id, forUserId = null) {
    if (!id) return null;
    const res = await query(
      `SELECT * FROM chats WHERE ${isUuid(id) ? "id = $1" : "external_id = $1"} LIMIT 1`,
      [id]
    );
    return hydrateChatRow(res.rows[0], forUserId);
  },

  async findByListingAndParticipants(listingId, buyerId, sellerId) {
    const res = await query(
      "SELECT * FROM chats WHERE listing_id = $1 AND buyer_id = $2 AND seller_id = $3 LIMIT 1",
      [listingId, buyerId, sellerId]
    );
    return hydrateChatRow(res.rows[0], buyerId);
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
    const chatRow = await withTransaction(async (client) => {
      const chatRes = await client.query(
        `INSERT INTO chats (listing_id, buyer_id, seller_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (listing_id, buyer_id) DO UPDATE SET updated_at = NOW()
         RETURNING *`,
        [listingId, buyerId, sellerId]
      );
      const created = chatRes.rows[0];
      const existingMsgs = await client.query(
        "SELECT id FROM messages WHERE chat_id = $1 LIMIT 1",
        [created.id]
      );
      if (existingMsgs.rowCount === 0) {
        await client.query(
          `INSERT INTO messages (chat_id, sender_id, is_system, type, text, status)
           VALUES ($1, $2, FALSE, 'text', $3, 'sent')`,
          [created.id, buyerId, initialMessage]
        );
      }
      return created;
    });
    return hydrateChatRow(chatRow, buyerId);
  },

  async getMessagesPaginated(chatId, { cursor, since, limit = 50, forUserId = null } = {}) {
    const chat = await this.findById(chatId, forUserId);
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
    { id, clientId = null, senderId, text, type = "text", offerAmount = null, status = "sent" }
  ) {
    const cleanText = text.trim();
    const effectiveClientId = clientId || id || null;
    const res = await withTransaction(async (client) => {
      const recent = await client.query(
        `SELECT * FROM messages
         WHERE chat_id = $1 AND (
           ($4 <> '' AND (client_id = $4 OR id::text = $4))
           OR ($4 = '' AND sender_id = $2 AND text = $3 AND created_at > NOW() - INTERVAL '3 seconds')
         )
         LIMIT 1`,
        [chatId, senderId, cleanText, effectiveClientId || ""]
      );
      if (recent.rows[0]) {
        return { deduplicated: true, row: recent.rows[0] };
      }

      const ins = await client.query(
        `INSERT INTO messages (id, client_id, chat_id, sender_id, is_system, type, text, offer_amount, status)
         VALUES (COALESCE($1::uuid, gen_random_uuid()), $2, $3, $4, FALSE, $5, $6, $7, $8)
         RETURNING *`,
        [
          isUuid(id) ? id : null,
          effectiveClientId,
          chatId,
          senderId,
          type,
          cleanText,
          offerAmount,
          status,
        ]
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

      const dealCheck = await client.query(
        "SELECT payment_status FROM deals WHERE chat_id = $1 LIMIT 1",
        [chatId]
      );
      if (
        dealCheck.rows[0]?.payment_status === "paid" ||
        dealCheck.rows[0]?.payment_status === "redeemed"
      ) {
        throw new RepoError(409, "DEAL_ALREADY_PAID", "Payment for this deal has already been verified.");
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

      if (chatRow.buyer_id !== responderId && chatRow.seller_id !== responderId) {
        throw new RepoError(403, "FORBIDDEN", "You are not a participant of this chat.");
      }

      if (chatRow.listing_status === "Sold" || chatRow.listing_status === "Rented Out") {
        throw new RepoError(400, "LISTING_CLOSED", "Listing is already Sold or Rented Out.");
      }

      const paidCheck = await client.query(
        "SELECT payment_status FROM deals WHERE chat_id = $1 LIMIT 1",
        [chatId]
      );
      if (
        paidCheck.rows[0]?.payment_status === "paid" ||
        paidCheck.rows[0]?.payment_status === "redeemed"
      ) {
        throw new RepoError(409, "DEAL_ALREADY_PAID", "Payment for this deal has already been verified.");
      }

      const offerRes = await client.query(
        "SELECT * FROM offers WHERE chat_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
        [chatId]
      );
      const offer = offerRes.rows[0];
      if (!offer) throw new RepoError(404, "OFFER_NOT_FOUND", "Active offer not found.");

      if (offer.offered_by === responderId) {
        throw new RepoError(
          403,
          "CANNOT_RESPOND_TO_OWN_OFFER",
          "You cannot respond to your own offer. Wait for the other party to accept, decline, or counter."
        );
      }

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

      const partyLabel = responderId === chatRow.seller_id ? "Seller" : "Buyer";
      let insMsg;

      if (action === "accept") {
        const agreedAmt = Number(offer.amount);
        await client.query("UPDATE offers SET status = 'accepted' WHERE id = $1", [offer.id]);
        await client.query("UPDATE chats SET final_amount = $1, updated_at = NOW() WHERE id = $2", [
          agreedAmt,
          chatId,
        ]);
        await client.query(
          `INSERT INTO deals (chat_id, listing_id, buyer_id, seller_id, agreed_price)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (chat_id) DO UPDATE SET agreed_price = EXCLUDED.agreed_price`,
          [chatId, chatRow.listing_id, chatRow.buyer_id, chatRow.seller_id, agreedAmt]
        );
        const sysText = `🎉 Final Price Agreed: ₹${agreedAmt.toLocaleString("en-IN")} accepted by ${responderName || partyLabel}! Buyer can now complete verified payment.`;
        insMsg = await client.query(
          `INSERT INTO messages (chat_id, sender_id, is_system, type, text, status)
           VALUES ($1, NULL, TRUE, 'system', $2, 'sent')
           RETURNING *`,
          [chatId, sysText]
        );
      } else if (action === "decline") {
        await client.query("UPDATE offers SET status = 'declined' WHERE id = $1", [offer.id]);
        await client.query("UPDATE chats SET updated_at = NOW() WHERE id = $1", [chatId]);
        const sysText = `❌ Offer of ₹${Number(offer.amount).toLocaleString("en-IN")} was declined by ${responderName || partyLabel}.`;
        insMsg = await client.query(
          `INSERT INTO messages (chat_id, sender_id, is_system, type, text, status)
           VALUES ($1, NULL, TRUE, 'system', $2, 'sent')
           RETURNING *`,
          [chatId, sysText]
        );
      } else if (action === "counter") {
        const numCounter = Number(counterAmount);
        const maxBound = chatRow.listing_price
          ? Math.max(Number(chatRow.listing_price) * 5, 500000)
          : 500000;
        if (!Number.isFinite(numCounter) || numCounter < 1 || numCounter > maxBound) {
          throw new RepoError(400, "INVALID_OFFER_AMOUNT", "Invalid counter-offer amount.");
        }
        await client.query(
          "UPDATE offers SET status = 'countered', counter_amount = $1 WHERE id = $2",
          [numCounter, offer.id]
        );
        await client.query(
          `INSERT INTO offers (chat_id, offered_by, amount, counter_amount, status, is_final_price, note, expires_at)
           VALUES ($1, $2, $3, $3, 'pending', FALSE, $4, NOW() + INTERVAL '24 hours')`,
          [chatId, responderId, numCounter, note || ""]
        );
        await client.query("UPDATE chats SET updated_at = NOW() WHERE id = $1", [chatId]);
        const counterMsgText = note
          ? `🔄 Counter-offer proposed: ₹${numCounter.toLocaleString("en-IN")} by ${responderName || partyLabel} ("${note}")`
          : `🔄 Counter-offer proposed: ₹${numCounter.toLocaleString("en-IN")} by ${responderName || partyLabel}`;
        insMsg = await client.query(
          `INSERT INTO messages (chat_id, sender_id, is_system, type, text, offer_amount, is_final_price, note, status)
           VALUES ($1, $2, FALSE, 'offer', $3, $4, FALSE, $5, 'sent')
           RETURNING *`,
          [chatId, responderId, counterMsgText, numCounter, note || ""]
        );
      }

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
