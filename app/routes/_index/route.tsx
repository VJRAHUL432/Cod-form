import { redirect } from "@remix-run/node";
import type { LoaderFunctionArgs } from "@remix-run/node";
import { Form, useLoaderData } from "@remix-run/react";
import { login } from "../../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);
  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }
  return { showForm: Boolean(login) };
};

export default function Landing() {
  const { showForm } = useLoaderData<typeof loader>();
  return (
    <div style={{ fontFamily: "Inter, system-ui, sans-serif", maxWidth: 720, margin: "60px auto", padding: 24 }}>
      <h1>Cod-form</h1>
      <p>Shopify Cash-on-Delivery order form, upsells, OTP, abandoned recovery.</p>
      {showForm && (
        <Form method="post" action="/auth/login" style={{ display: "flex", gap: 8 }}>
          <label>
            Shop domain&nbsp;
            <input type="text" name="shop" placeholder="example.myshopify.com" />
          </label>
          <button type="submit">Install</button>
        </Form>
      )}
    </div>
  );
}
