import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Form, useActionData, useLoaderData } from "@remix-run/react";
import { Page, Card, Layout, BlockStack, TextField, Button, Banner, FormLayout, Text } from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const settings = await prisma.shopSettings.upsert({
    where: { shop: session.shop },
    update: {},
    create: { shop: session.shop },
  });
  return { settings };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const fd = await request.formData();
  await prisma.shopSettings.update({
    where: { shop: session.shop },
    data: {
      metaPixelId: String(fd.get("metaPixelId") || "") || null,
      tiktokPixelId: String(fd.get("tiktokPixelId") || "") || null,
      googleTagId: String(fd.get("googleTagId") || "") || null,
    },
  });
  return json({ ok: true });
};

export default function Pixels() {
  const { settings } = useLoaderData<typeof loader>();
  const a = useActionData<typeof action>();
  return (
    <Page title="Pixels & tracking" backAction={{ url: "/app" }}>
      <Layout>
        <Layout.Section>
          {a?.ok && <Banner tone="success">Saved.</Banner>}
          <Card>
            <Form method="post">
              <BlockStack gap="400">
                <Text as="p" tone="subdued">
                  Track COD form views, submits and orders to your ad platforms.
                </Text>
                <FormLayout>
                  <TextField label="Meta (Facebook) Pixel ID" name="metaPixelId" defaultValue={settings.metaPixelId ?? ""} autoComplete="off" />
                  <TextField label="TikTok Pixel ID" name="tiktokPixelId" defaultValue={settings.tiktokPixelId ?? ""} autoComplete="off" />
                  <TextField label="Google Tag / Ads Conversion ID" name="googleTagId" defaultValue={settings.googleTagId ?? ""} autoComplete="off" />
                </FormLayout>
                <Button submit variant="primary">Save</Button>
              </BlockStack>
            </Form>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
