import { dealRepo, chatRepo, safetyRepo } from "../repositories/index.js";
import { getIO } from "../socket.js";
import { sendError } from "../utils/errors.js";

// Transactional Two-Sided Deal Confirmation
export const confirmDeal = async (req, res) => {
  try {
    const { listingId } = req.params;
    const { chatId, agreedPrice = null } = req.body;

    if (chatId) {
      const chat = await chatRepo.findById(chatId);
      if (chat && (chat.buyerId === req.user.id || chat.sellerId === req.user.id)) {
        const peerId = chat.buyerId === req.user.id ? chat.sellerId : chat.buyerId;
        if (await safetyRepo.isBlockedBetween(req.user.id, peerId)) {
          return sendError(
            res,
            403,
            "USER_BLOCKED",
            "Deal confirmation is disabled because one of you has blocked the other."
          );
        }
      }
    }

    const result = await dealRepo.confirmDeal({
      listingId,
      chatId,
      userId: req.user.id,
      agreedPrice,
    });

    const io = getIO();
    if (io) {
      io.to(`chat_${result.chatId}`).emit("deal_status_updated", {
        chatId: result.chatId,
        dealConfirmation: result.dealConfirmation,
        isBothConfirmed: result.isBothConfirmed,
        listingStatus: result.listingStatus,
        listing: result.listing,
        finalAmount: result.finalAmount,
      });
      if (result.isBothConfirmed) {
        io.emit("listing_updated", result.listing);
      }
    }

    return res.json({
      success: true,
      isBothConfirmed: result.isBothConfirmed,
      dealConfirmation: result.dealConfirmation,
      listingStatus: result.listingStatus,
      finalAmount: result.finalAmount,
      message: result.isBothConfirmed
        ? "Deal fully completed by both sides! Rating unlocked."
        : "Your confirmation received! Waiting for the other party to confirm.",
    });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    console.error("Deal confirm error:", err);
    return sendError(res, 500, "DEAL_ERROR", "Failed to confirm deal.");
  }
};
