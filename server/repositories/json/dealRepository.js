import { chats, listings, users, saveDB } from "../../data/store.js";
import { RepoError } from "../errors.js";

// Per-listing async mutex queue to serialize concurrent confirmations in JSON mode
const listingLocks = new Map();

const withListingLock = async (listingId, fn) => {
  const prev = listingLocks.get(listingId) || Promise.resolve();
  let release;
  const next = new Promise((resolve) => {
    release = resolve;
  });
  listingLocks.set(listingId, prev.then(() => next));

  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (listingLocks.get(listingId) === next) {
      listingLocks.delete(listingId);
    }
  }
};

export const dealRepo = {
  async confirmDeal({ listingId, chatId, userId, agreedPrice = null }) {
    return withListingLock(listingId, async () => {
      let chat;
      if (chatId) {
        chat = chats.find((c) => c.id === chatId && c.listingId === listingId);
        if (!chat) {
          throw new RepoError(404, "CHAT_NOT_FOUND", "Deal conversation not found.");
        }
        if (chat.buyerId !== userId && chat.sellerId !== userId) {
          throw new RepoError(403, "FORBIDDEN", "You are not a participant of this deal.");
        }
      } else {
        chat = chats.find(
          (c) => c.listingId === listingId && (c.buyerId === userId || c.sellerId === userId)
        );
        if (!chat) {
          const anyChat = chats.find((c) => c.listingId === listingId);
          if (anyChat) {
            throw new RepoError(403, "FORBIDDEN", "You are not a participant of this deal.");
          }
          throw new RepoError(
            404,
            "DEAL_NOT_FOUND",
            "No active deal conversation found for this listing."
          );
        }
      }

      const listing = listings.find((l) => l.id === listingId);
      if (!listing) {
        throw new RepoError(404, "LISTING_NOT_FOUND", "Listing not found.");
      }

      if (chat.dealConfirmation?.buyerConfirmed && chat.dealConfirmation?.sellerConfirmed) {
        throw new RepoError(400, "DEAL_ALREADY_COMPLETED", "This deal has already been completed.");
      }

      if (listing.status === "Sold" || listing.status === "Rented Out") {
        throw new RepoError(400, "LISTING_CLOSED", "This listing is already sold or rented out.");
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
        if (chat.dealConfirmation.buyerConfirmed) {
          throw new RepoError(409, "ALREADY_CONFIRMED", "You have already confirmed this deal.");
        }
        chat.dealConfirmation.buyerConfirmed = true;
      } else if (chat.sellerId === userId) {
        if (chat.dealConfirmation.sellerConfirmed) {
          throw new RepoError(409, "ALREADY_CONFIRMED", "You have already confirmed this deal.");
        }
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

      return {
        chatId: chat.id,
        buyerId: chat.buyerId,
        sellerId: chat.sellerId,
        isBothConfirmed,
        dealConfirmation: chat.dealConfirmation,
        listingStatus: listing.status,
        listing,
        finalAmount: chat.finalAmount,
      };
    });
  },

  async hasCompletedDeal(dealListingId, userA, userB) {
    return chats.some(
      (c) =>
        c.listingId === dealListingId &&
        c.dealConfirmation?.buyerConfirmed &&
        c.dealConfirmation?.sellerConfirmed &&
        ((c.buyerId === userA && c.sellerId === userB) ||
          (c.sellerId === userA && c.buyerId === userB))
    );
  },
};
