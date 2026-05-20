import type { LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  Text,
  InlineStack,
  Badge,
  Button,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const [orderCount, abandonedCount, settings] = await Promise.all([
    prisma.orderRecord.count({ where: { shop } }),
    prisma.abandonedForm.count({ where: { shop, recovered: false } }),
    prisma.shopSettings.findUnique({ where: { shop } }),
  ]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayOrders = await prisma.orderRecord.count({
    where: { shop, createdAt: { gte: today } },
  });

  return { shop, orderCount, todayOrders, abandonedCount, enabled: settings?.enabled ?? false };
};

export default function Dashboard() {
  const { shop, orderCount, todayOrders, abandonedCount, enabled } =
    useLoaderData<typeof loader>();

  return (
    <Page title="Cod-form" subtitle={shop}>
      <Layout>
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <InlineStack align="space-between">
                <Text as="h2" variant="headingMd">App status</Text>
                <Badge tone={enabled ? "success" : "attention"}>
                  {enabled ? "Active" : "Disabled"}
                </Badge>
              </InlineStack>
              <Text as="p" tone="subdued">
                Configure your COD form, upsells, OTP and pixels from the menu.
              </Text>
              <InlineStack gap="200">
                <Button url="/app/form-designer" variant="primary">Open Form Designer</Button>
                <Button url="/app/settings">Settings</Button>
              </InlineStack>
            </BlockStack>
          </Card>
        </Layout.Section>

        <Layout.Section variant="oneThird">
          <Card>
            <BlockStack gap="200">
              <Text as="h3" variant="headingSm">COD orders today</Text>
              <Text as="p" variant="heading2xl">{todayOrders}</Text>
            </BlockStack>
          </Card>
        </Layout.Section>
        <Layout.Section variant="oneThird">
          <Card>
            <BlockStack gap="200">
              <Text as="h3" variant="headingSm">Total COD orders</Text>
              <Text as="p" variant="heading2xl">{orderCount}</Text>
            </BlockStack>
          </Card>
        </Layout.Section>
        <Layout.Section variant="oneThird">
          <Card>
            <BlockStack gap="200">
              <Text as="h3" variant="headingSm">Abandoned forms</Text>
              <Text as="p" variant="heading2xl">{abandonedCount}</Text>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
