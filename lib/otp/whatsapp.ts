/**
 * WhatsApp Cloud API - Send a verification template message.
 * Docs: https://developers.facebook.com/docs/whatsapp/cloud-api
 *
 * The template (`WHATSAPP_TEMPLATE_NAME`, default "cod_otp") must be
 * pre-approved in your WABA and accept one body parameter (the code).
 */
export async function sendViaWhatsapp(args: { phone: string; code: string }) {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const template = process.env.WHATSAPP_TEMPLATE_NAME || "cod_otp";
  if (!phoneNumberId || !accessToken) throw new Error("WHATSAPP_* env vars not set");

  const resp = await fetch(
    `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: args.phone.replace(/^\+/, ""),
        type: "template",
        template: {
          name: template,
          language: { code: "en" },
          components: [
            { type: "body", parameters: [{ type: "text", text: args.code }] },
          ],
        },
      }),
    },
  );
  if (!resp.ok) {
    throw new Error(`WhatsApp send failed: ${resp.status} ${await resp.text()}`);
  }
}
