import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { createCodOrder, type CodOrderInput } from "../../lib/orders";
import { firePurchase } from "../../lib/pixels";

/**
 * Storefront → POST /apps/cod-form/create-order
 *
 * Body (JSON):
 *   {
 *     items: [{ variantId, quantity }],
 *     customer: { name, phone, email? },
 *     shipping: { address1, address2?, city, province?, country, zip? },
 *     notes?, otpToken?, utm?
 *   }
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const { session, admin } = await authenticate.public.appProxy(request);
  if (!session || !admin) return json({ ok: false, error: "unauthorized" }, { status: 401 });

  const shop = session.shop;
  const body = (await request.json()) as Partial<CodOrderInput> & { otpToken?: string };

  // Basic validation
  if (!body?.customer?.phone || !body?.customer?.name) {
    return json({ ok: false, error: "missing_customer" }, { status: 400 });
  }
  if (!body?.items?.length) {
    return json({ ok: false, error: "empty_cart" }, { status: 400 });
  }

  const settings = await prisma.shopSettings.findUnique({ where: { shop } });
  if (!settings?.enabled) {
    return json({ ok: false, error: "disabled" }, { status: 403 });
  }

  // OTP gate
  if (settings.otpRequired) {
    const ok = await prisma.otpSession.findFirst({
      where: { shop, phone: body.customer.phone, verified: true },
      orderBy: { createdAt: "desc" },
    });
    if (!ok) return json({ ok: false, error: "otp_required" }, { status: 403 });
  }

  try {
    const result = await createCodOrder(admin, {
      items: body.items!,
      customer: body.customer!,
      shipping: body.shipping!,
      notes: body.notes,
      tag: settings.orderTag,
      financialStatus: settings.financialStatus,
      codFee: settings.codFeeCents > 0
        ? { cents: settings.codFeeCents, label: settings.codFeeLabel }
        : undefined,
    });

    const record = await prisma.orderRecord.create({
      data: {
        shop,
        shopifyOrderId: result.orderId,
        shopifyOrderName: result.orderName,
        customerName: body.customer.name,
        phone: body.customer.phone,
        email: body.customer.email ?? null,
        address1: body.shipping?.address1 ?? "",
        address2: body.shipping?.address2 ?? null,
        city: body.shipping?.city ?? null,
        province: body.shipping?.province ?? null,
        country: body.shipping?.country ?? null,
        zip: body.shipping?.zip ?? null,
        items: JSON.stringify(body.items),
        totalCents: result.totalCents,
        currency: result.currency,
        utm: JSON.stringify(body.utm ?? {}),
      },
    });

    // Mark any abandoned form for this phone as recovered
    await prisma.abandonedForm.updateMany({
      where: { shop, phone: body.customer.phone, recovered: false },
      data: { recovered: true, recoveredOrderId: result.orderId },
    });

    // Fire server-side pixel events (best-effort)
    firePurchase({ shop, settings, order: record, items: body.items! }).catch(() => {});

    return json({ ok: true, orderId: result.orderId, orderName: result.orderName });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("create-order failed", err);
    return json({ ok: false, error: "create_failed" }, { status: 500 });
  }
};
