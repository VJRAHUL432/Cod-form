import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useFetcher, useLoaderData } from "@remix-run/react";
import {
  Page,
  Card,
  Layout,
  BlockStack,
  TextField,
  Select,
  Button,
  Banner,
  Text,
  Checkbox,
  InlineStack,
} from "@shopify/polaris";
import { useState } from "react";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

type Field = { key: string; label: string; type: "text" | "tel" | "email" | "textarea"; required: boolean };
type FormConfigJson = {
  layout: "popup" | "embed";
  buttonText: string;
  headline: string;
  submitText: string;
  primaryColor: string;
  fields: Field[];
};

const DEFAULT: FormConfigJson = {
  layout: "popup",
  buttonText: "Buy now (Cash on Delivery)",
  headline: "Complete your order",
  submitText: "Place order",
  primaryColor: "#111827",
  fields: [
    { key: "name", label: "Full name", type: "text", required: true },
    { key: "phone", label: "Phone", type: "tel", required: true },
    { key: "email", label: "Email", type: "email", required: false },
    { key: "address1", label: "Address", type: "text", required: true },
    { key: "city", label: "City", type: "text", required: true },
    { key: "country", label: "Country", type: "text", required: true },
    { key: "notes", label: "Notes", type: "textarea", required: false },
  ],
};

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const row = await prisma.formConfig.upsert({
    where: { shop: session.shop },
    update: {},
    create: { shop: session.shop, config: JSON.stringify(DEFAULT) },
  });
  let parsed: FormConfigJson;
  try {
    parsed = { ...DEFAULT, ...JSON.parse(row.config) };
  } catch {
    parsed = DEFAULT;
  }
  return { config: parsed };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const body = await request.json();
  await prisma.formConfig.upsert({
    where: { shop: session.shop },
    update: { config: JSON.stringify(body) },
    create: { shop: session.shop, config: JSON.stringify(body) },
  });
  return json({ ok: true });
};

export default function FormDesigner() {
  const { config } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<{ ok: boolean }>();
  const [c, setC] = useState<FormConfigJson>(config);

  const save = () =>
    fetcher.submit(JSON.stringify(c), {
      method: "post",
      encType: "application/json",
    });

  const updateField = (i: number, patch: Partial<Field>) =>
    setC({ ...c, fields: c.fields.map((f, idx) => (idx === i ? { ...f, ...patch } : f)) });

  const addField = () =>
    setC({
      ...c,
      fields: [...c.fields, { key: `custom_${c.fields.length}`, label: "New field", type: "text", required: false }],
    });

  const removeField = (i: number) =>
    setC({ ...c, fields: c.fields.filter((_, idx) => idx !== i) });

  return (
    <Page
      title="Form designer"
      backAction={{ url: "/app" }}
      primaryAction={{ content: "Save", onAction: save, loading: fetcher.state !== "idle" }}
    >
      <Layout>
        <Layout.Section>
          {fetcher.data?.ok && <Banner tone="success">Saved.</Banner>}

          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">Layout & copy</Text>
              <Select
                label="Layout"
                options={[
                  { label: "Popup", value: "popup" },
                  { label: "Embed (replaces add-to-cart)", value: "embed" },
                ]}
                value={c.layout}
                onChange={(v) => setC({ ...c, layout: v as FormConfigJson["layout"] })}
              />
              <TextField label="Button text" value={c.buttonText} onChange={(v) => setC({ ...c, buttonText: v })} autoComplete="off" />
              <TextField label="Form headline" value={c.headline} onChange={(v) => setC({ ...c, headline: v })} autoComplete="off" />
              <TextField label="Submit text" value={c.submitText} onChange={(v) => setC({ ...c, submitText: v })} autoComplete="off" />
              <TextField label="Primary color" value={c.primaryColor} onChange={(v) => setC({ ...c, primaryColor: v })} autoComplete="off" />
            </BlockStack>
          </Card>
        </Layout.Section>

        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <InlineStack align="space-between">
                <Text as="h2" variant="headingMd">Fields</Text>
                <Button onClick={addField}>Add field</Button>
              </InlineStack>
              {c.fields.map((f, i) => (
                <Card key={i}>
                  <BlockStack gap="200">
                    <InlineStack gap="200">
                      <TextField label="Key" value={f.key} onChange={(v) => updateField(i, { key: v })} autoComplete="off" />
                      <TextField label="Label" value={f.label} onChange={(v) => updateField(i, { label: v })} autoComplete="off" />
                      <Select
                        label="Type"
                        options={["text", "tel", "email", "textarea"].map((t) => ({ label: t, value: t }))}
                        value={f.type}
                        onChange={(v) => updateField(i, { type: v as Field["type"] })}
                      />
                    </InlineStack>
                    <InlineStack gap="200" align="space-between">
                      <Checkbox label="Required" checked={f.required} onChange={(v) => updateField(i, { required: v })} />
                      <Button tone="critical" onClick={() => removeField(i)}>Remove</Button>
                    </InlineStack>
                  </BlockStack>
                </Card>
              ))}
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
