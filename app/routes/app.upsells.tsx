import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { Form, useLoaderData } from "@remix-run/react";
import {
  Page,
  Card,
  Layout,
  IndexTable,
  Text,
  Button,
  TextField,
  Select,
  BlockStack,
  Modal,
  FormLayout,
  Badge,
  EmptyState,
  useIndexResourceState,
  useBreakpoints,
} from "@shopify/polaris";
import { useState } from "react";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const upsells = await prisma.upsell.findMany({
    where: { shop: session.shop },
    orderBy: [{ priority: "asc" }, { createdAt: "desc" }],
  });
  return { upsells };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const fd = await request.formData();
  const intent = String(fd.get("intent") || "create");

  if (intent === "delete") {
    const id = String(fd.get("id"));
    await prisma.upsell.deleteMany({ where: { id, shop: session.shop } });
    return json({ ok: true });
  }

  const config = {
    triggerProductIds: String(fd.get("triggerProductIds") || "").split(",").map((s) => s.trim()).filter(Boolean),
    offerProductId: String(fd.get("offerProductId") || ""),
    discountType: String(fd.get("discountType") || "percentage"),
    discountValue: Number(fd.get("discountValue") || 0),
    minQty: Number(fd.get("minQty") || 1),
    headline: String(fd.get("headline") || ""),
    description: String(fd.get("description") || ""),
  };

  await prisma.upsell.create({
    data: {
      shop: session.shop,
      kind: String(fd.get("kind") || "pre"),
      enabled: true,
      config: JSON.stringify(config),
      priority: Number(fd.get("priority") || 0),
    },
  });
  return json({ ok: true });
};

export default function Upsells() {
  const { upsells } = useLoaderData<typeof loader>();
  const [open, setOpen] = useState(false);
  const resourceName = { singular: "upsell", plural: "upsells" };
  const { selectedResources, allResourcesSelected, handleSelectionChange } =
    useIndexResourceState(upsells.map((u) => ({ id: u.id })));

  const rows = upsells.map((u, i) => {
    const cfg = (() => { try { return JSON.parse(u.config); } catch { return {}; } })();
    return (
      <IndexTable.Row id={u.id} key={u.id} position={i} selected={selectedResources.includes(u.id)}>
        <IndexTable.Cell><Badge>{u.kind}</Badge></IndexTable.Cell>
        <IndexTable.Cell><Text as="span">{cfg.headline || "(no headline)"}</Text></IndexTable.Cell>
        <IndexTable.Cell>{cfg.discountType} {cfg.discountValue}</IndexTable.Cell>
        <IndexTable.Cell>{u.enabled ? "Enabled" : "Disabled"}</IndexTable.Cell>
        <IndexTable.Cell>
          <Form method="post" style={{ display: "inline" }}>
            <input type="hidden" name="intent" value="delete" />
            <input type="hidden" name="id" value={u.id} />
            <Button submit tone="critical" size="slim">Delete</Button>
          </Form>
        </IndexTable.Cell>
      </IndexTable.Row>
    );
  });

  return (
    <Page
      title="Upsells & offers"
      backAction={{ url: "/app" }}
      primaryAction={{ content: "New upsell", onAction: () => setOpen(true) }}
    >
      <Layout>
        <Layout.Section>
          <Card padding="0">
            {upsells.length === 0 ? (
              <EmptyState
                heading="No upsells yet"
                action={{ content: "Create upsell", onAction: () => setOpen(true) }}
                image=""
              >
                Increase AOV with pre/post-purchase upsells, downsells and quantity offers.
              </EmptyState>
            ) : (
              <IndexTable
                condensed={useBreakpoints().smDown}
                resourceName={resourceName}
                itemCount={upsells.length}
                selectedItemsCount={allResourcesSelected ? "All" : selectedResources.length}
                onSelectionChange={handleSelectionChange}
                headings={[
                  { title: "Kind" },
                  { title: "Headline" },
                  { title: "Discount" },
                  { title: "Status" },
                  { title: "Actions" },
                ]}
              >
                {rows}
              </IndexTable>
            )}
          </Card>
        </Layout.Section>
      </Layout>

      <Modal open={open} onClose={() => setOpen(false)} title="New upsell" primaryAction={{ content: "Save", submit: true }}>
        <Modal.Section>
          <Form method="post" id="upsell-create-form">
            <BlockStack gap="300">
              <FormLayout>
                <Select
                  label="Kind"
                  name="kind"
                  options={[
                    { label: "Pre-purchase (in form)", value: "pre" },
                    { label: "Post-purchase", value: "post" },
                    { label: "Quantity offer (Buy X get Y)", value: "quantity" },
                    { label: "Downsell", value: "downsell" },
                  ]}
                />
                <TextField label="Headline" name="headline" autoComplete="off" />
                <TextField label="Description" name="description" multiline={2} autoComplete="off" />
                <TextField label="Trigger product IDs (comma-separated, optional)" name="triggerProductIds" autoComplete="off" />
                <TextField label="Offer product ID" name="offerProductId" autoComplete="off" />
                <Select
                  label="Discount type"
                  name="discountType"
                  options={[
                    { label: "Percentage", value: "percentage" },
                    { label: "Fixed amount", value: "fixed" },
                  ]}
                />
                <TextField label="Discount value" name="discountValue" type="number" autoComplete="off" />
                <TextField label="Minimum quantity" name="minQty" type="number" autoComplete="off" />
                <TextField label="Priority (lower = higher)" name="priority" type="number" autoComplete="off" />
              </FormLayout>
            </BlockStack>
          </Form>
        </Modal.Section>
      </Modal>
    </Page>
  );
}
