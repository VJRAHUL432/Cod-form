import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, session, topic } = await authenticate.webhook(request);
  // eslint-disable-next-line no-console
  console.log(`Received ${topic} webhook for ${shop}`);

  if (session) {
    await prisma.session.deleteMany({ where: { shop } });
  }

  // Optional: delete shop-scoped data on uninstall (or leave for re-install)
  // await prisma.shopSettings.deleteMany({ where: { shop } });
  // await prisma.formConfig.deleteMany({ where: { shop } });
  // await prisma.upsell.deleteMany({ where: { shop } });
  // await prisma.orderRecord.deleteMany({ where: { shop } });
  // await prisma.abandonedForm.deleteMany({ where: { shop } });
  // await prisma.otpSession.deleteMany({ where: { shop } });

  return new Response();
};
