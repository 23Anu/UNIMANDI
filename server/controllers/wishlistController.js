import { wishlistRepo } from "../repositories/index.js";
import { sendError } from "../utils/errors.js";

export const getWishlist = async (req, res) => {
  const result = await wishlistRepo.listForUser(req.user.id);
  return res.json(result);
};

export const addToWishlist = async (req, res) => {
  try {
    const { listingId } = req.body;
    const result = await wishlistRepo.add(req.user.id, listingId);
    return res.status(201).json({ success: true, ...result });
  } catch (err) {
    if (err?.status && err?.code) {
      return sendError(res, err.status, err.code, err.message);
    }
    throw err;
  }
};

export const removeFromWishlist = async (req, res) => {
  const { listingId } = req.params;
  const result = await wishlistRepo.remove(req.user.id, listingId);
  return res.json({ success: true, ...result });
};
