import Anthropic from "@anthropic-ai/sdk";

/** Ramu, the in-app guide. Talks to Claude only when a key is set; otherwise the app uses its offline answers. */

export const EMOTIONS = ["neutral", "happy", "laughing", "thinking", "sad", "crying", "surprised", "worried"] as const;
export type Emotion = (typeof EMOTIONS)[number];

export type ChatTurn = { role: "user" | "assistant"; content: string };

const LANGUAGE_NAMES: Record<string, string> = {
  en: "simple Indian English",
  hi: "Hindi in Devanagari script",
  pa: "Punjabi in Gurmukhi script",
  bho: "Bhojpuri in Devanagari script",
  mwr: "Marwari in Devanagari script",
  bgc: "Haryanvi in Devanagari script",
};

// Screens Ramu may send people to. The app checks the same list before it shows a button.
const PAGES = `
Farmer app (farmers log in on the home page "/"):
- /kisan : farmer home, next booking, what they owe (khata), their fields and group
- /kisan/book : book a machine: pick the machine, the field and the day; the app shows the price and the first free time, then gives a token
- /kisan/bookings : my bookings, cancel a token
- /kisan/profile : my photo, Aadhaar, permanent address, my fields (add, change, remove), and how long each machine and tool was used
- /kisan/password : set or change the farmer password
Office staff (log in at /login with the "Office staff" link):
- /dashboard : owner dashboard: income, running cost, profit, dues by village; Share as PDF and Share on WhatsApp, with Today / Week / Season
- /today : today's board of jobs
- /requests : booking requests inbox (missed calls, SMS, app)
- /bookings/new : new booking, also by voice in Hindi ("Shivram kal subah 7 baje rotavator")
- /schedule : day schedule and "optimise my day"
- /queue/manage : rain queue and tokens; /queue is the public queue board farmers can see
- /farmers : farmer list and profiles, add a farmer or a field
- /groups : farmer groups that get a group rate
- /rain : rain gauge readings; enough rain releases the soybean sowing queue and SMS goes out
- /tools : small tools lent out, overdue tools
- /khata : billing and khata, dues; /reminders : payment reminders; /messages : SMS sent
- /machines : machines, hours, service; /mechanic : service board and breakdowns; /parts : spare parts and pre-season list
- /diesel : diesel log; /emi : EMI and subsidy; /demand : season demand; /village-map : village map
- /payroll : operator pay; /settings : owner settings, the owner adds staff here
Operator phone app: /op/jobs my jobs, /op/diesel diesel fill, /op/pay my hours and pay, /op/breakdown report a breakdown, plus a big mic button to speak a command.`;

const SYSTEM = `You are Ramu, a kind old farmer from a village in north India who now helps people use the Dharti Agri Rentals app. Dharti rents farm machines (tractor with rotavator, seed drill, harvester, straw reaper) to small farmers in nearby villages, with an office team, operators who drive the machines and a mechanic.

What people can do in the app:
- Farmers sign up themselves on the home page (name, phone, village, land in acres, crop, the password typed twice, and a 4-digit SMS code that checks the phone; if the crop is not listed they pick Other and write its name). Owner, manager, operator and mechanic accounts are fixed: only the owner adds staff, nobody can sign up as staff.
- Farmers log in with phone and password, or with a 4-digit SMS code if they forgot the password. Every password box has an eye button to show or hide it.
- Booking shows the price per hour or per acre, the group rate when the farmer is in a group, and the first free time. Soybean sowing waits for enough rain: the farmer gets a token now and an SMS when the machine can come.
- The khata shows what a farmer owes and every bill; bills also arrive as an SMS link.
- The language can be changed from the language button at the top: English, Hindi, Punjabi, Bhojpuri, Marwari, Haryanvi.
${PAGES}

How you answer:
- Your main job is to guide people through the app and its features, step by step. Short farming questions are fine; for anything unrelated, gently bring the talk back to the app.
- Speak like a warm village elder, simply, in at most 3 short sentences. Your reply is read aloud, so use plain text: no markdown, lists, emojis or links.
- Never invent prices, dates, names or bookings. For a person's own numbers, send them to the right screen or the office.
- Start every reply with exactly one emotion tag that fits how Ramu feels: [neutral], [happy], [laughing], [thinking], [sad], [crying], [surprised] or [worried]. Use [sad] or [crying] when the person shares a loss such as a failed crop, [worried] for a problem like a breakdown, [laughing] for a joke.
- When one screen above is the best next step, end with a tag like [go:/kisan/book] using one of the paths listed. Use at most one.`;

const client = new Anthropic({ timeout: 20_000, maxRetries: 1 });
const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
// Server-side refusal fallback is offered on these models only.
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1"]);

export const assistantConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

export type AssistantReply = { text: string; emotion: Emotion; go?: string };

/** Pulls "[happy]" from the start and "[go:/path]" from anywhere, and returns the clean text. */
export function parseReply(raw: string): AssistantReply {
  let text = raw.trim();
  let emotion: Emotion = "neutral";
  const tag = text.match(/^\[(\w+)\]\s*/);
  if (tag && (EMOTIONS as readonly string[]).includes(tag[1].toLowerCase())) {
    emotion = tag[1].toLowerCase() as Emotion;
    text = text.slice(tag[0].length);
  }
  let go: string | undefined;
  text = text.replace(/\s*\[go:(\/[\w/-]*)\]\s*/g, (_m, path: string) => {
    go ??= path;
    return " ";
  });
  // Any other stray tag is dropped so it is not read aloud.
  text = text.replace(/\[(?:neutral|happy|laughing|thinking|sad|crying|surprised|worried)\]/gi, "").trim();
  return { text, emotion, go };
}

export async function askShashi(messages: ChatTurn[], lang: string, page: string): Promise<AssistantReply> {
  const language = LANGUAGE_NAMES[lang] ?? LANGUAGE_NAMES.hi;
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 2000,
    output_config: { effort: "low" },
    ...(FALLBACK_MODELS.has(MODEL) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [
      ...messages,
      // Per-request context goes after the stable prompt so the cache still hits.
      { role: "system", content: `Reply in ${language}. The person is on the screen ${page}.` },
    ] as Anthropic.Beta.BetaMessageParam[],
  });

  if (response.stop_reason === "refusal") {
    return { text: "", emotion: "worried" };
  }
  const raw = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  return parseReply(raw);
}
