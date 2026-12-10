import { createRequire } from "node:module";
import { pushRepo } from "../repositories/index.js";

const require = createRequire(import.meta.url);
const webpush = require("web-push");

let configured = false;

const ensureConfigured = () => {
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:support@unimandi.campus";

  if (pub && priv && !configured) {
    webpush.setVapidDetails(subject, pub, priv);
    configured = true;
  }
  return Boolean(pub && priv);
};

export const getVapidPublicKey = () => process.env.VAPID_PUBLIC_KEY || "";
export const isPushEnabled = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

export const sendPushToUser = async (userId, payload) => {
  if (!ensureConfigured() || !userId) return;

  try {
    const subs = await pushRepo.listForUser(userId);
    if (!subs.length) return;

    const data = JSON.stringify({
      title: payload.title || "UniMandi",
      body: payload.body || "",
      chatId: payload.chatId || null,
      url: payload.url || "/",
    });

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: sub.keys },
            data
          );
        } catch (err) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await pushRepo.removeByEndpoint(sub.endpoint, userId);
          }
        }
      })
    );
  } catch (err) {
    console.warn("Web Push delivery warning:", err?.message || err);
  }
};
