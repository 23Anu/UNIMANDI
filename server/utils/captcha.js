export const isCaptchaEnabled = () => Boolean(process.env.TURNSTILE_SECRET_KEY);

export const verifyTurnstileToken = async (token, remoteIp = "") => {
  const secret = process.env.TURNSTILE_SECRET_KEY || "";

  if (!secret) {
    if (process.env.REQUIRE_CAPTCHA === "true") {
      return { ok: false, message: "CAPTCHA secret is not configured on the server." };
    }
    return { ok: true, skipped: true };
  }

  if (!token || typeof token !== "string" || !token.trim()) {
    return {
      ok: false,
      message: "Please complete the Turnstile verification check before signing up.",
    };
  }

  try {
    const body = new URLSearchParams({
      secret,
      response: token.trim(),
      ...(remoteIp ? { remoteip: remoteIp } : {}),
    });

    const resp = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const data = await resp.json();
    if (!data?.success) {
      return { ok: false, message: "CAPTCHA verification failed. Please try again." };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: "Could not verify CAPTCHA challenge. Please retry." };
  }
};
