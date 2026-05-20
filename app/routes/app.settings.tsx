import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Form, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import {
  Page,
  Card,
  FormLayout,
  TextField,
  Select,
  Checkbox,
  Button,
  Banner,
  BlockStack,
  Layout,
} from "@shopify/polaris";
import { useState } from "react";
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

  await prisma.shopSettings.upsert({
    where: { shop: session.shop },
    update: {
      enabled: fd.get("enabled") === "on",
      financialStatus: String(fd.get("financialStatus") || "pending"),
      orderTag: String(fd.get("orderTag") || "COD"),
      codFeeCents: Number(fd.get("codFeeCents") || 0),
      codFeeLabel: String(fd.get("codFeeLabel") || "Cash on Delivery Fee"),
      otpRequired: fd.get("otpRequired") === "on",
    },
    create: { shop: session.shop },
  });
  return json({ ok: true });
};

export default function Settings() {
  const { settings } = useLoaderData<typeof loader>();
  const action = useActionData<typeof action>();
  const nav = useNavigation();
  const saving = nav.state === "submitting";
  const [enabled, setEnabled] = useState(settings.enabled);
  const [otpRequired, setOtpRequired] = useState(settings.otpRequired);

  return (
    <Page title="General settings" backAction={{ url: "/app" }}>
      <Layout>
        <Layout.Section>
          {action?.ok && <Banner tone="success">Settings saved.</Banner>}
          <Card>
            <Form method="post">
              <BlockStack gap="400">
                <FormLayout>
                  <Checkbox
                    label="Enable COD form on storefront"
                    checked={enabled}
                    onChange={setEnabled}
                    name="enabled"
                  />
                  {/* hidden mirror for forms */}
                  <input type="hidden" name="enabled" value={enabled ? "on" : ""} />
                  <Select
                    label="Order financial status"
                    name="financialStatus"
                    options={[
                      { label: "Pending (recommended for COD)", value: "pending" },
                      { label: "Paid", value: "paid" },
                    ]}
                    helpText="Status applied to created orders."
                    value={undefined}
                  />
                  <TextField
                    label="Order tag"
                    name="orderTag"
                    autoComplete="off"
                  />
                  <TextField
                    label="COD fee (in cents/minor units)"
                    name="codFeeCents"
                    type="number"
                    autoComplete="off"
                    helpText="Added as a custom line item. 0 disables."
                  />
                  <TextField
                    label="COD fee label"
                    name="codFeeLabel"
                    autoComplete="off"
                  />
                  <Checkbox
                    label="Require OTP phone verification before placing order"
                    checked={otpRequired}
                    onChange={setOtpRequired}
                    name="otpRequired"
                  />
                  <input type="hidden" name="otpRequired" value={otpRequired ? "on" : ""} />
                </FormLayout>
                <Button submit variant="primary" loading={saving}>Save</Button>
              </BlockStack>
            </Form>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
