import { isPostgresConfigured } from "../config/pg.js";

import { userRepo as jsonUserRepo } from "./json/userRepository.js";
import { listingRepo as jsonListingRepo } from "./json/listingRepository.js";
import { chatRepo as jsonChatRepo } from "./json/chatRepository.js";
import { dealRepo as jsonDealRepo } from "./json/dealRepository.js";
import { storeRepo as jsonStoreRepo } from "./json/storeRepository.js";
import { ratingRepo as jsonRatingRepo } from "./json/ratingRepository.js";
import { safetyRepo as jsonSafetyRepo } from "./json/safetyRepository.js";
import { pushRepo as jsonPushRepo } from "./json/pushRepository.js";
import { wishlistRepo as jsonWishlistRepo } from "./json/wishlistRepository.js";

import { userRepo as pgUserRepo } from "./pg/userRepository.js";
import { listingRepo as pgListingRepo } from "./pg/listingRepository.js";
import { chatRepo as pgChatRepo } from "./pg/chatRepository.js";
import { dealRepo as pgDealRepo } from "./pg/dealRepository.js";
import { storeRepo as pgStoreRepo } from "./pg/storeRepository.js";
import { ratingRepo as pgRatingRepo } from "./pg/ratingRepository.js";
import { safetyRepo as pgSafetyRepo } from "./pg/safetyRepository.js";
import { pushRepo as pgPushRepo } from "./pg/pushRepository.js";
import { wishlistRepo as pgWishlistRepo } from "./pg/wishlistRepository.js";

const usePg = () => isPostgresConfigured();

export const getActiveDriver = () => (usePg() ? "pg" : "json");

export const userRepo = new Proxy({}, { get: (_, prop) => (usePg() ? pgUserRepo : jsonUserRepo)[prop] });
export const listingRepo = new Proxy({}, { get: (_, prop) => (usePg() ? pgListingRepo : jsonListingRepo)[prop] });
export const chatRepo = new Proxy({}, { get: (_, prop) => (usePg() ? pgChatRepo : jsonChatRepo)[prop] });
export const dealRepo = new Proxy({}, { get: (_, prop) => (usePg() ? pgDealRepo : jsonDealRepo)[prop] });
export const storeRepo = new Proxy({}, { get: (_, prop) => (usePg() ? pgStoreRepo : jsonStoreRepo)[prop] });
export const ratingRepo = new Proxy({}, { get: (_, prop) => (usePg() ? pgRatingRepo : jsonRatingRepo)[prop] });
export const safetyRepo = new Proxy({}, { get: (_, prop) => (usePg() ? pgSafetyRepo : jsonSafetyRepo)[prop] });
export const pushRepo = new Proxy({}, { get: (_, prop) => (usePg() ? pgPushRepo : jsonPushRepo)[prop] });
export const wishlistRepo = new Proxy({}, { get: (_, prop) => (usePg() ? pgWishlistRepo : jsonWishlistRepo)[prop] });
