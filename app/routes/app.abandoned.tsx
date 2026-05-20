import type { LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { Page, Card, Layout, IndexTable, Text, Badge, EmptyState, useBreakpoints } from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const items = await prisma.abandonedForm.findMany({
    where: { shop: session.shop },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return { items };
};

export default function Abandoned() {
  const { items } = useLoaderData<typeof loader>();
  const condensed = useBreakpoints().smDown;

  const rows = items.map((it, i) => (
    <IndexTable.Row id={it.id} key={it.id} position={i}>
      <IndexTable.Cell>{it.name || "—"}</IndexTable.Cell>
      <IndexTable.Cell>{it.phone || "—"}</IndexTable.Cell>
      <IndexTable.Cell>{it.email || "—"}</IndexTable.Cell>
      <IndexTable.Cell>{new Date(it.createdAt).toLocaleString()}</IndexTable.Cell>
      <IndexTable.Cell>
        {it.recovered ? <Badge tone="success">Recovered</Badge> : <Badge tone="attention">Open</Badge>}
      </IndexTable.Cell>
    </IndexTable.Row>
  ));

  return (
    <Page title="Abandoned forms" backAction={{ url: "/app" }}>
      <Layout>
        <Layout.Section>
          <Card padding="0">
            {items.length === 0 ? (
              <EmptyState heading="No abandoned forms yet" image="">
                <Text as="p">When customers start filling the COD form but don't submit, they appear here.</Text>
              </EmptyState>
            ) : (
              <IndexTable
                condensed={condensed}
                resourceName={{ singular: "form", plural: "forms" }}
                itemCount={items.length}
                selectable={false}
                headings={[
                  { title: "Name" },
                  { title: "Phone" },
                  { title: "Email" },
                  { title: "When" },
                  { title: "Status" },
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
