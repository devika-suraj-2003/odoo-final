// Sends a login OTP by SMS through Fast2SMS (OTP route, no DLT needed).
// Without FAST2SMS_API_KEY in .env nothing is sent and the caller shows the code on screen (demo mode).

export interface SmsResult {
  sent: boolean;
  /** Why it was not sent, for the log. */
  reason?: string;
}

export const smsConfigured = () => Boolean(process.env.FAST2SMS_API_KEY);

export async function sendOtpSms(phone: string, code: string): Promise<SmsResult> {
  const key = process.env.FAST2SMS_API_KEY;
  if (!key) return { sent: false, reason: "FAST2SMS_API_KEY is not set" };
  try {
    const res = await fetch("https://www.fast2sms.com/dev/bulkV2", {
      method: "POST",
      headers: { authorization: key, "content-type": "application/json" },
      body: JSON.stringify({ route: "otp", variables_values: code, numbers: phone }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { return?: boolean; message?: string | string[] };
    if (res.ok && body.return) return { sent: true };
    return { sent: false, reason: [body.message].flat().join(" ") || `HTTP ${res.status}` };
  } catch (err) {
    return { sent: false, reason: err instanceof Error ? err.message : String(err) };
  }
}
