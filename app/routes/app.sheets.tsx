import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Form, useActionData, useLoaderData } from "@remix-run/react";
import { Page, Card, Layout, BlockStack, TextField, Button, Banner, FormLayout, Text } from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { syncPendingOrdersToSheet } from "../../lib/sheets/sync";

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
  const intent = String(fd.get("intent") || "save");

  if (intent === "sync") {
    const result = await syncPendingOrdersToSheet(session.shop);
    return json({ ok: true, synced: result.synced });
  }

  await prisma.shopSettings.update({
    where: { shop: session.shop },
    data: {
      sheetsSpreadsheetId: String(fd.get("sheetsSpreadsheetId") || "") || null,
      sheetsTabName: String(fd.get("sheetsTabName") || "Orders"),
    },
  });
  return json({ ok: true });
};

export default function Sheets() {
  const { settings } = useLoaderData<typeof loader>();
  const a = useActionData<typeof action>();
  return (
    <Page title="Google Sheets export" backAction={{ url: "/app" }}>
      <Layout>
        <Layout.Section>
          {a?.ok && <Banner tone="success">{a.synced != null ? `Synced ${a.synced} order(s).` : "Saved."}</Banner>}
          <Card>
            <Form method="post">
              <BlockStack gap="400">
                <Text as="p" tone="subdued">
                  Push every COD order into a Google Sheet. Share the sheet with the service account
                  email configured server-side (see README) before saving.
                </Text>
                <FormLayout>
                  <TextField
                    label="Spreadsheet ID"
                    name="sheetsSpreadsheetId"
                    defaultValue={settings.sheetsSpreadsheetId ?? ""}
                    helpText="From the Google Sheets URL: docs.google.com/spreadsheets/d/<ID>/..."
                    autoComplete="off"
                  />
                  <TextField
                    label="Tab name"
                    name="sheetsTabName"
                    defaultValue={settings.sheetsTabName}
                    autoComplete="off"
                  />
                </FormLayout>
                <Button submit variant="primary">Save</Button>
              </BlockStack>
            </Form>
          </Card>
        </Layout.Section>

        <Layout.Section>
          <Card>
            <Form method="post">
              <BlockStack gap="300">
                <Text as="h3" variant="headingSm">Manual sync</Text>
                <Text as="p" tone="subdued">Push all unsynced orders to the sheet now.</Text>
                <input type="hidden" name="intent" value="sync" />
                <Button submit>Sync now</Button>
              </BlockStack>
            </Form>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
