import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import crypto from "node:crypto";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { sendOtp } from "../../lib/otp";

const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute
const MAX_PER_WINDOW = 3;

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const { session } = await authenticate.public.appProxy(request);
  if (!session) return json({ ok: false, error: "unauthorized" }, { status: 401 });

  const shop = session.shop;
  const body = await request.json();
  const phone = String(body?.phone || "").trim();
  if (!phone || phone.length < 6) {
    return json({ ok: false, error: "bad_phone" }, { status: 400 });
  }

  // Rate limit
  const since = new Date(Date.now() - RATE_LIMIT_WINDOW_MS);
  const recent = await prisma.otpSession.count({
    where: { shop, phone, createdAt: { gte: since } },
  });
  if (recent >= MAX_PER_WINDOW) {
    return json({ ok: false, error: "rate_limited" }, { status: 429 });
  }

  const settings = await prisma.shopSettings.findUnique({ where: { shop } });
  const provider = (settings?.otpProvider ?? "twilio") as "twilio" | "msg91" | "whatsapp";

  const code = String(Math.floor(100000 + Math.random() * 900000));
  const codeHash = crypto.createHash("sha256").update(code).digest("hex");

  await prisma.otpSession.create({
    data: {
      shop,
      phone,
      codeHash,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    },
  });

  try {
    await sendOtp({ provider, phone, code, shop });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("OTP send failed", err);
    return json({ ok: false, error: "send_failed" }, { status: 502 });
  }

  return json({ ok: true });
};
