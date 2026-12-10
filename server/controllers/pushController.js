import { pushRepo } from "../repositories/index.js";
import { getVapidPublicKey, isPushEnabled } from "../services/pushService.js";

export const getVapidKey = (_req, res) => {
  return res.json({
    enabled: isPushEnabled(),
    publicKey: getVapidPublicKey(),
  });
};

export const subscribePush = async (req, res) => {
  const { endpoint, keys } = req.body;
  await pushRepo.upsertSubscription({
    userId: req.user.id,
    endpoint,
    keys,
  });
  return res.status(201).json({ success: true, message: "Push notifications enabled." });
};

export const unsubscribePush = async (req, res) => {
  const { endpoint } = req.body;
  await pushRepo.removeByEndpoint(endpoint, req.user.id);
  return res.json({ success: true, message: "Push notifications disabled." });
};
