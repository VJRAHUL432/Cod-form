/**
 * Create a COD order via Shopify Admin GraphQL using draftOrderCreate +
 * draftOrderComplete. This bypasses Shopify Checkout (the whole point
 * of a COD form app).
 *
 * `admin` is the GraphQL client returned by `authenticate.public.appProxy`.
 */

export type CodLineItem = {
  variantId: string; // gid://shopify/ProductVariant/...
  quantity: number;
};

export type CodOrderInput = {
  items: CodLineItem[];
  customer: { name: string; phone: string; email?: string };
  shipping: {
    address1: string;
    address2?: string;
    city: string;
    province?: string;
    country: string;
    zip?: string;
  };
  notes?: string;
  tag?: string;
  financialStatus?: string; // "pending" | "paid"
  codFee?: { cents: number; label: string };
};

export type CodOrderResult = {
  orderId: string;
  orderName: string;
  totalCents: number;
  currency: string;
};

const DRAFT_ORDER_CREATE = `#graphql
  mutation draftOrderCreate($input: DraftOrderInput!) {
    draftOrderCreate(input: $input) {
      draftOrder { id name totalPriceSet { shopMoney { amount currencyCode } } }
      userErrors { field message }
    }
  }
`;

const DRAFT_ORDER_COMPLETE = `#graphql
  mutation draftOrderComplete($id: ID!, $paymentPending: Boolean) {
    draftOrderComplete(id: $id, paymentPending: $paymentPending) {
      draftOrder {
        id
        order {
          id
          name
          totalPriceSet { shopMoney { amount currencyCode } }
        }
      }
      userErrors { field message }
    }
  }
`;

// `admin` from Shopify Remix has `.graphql(query, { variables })`
type AdminGraphqlClient = {
  graphql: (q: string, opts?: { variables?: Record<string, unknown> }) => Promise<Response>;
};

export async function createCodOrder(
  admin: AdminGraphqlClient,
  input: CodOrderInput,
): Promise<CodOrderResult> {
  const splitName = input.customer.name.trim().split(/\s+/);
  const firstName = splitName[0] || input.customer.name;
  const lastName = splitName.slice(1).join(" ") || undefined;

  const lineItems = input.items.map((it) => ({
    variantId: it.variantId,
    quantity: Math.max(1, Math.floor(it.quantity)),
  }));

  if (input.codFee && input.codFee.cents > 0) {
    lineItems.push({
      // custom line item via title/originalUnitPrice
      // @ts-expect-error - custom field accepted by DraftOrderInput
      title: input.codFee.label,
      // @ts-expect-error
      originalUnitPrice: (input.codFee.cents / 100).toFixed(2),
      quantity: 1,
    });
  }

  const draftInput: Record<string, unknown> = {
    lineItems,
    note: input.notes ?? null,
    tags: input.tag ? [input.tag] : ["COD"],
    shippingAddress: {
      address1: input.shipping.address1,
      address2: input.shipping.address2 ?? null,
      city: input.shipping.city,
      province: input.shipping.province ?? null,
      country: input.shipping.country,
      zip: input.shipping.zip ?? null,
      firstName,
      lastName,
      phone: input.customer.phone,
    },
    billingAddress: {
      address1: input.shipping.address1,
      city: input.shipping.city,
      country: input.shipping.country,
      firstName,
      lastName,
      phone: input.customer.phone,
    },
    email: input.customer.email ?? undefined,
    phone: input.customer.phone,
  };

  // Step 1 - create draft
  const createResp = await admin.graphql(DRAFT_ORDER_CREATE, {
    variables: { input: draftInput },
  });
  const createJson: any = await createResp.json();
  const createErrs = createJson?.data?.draftOrderCreate?.userErrors ?? [];
  if (createErrs.length) {
    throw new Error(`draftOrderCreate: ${JSON.stringify(createErrs)}`);
  }
  const draftId: string = createJson.data.draftOrderCreate.draftOrder.id;

  // Step 2 - complete draft (paymentPending=true => order created with
  // financial_status = "pending", which is the COD default)
  const paymentPending = (input.financialStatus ?? "pending") !== "paid";
  const completeResp = await admin.graphql(DRAFT_ORDER_COMPLETE, {
    variables: { id: draftId, paymentPending },
  });
  const completeJson: any = await completeResp.json();
  const completeErrs = completeJson?.data?.draftOrderComplete?.userErrors ?? [];
  if (completeErrs.length) {
    throw new Error(`draftOrderComplete: ${JSON.stringify(completeErrs)}`);
  }

  const order = completeJson.data.draftOrderComplete.draftOrder.order;
  const total = order.totalPriceSet.shopMoney;
  return {
    orderId: order.id,
    orderName: order.name,
    totalCents: Math.round(parseFloat(total.amount) * 100),
    currency: total.currencyCode,
  };
}
