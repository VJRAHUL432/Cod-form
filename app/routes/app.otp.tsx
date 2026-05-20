import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Form, useActionData, useLoaderData } from "@remix-run/react";
import { Page, Card, Layout, BlockStack, Select, Checkbox, Button, Banner, Text, FormLayout } from "@shopify/polaris";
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
  await prisma.shopSettings.update({
    where: { shop: session.shop },
    data: {
      otpRequired: fd.get("otpRequired") === "on",
      otpProvider: String(fd.get("otpProvider") || "twilio"),
    },
  });
  return json({ ok: true });
};

export default function OtpSettings() {
  const { settings } = useLoaderData<typeof loader>();
  const a = useActionData<typeof action>();
  const [otpRequired, setOtpRequired] = useState(settings.otpRequired);

  return (
    <Page title="OTP verification" backAction={{ url: "/app" }}>
      <Layout>
        <Layout.Section>
          {a?.ok && <Banner tone="success">Saved.</Banner>}
          <Card>
            <Form method="post">
              <BlockStack gap="400">
                <FormLayout>
                  <Checkbox
                    label="Require phone OTP before placing order"
                    name="otpRequired"
                    checked={otpRequired}
                    onChange={setOtpRequired}
                  />
                  <input type="hidden" name="otpRequired" value={otpRequired ? "on" : ""} />
                  <Select
                    label="OTP provider"
                    name="otpProvider"
                    options={[
                      { label: "Twilio (SMS)", value: "twilio" },
                      { label: "MSG91 (SMS, India)", value: "msg91" },
                      { label: "WhatsApp Cloud API", value: "whatsapp" },
                    ]}
                    value={settings.otpProvider}
                  />
                </FormLayout>
                <Button submit variant="primary">Save</Button>
              </BlockStack>
            </Form>
            <BlockStack gap="200" inlineAlign="start">
              <Text as="p" tone="subdued">
                Provider credentials are read from server-side environment variables.
                See README and .env.example.
              </Text>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
