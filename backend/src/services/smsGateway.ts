// Real SMS for login codes. Pick a provider in backend/.env:
//   SMS_PROVIDER=smsgate    SMSGATE_USERNAME=... SMSGATE_PASSWORD=...              (free: your own Android phone and SIM send it)
//   SMS_PROVIDER=fast2sms   FAST2SMS_API_KEY=...                                   (India, no DLT needed on the Quick SMS route)
//   SMS_PROVIDER=twilio     TWILIO_ACCOUNT_SID=... TWILIO_AUTH_TOKEN=... TWILIO_FROM=+1...
// With no provider, or while tests run, nothing is sent and the app shows the code on screen (demo mode).

export type SmsProvider = "smsgate" | "fast2sms" | "twilio";

/** The made-up numbers of the demo data (farmers 9700000000-149, staff 9000000001-4, operators 910000000x): never texted, they may belong to real people. */
export const isDemoPhone = (phone: string) => /^(9700000\d{3}|9000000\d{3}|910000000\d)$/.test(phone);

export function smsProvider(): SmsProvider | null {
  if (process.env.VITEST || process.env.NODE_ENV === "test") return null;
  const name = (process.env.SMS_PROVIDER ?? "").trim().toLowerCase();
  if (name === "smsgate" && process.env.SMSGATE_USERNAME && process.env.SMSGATE_PASSWORD) return "smsgate";
  if (name === "fast2sms" && process.env.FAST2SMS_API_KEY) return "fast2sms";
  if (name === "twilio" && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM) return "twilio";
  return null;
}

/** Sends one SMS to a 10-digit Indian mobile number. Throws with the provider's own reason when it fails. */
export async function sendSms(phone: string, text: string): Promise<void> {
  const provider = smsProvider();
  if (!provider) throw new Error("No SMS provider is set up");
  const signal = AbortSignal.timeout(10_000);

  if (provider === "smsgate") {
    // SMSGate (sms-gate.app): a free, open-source Android app. Its cloud server passes the message to the phone,
    // and the phone sends it from its own SIM, so it costs what the SIM plan charges (usually nothing).
    const res = await fetch(`${process.env.SMSGATE_URL || "https://api.sms-gate.app"}/3rdparty/v1/messages`, {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${process.env.SMSGATE_USERNAME}:${process.env.SMSGATE_PASSWORD}`).toString("base64")}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ textMessage: { text }, phoneNumbers: [`+91${phone}`] }),
      signal,
    });
    if (!res.ok) {
      const body = (await res.text().catch(() => "")).slice(0, 200);
      throw new Error(`SMSGate: ${res.status === 401 ? "wrong username or password" : body || res.status}`);
    }
    return;
  }

  if (provider === "fast2sms") {
    // Quick SMS route: works without DLT once the account has a recharge of ₹100 or more
    const res = await fetch("https://www.fast2sms.com/dev/bulkV2", {
      method: "POST",
      headers: { authorization: process.env.FAST2SMS_API_KEY!, "content-type": "application/json" },
      body: JSON.stringify({ route: "q", message: text, language: /[^\x00-\x7F]/.test(text) ? "unicode" : "english", flash: 0, numbers: phone }),
      signal,
    });
    const body = (await res.json().catch(() => ({}))) as { return?: boolean; message?: string | string[] };
    if (!res.ok || body.return !== true) throw new Error(`Fast2SMS: ${[body.message].flat().join(" ") || res.status}`);
    return;
  }

  const sid = process.env.TWILIO_ACCOUNT_SID!;
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ To: `+91${phone}`, From: process.env.TWILIO_FROM!, Body: text }),
    signal,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(`Twilio: ${body.message ?? res.status}`);
  }
}
