/**
 * MSG91 - Popular SMS provider in India.
 * Docs: https://docs.msg91.com/p/tf9GTextN/e/RYKbe6vuRzHX
 */
export async function sendViaMsg91(args: { phone: string; code: string }) {
  const authKey = process.env.MSG91_AUTH_KEY;
  const templateId = process.env.MSG91_TEMPLATE_ID;
  if (!authKey || !templateId) throw new Error("MSG91_AUTH_KEY / MSG91_TEMPLATE_ID not set");

  const url = "https://control.msg91.com/api/v5/otp";
  const params = new URLSearchParams({
    template_id: templateId,
    mobile: args.phone.replace(/^\+/, ""),
    otp: args.code,
    authkey: authKey,
  });

  const resp = await fetch(`${url}?${params.toString()}`, { method: "POST" });
  if (!resp.ok) {
    throw new Error(`MSG91 send failed: ${resp.status} ${await resp.text()}`);
  }
}
