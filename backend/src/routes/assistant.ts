import { Router } from "express";
import { z } from "zod";
import { HttpError } from "../lib/errors";
import { validate } from "../middleware/validate";
import { askShashi, assistantConfigured } from "../services/assistantService";

export const assistantRouter = Router();

const chatBody = z.strictObject({
  messages: z
    .array(z.strictObject({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(1000) }))
    .min(1)
    .max(20)
    .refine((m) => m[0].role === "user" && m[m.length - 1].role === "user", "Start and end with the person's message"),
  lang: z.enum(["en", "hi", "pa", "bho", "mwr", "bgc"]),
  page: z.string().max(80).default("/"),
});

// Public, so farmers on the home page can ask too. A small per-address limit keeps the bill safe.
const hits = new Map<string, number[]>();
function allow(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 15) return false;
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return true;
}

assistantRouter.get("/assistant/status", (_req, res) => {
  res.json({ online: assistantConfigured() });
});

assistantRouter.post("/assistant/chat", validate({ body: chatBody }), async (req, res) => {
  // No key: the app answers from its own offline guide.
  if (!assistantConfigured()) {
    res.status(503).json({ error: "Ramu is offline", offline: true });
    return;
  }
  if (!allow(req.ip ?? "?")) throw new HttpError(429, "Too many questions, please wait a minute");
  const { messages, lang, page } = req.body as z.infer<typeof chatBody>;
  try {
    const reply = await askShashi(messages, lang, page);
    if (!reply.text) {
      res.status(503).json({ error: "No answer", offline: true });
      return;
    }
    res.json(reply);
  } catch (err) {
    console.error("[assistant]", err instanceof Error ? err.message : err);
    res.status(503).json({ error: "Ramu could not reach the AI service", offline: true });
  }
});
