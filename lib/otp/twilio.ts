/**
 * Twilio Programmable Messaging - REST call (no SDK to keep deps lean).
 * Docs: https://www.twilio.com/docs/sms/api/message-resource
 */
export async function sendViaTwilio(args: { phone: string; code: string }) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;
  if (!sid || !token || !from) throw new Error("TWILIO_* env vars not set");

  const body = new URLSearchParams({
    To: args.phone,
    From: from,
    Body: `Your verification code is ${args.code}. It expires in 5 minutes.`,
  });

  const resp = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    },
  );
  if (!resp.ok) {
    throw new Error(`Twilio send failed: ${resp.status} ${await resp.text()}`);
  }
}
