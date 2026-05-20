import type { LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Page, Card, Layout, IndexTable, Badge, EmptyState, Text, useBreakpoints } from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const orders = await prisma.orderRecord.findMany({
    where: { shop: session.shop },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return { orders };
};

export default function Orders() {
  const { orders } = useLoaderData<typeof loader>();
  const condensed = useBreakpoints().smDown;

  const rows = orders.map((o, i) => (
    <IndexTable.Row id={o.id} key={o.id} position={i}>
      <IndexTable.Cell>{o.shopifyOrderName || "—"}</IndexTable.Cell>
      <IndexTable.Cell>{o.customerName}</IndexTable.Cell>
      <IndexTable.Cell>{o.phone}</IndexTable.Cell>
      <IndexTable.Cell>{(o.totalCents / 100).toFixed(2)} {o.currency}</IndexTable.Cell>
      <IndexTable.Cell><Badge>{o.status}</Badge></IndexTable.Cell>
      <IndexTable.Cell>{new Date(o.createdAt).toLocaleString()}</IndexTable.Cell>
    </IndexTable.Row>
  ));

  return (
    <Page title="COD orders" backAction={{ url: "/app" }}>
      <Layout>
        <Layout.Section>
          <Card padding="0">
            {orders.length === 0 ? (
              <EmptyState heading="No COD orders yet" image="">
                <Text as="p">Orders placed via the COD form will appear here.</Text>
              </EmptyState>
            ) : (
              <IndexTable
                condensed={condensed}
                resourceName={{ singular: "order", plural: "orders" }}
                itemCount={orders.length}
                selectable={false}
                headings={[
                  { title: "Order" },
                  { title: "Customer" },
                  { title: "Phone" },
                  { title: "Total" },
                  { title: "Status" },
                  { title: "When" },
                ]}
              >
                {rows}
              </IndexTable>
            )}
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
