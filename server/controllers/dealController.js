import { chats, listings, users, saveDB } from "../data/store.js";
import { getIO } from "../socket.js";
import { sendError } from "../utils/errors.js";

// Two-Sided Deal Confirmation Logic
export const confirmDeal = (req, res) => {
  const { listingId } = req.params;
  const userId = req.user.id;
  const { chatId, agreedPrice = null } = req.body;

  let chat;
  if (chatId) {
    chat = chats.find((c) => c.id === chatId && c.listingId === listingId);
    if (!chat) {
      return sendError(res, 404, "CHAT_NOT_FOUND", "Deal conversation not found.");
    }
    if (chat.buyerId !== userId && chat.sellerId !== userId) {
      return sendError(res, 403, "FORBIDDEN", "You are not a participant of this deal.");
    }
  } else {
    chat = chats.find(
      (c) => c.listingId === listingId && (c.buyerId === userId || c.sellerId === userId)
    );
    if (!chat) {
      const anyChat = chats.find((c) => c.listingId === listingId);
      if (anyChat) {
        return sendError(res, 403, "FORBIDDEN", "You are not a participant of this deal.");
      }
      return sendError(
        res,
        404,
        "DEAL_NOT_FOUND",
        "No active deal conversation found for this listing."
      );
    }
  }

  const listing = listings.find((l) => l.id === listingId);
  if (!listing) {
    return sendError(res, 404, "LISTING_NOT_FOUND", "Listing not found.");
  }

  if (chat.dealConfirmation?.buyerConfirmed && chat.dealConfirmation?.sellerConfirmed) {
    return sendError(res, 400, "DEAL_ALREADY_COMPLETED", "This deal has already been completed.");
  }

  if (listing.status === "Sold" || listing.status === "Rented Out") {
    return sendError(res, 400, "LISTING_CLOSED", "This listing is already sold or rented out.");
  }

  if (agreedPrice) {
    chat.finalAmount = Number(agreedPrice);
  } else if (!chat.finalAmount && chat.activeOffer?.amount) {
    chat.finalAmount = chat.activeOffer.amount;
  } else if (!chat.finalAmount) {
    chat.finalAmount = listing.price;
  }

  if (!chat.dealConfirmation) {
    chat.dealConfirmation = {
      buyerConfirmed: false,
      sellerConfirmed: false,
      completedAt: null,
    };
  }

  if (chat.buyerId === userId) {
    chat.dealConfirmation.buyerConfirmed = true;
  } else if (chat.sellerId === userId) {
    chat.dealConfirmation.sellerConfirmed = true;
  }

  const isBothConfirmed =
    chat.dealConfirmation.buyerConfirmed && chat.dealConfirmation.sellerConfirmed;

  if (isBothConfirmed) {
    chat.dealConfirmation.completedAt = new Date().toISOString();
    listing.status = listing.type === "Rent" ? "Rented Out" : "Sold";

    const buyer = users.find((u) => u.id === chat.buyerId);
    const seller = users.find((u) => u.id === chat.sellerId);
    if (buyer) buyer.dealsCount = (buyer.dealsCount || 0) + 1;
    if (seller) seller.dealsCount = (seller.dealsCount || 0) + 1;

    const dealPriceFormatted = chat.finalAmount
      ? `₹${chat.finalAmount.toLocaleString("en-IN")}`
      : `₹${listing.price.toLocaleString("en-IN")}`;
    chat.messages.push({
      id: `msg_sys_${Date.now()}`,
      senderId: "system",
      type: "system",
      text: `🎉 Deal Sealed at ${dealPriceFormatted}! Both parties confirmed the exchange. You can now view your digital deal receipt and leave ratings & reviews.`,
      timestamp: new Date().toISOString(),
    });
  } else {
    const partyName = chat.buyerId === userId ? "Buyer" : "Seller";
    const dealPriceFormatted = chat.finalAmount
      ? ` at ₹${chat.finalAmount.toLocaleString("en-IN")}`
      : "";
    chat.messages.push({
      id: `msg_sys_${Date.now()}`,
      senderId: "system",
      type: "system",
      text: `⏳ ${partyName} confirmed & locked the deal${dealPriceFormatted}. Waiting for the other party to confirm.`,
      timestamp: new Date().toISOString(),
    });
  }

  chat.updatedAt = new Date().toISOString();
  saveDB();

  const io = getIO();
  if (io) {
    io.to(`chat_${chat.id}`).emit("deal_status_updated", {
      chatId: chat.id,
      dealConfirmation: chat.dealConfirmation,
      isBothConfirmed,
      listingStatus: listing.status,
      listing,
      finalAmount: chat.finalAmount,
    });
    if (isBothConfirmed) {
      io.emit("listing_updated", listing);
    }
  }

  return res.json({
    success: true,
    isBothConfirmed,
    dealConfirmation: chat.dealConfirmation,
    listingStatus: listing.status,
    finalAmount: chat.finalAmount,
    message: isBothConfirmed
      ? "Deal fully completed by both sides! Rating unlocked."
      : "Your confirmation received! Waiting for the other party to confirm.",
  });
};
