import { sendViaTwilio } from "./twilio";
import { sendViaMsg91 } from "./msg91";
import { sendViaWhatsapp } from "./whatsapp";

export type OtpProvider = "twilio" | "msg91" | "whatsapp";

export async function sendOtp(args: {
  provider: OtpProvider;
  phone: string;
  code: string;
  shop: string;
}) {
  switch (args.provider) {
    case "twilio":
      return sendViaTwilio(args);
    case "msg91":
      return sendViaMsg91(args);
    case "whatsapp":
      return sendViaWhatsapp(args);
    default:
      throw new Error(`Unknown OTP provider: ${args.provider}`);
  }
}
