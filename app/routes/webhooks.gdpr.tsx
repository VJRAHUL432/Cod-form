import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

/**
 * Mandatory Shopify GDPR webhooks:
 *   - customers/data_request
 *   - customers/redact
 *   - shop/redact
 *
 * All three are routed here; we branch on `topic`.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { topic, shop, payload } = await authenticate.webhook(request);
  // eslint-disable-next-line no-console
  console.log(`GDPR webhook received: ${topic} for ${shop}`);

  switch (topic) {
    case "CUSTOMERS_DATA_REQUEST": {
      // Merchant must respond within 30 days. We don't store customer data
      // beyond phone+name+address used to create orders. Log the request
      // for manual fulfillment by the app owner.
      // eslint-disable-next-line no-console
      console.log("Data request payload:", JSON.stringify(payload));
      break;
    }
    case "CUSTOMERS_REDACT": {
      const phone = (payload as any)?.customer?.phone as string | undefined;
      const email = (payload as any)?.customer?.email as string | undefined;
      if (phone) {
        await prisma.abandonedForm.deleteMany({ where: { shop, phone } });
        await prisma.otpSession.deleteMany({ where: { shop, phone } });
      }
      if (email) {
        await prisma.abandonedForm.deleteMany({ where: { shop, email } });
      }
      break;
    }
    case "SHOP_REDACT": {
      await prisma.shopSettings.deleteMany({ where: { shop } });
      await prisma.formConfig.deleteMany({ where: { shop } });
      await prisma.upsell.deleteMany({ where: { shop } });
      await prisma.orderRecord.deleteMany({ where: { shop } });
      await prisma.abandonedForm.deleteMany({ where: { shop } });
      await prisma.otpSession.deleteMany({ where: { shop } });
      await prisma.session.deleteMany({ where: { shop } });
      break;
    }
    default:
      throw new Response(`Unhandled GDPR topic: ${topic}`, { status: 404 });
  }
  return new Response();
};
