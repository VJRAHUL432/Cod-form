import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

/**
 * Storefront → /apps/cod-form/form-config
 * Returns the public form config + a subset of shop settings.
 * App-proxy requests are HMAC-validated by `authenticate.public.appProxy`.
 */
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, liquid } = await authenticate.public.appProxy(request);
  void liquid; // not used
  if (!session) return new Response("Unauthorized", { status: 401 });

  const shop = session.shop;

  const [settings, formConfig, upsells] = await Promise.all([
    prisma.shopSettings.findUnique({ where: { shop } }),
    prisma.formConfig.findUnique({ where: { shop } }),
    prisma.upsell.findMany({ where: { shop, enabled: true }, orderBy: { priority: "asc" } }),
  ]);

  return json(
    {
      enabled: settings?.enabled ?? false,
      otpRequired: settings?.otpRequired ?? false,
      otpProvider: settings?.otpProvider ?? "twilio",
      codFee: { cents: settings?.codFeeCents ?? 0, label: settings?.codFeeLabel ?? "" },
      pixels: {
        meta: settings?.metaPixelId || null,
        tiktok: settings?.tiktokPixelId || null,
        google: settings?.googleTagId || null,
      },
      form: formConfig ? safeParse(formConfig.config) : null,
      upsells: upsells.map((u) => ({ id: u.id, kind: u.kind, ...safeParse(u.config) })),
    },
    {
      headers: {
        // 60s edge cache; Shopify proxy preserves these
        "Cache-Control": "public, max-age=60",
      },
    },
  );
};

function safeParse(s: string) {
  try { return JSON.parse(s); } catch { return {}; }
}
