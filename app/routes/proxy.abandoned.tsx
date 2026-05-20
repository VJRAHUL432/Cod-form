import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

/**
 * Storefront → POST /apps/cod-form/abandoned
 *
 * Capture in-progress form data so merchants can recover lost sales.
 * Called on field blur or unload via navigator.sendBeacon.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const { session } = await authenticate.public.appProxy(request);
  if (!session) return json({ ok: false }, { status: 401 });

  const shop = session.shop;
  const body = await request.json();
  const phone = String(body?.phone || "").trim() || null;
  const email = String(body?.email || "").trim() || null;
  const name = String(body?.name || "").trim() || null;
  const address = String(body?.address || "").trim() || null;
  const cart = body?.cart ?? [];
  const fields = body?.fields ?? {};

  if (!phone && !email) return json({ ok: false, error: "no_identity" }, { status: 400 });

  // Upsert by phone OR email (within last 24h) to avoid duplicates
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const existing = await prisma.abandonedForm.findFirst({
    where: {
      shop,
      recovered: false,
      createdAt: { gte: since },
      OR: [
        ...(phone ? [{ phone }] : []),
        ...(email ? [{ email }] : []),
      ],
    },
    orderBy: { createdAt: "desc" },
  });

  if (existing) {
    await prisma.abandonedForm.update({
      where: { id: existing.id },
      data: {
        phone: phone ?? existing.phone,
        email: email ?? existing.email,
        name: name ?? existing.name,
        address: address ?? existing.address,
        cart: JSON.stringify(cart),
        fields: JSON.stringify(fields),
      },
    });
  } else {
    await prisma.abandonedForm.create({
      data: {
        shop,
        phone,
        email,
        name,
        address,
        cart: JSON.stringify(cart),
        fields: JSON.stringify(fields),
      },
    });
  }
  return json({ ok: true });
};
