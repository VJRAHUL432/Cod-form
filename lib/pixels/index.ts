/**
 * Server-side pixel events fired on order create.
 * Best-effort - all errors swallowed by callers.
 */
import crypto from "node:crypto";

type Args = {
  shop: string;
  settings: {
    metaPixelId?: string | null;
    tiktokPixelId?: string | null;
    googleTagId?: string | null;
  };
  order: {
    id: string;
    phone: string;
    email?: string | null;
    totalCents: number;
    currency: string;
  };
  items: { variantId: string; quantity: number }[];
};

export async function firePurchase(args: Args) {
  await Promise.allSettled([
    fireMetaPurchase(args),
    fireTiktokPurchase(args),
    fireGooglePurchase(args),
  ]);
}

const sha = (s: string) => crypto.createHash("sha256").update(s.trim().toLowerCase()).digest("hex");

async function fireMetaPurchase({ settings, order }: Args) {
  const pixelId = settings.metaPixelId;
  const token = process.env.META_CONVERSIONS_ACCESS_TOKEN;
  if (!pixelId || !token) return;

  const value = order.totalCents / 100;
  await fetch(
    `https://graph.facebook.com/v20.0/${pixelId}/events?access_token=${token}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        data: [
          {
            event_name: "Purchase",
            event_time: Math.floor(Date.now() / 1000),
            action_source: "website",
            user_data: {
              ph: [sha(order.phone)],
              ...(order.email ? { em: [sha(order.email)] } : {}),
            },
            custom_data: { value, currency: order.currency },
          },
        ],
      }),
    },
  ).catch(() => {});
}

async function fireTiktokPurchase({ settings, order }: Args) {
  const pixelId = settings.tiktokPixelId;
  const token = process.env.TIKTOK_EVENTS_ACCESS_TOKEN;
  if (!pixelId || !token) return;

  await fetch("https://business-api.tiktok.com/open_api/v1.3/event/track/", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Access-Token": token },
    body: JSON.stringify({
      pixel_code: pixelId,
      event: "Purchase",
      timestamp: new Date().toISOString(),
      context: {
        user: {
          phone_number: sha(order.phone),
          ...(order.email ? { email: sha(order.email) } : {}),
        },
      },
      properties: { value: order.totalCents / 100, currency: order.currency },
    }),
  }).catch(() => {});
}

async function fireGooglePurchase({ settings, order }: Args) {
  // Server-side conversion via Google Ads requires offline conversions
  // upload (gclid). Stub: log-only. Storefront-side gtag fires
  // client-side; that's the recommended approach for browser.
  if (!settings.googleTagId) return;
  // eslint-disable-next-line no-console
  console.log(`[google] purchase ${order.id} ${order.totalCents}${order.currency}`);
}
