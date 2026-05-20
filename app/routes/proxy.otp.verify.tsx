import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import crypto from "node:crypto";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

const MAX_ATTEMPTS = 5;

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const { session } = await authenticate.public.appProxy(request);
  if (!session) return json({ ok: false, error: "unauthorized" }, { status: 401 });

  const shop = session.shop;
  const body = await request.json();
  const phone = String(body?.phone || "").trim();
  const code = String(body?.code || "").trim();
  if (!phone || !code) return json({ ok: false, error: "missing_fields" }, { status: 400 });

  const otp = await prisma.otpSession.findFirst({
    where: { shop, phone, verified: false },
    orderBy: { createdAt: "desc" },
  });

  if (!otp) return json({ ok: false, error: "not_found" }, { status: 404 });
  if (otp.expiresAt < new Date()) return json({ ok: false, error: "expired" }, { status: 410 });
  if (otp.attempts >= MAX_ATTEMPTS) return json({ ok: false, error: "too_many_attempts" }, { status: 429 });

  const codeHash = crypto.createHash("sha256").update(code).digest("hex");
  if (codeHash !== otp.codeHash) {
    await prisma.otpSession.update({ where: { id: otp.id }, data: { attempts: otp.attempts + 1 } });
    return json({ ok: false, error: "wrong_code" }, { status: 400 });
  }

  await prisma.otpSession.update({ where: { id: otp.id }, data: { verified: true } });
  return json({ ok: true });
};
