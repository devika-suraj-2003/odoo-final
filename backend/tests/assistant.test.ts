import request from "supertest";
import { expect, it } from "vitest";
import { app } from "../src/app";
import { parseReply } from "../src/services/assistantService";

it("reads Ramu's emotion and screen tags out of a reply", () => {
  expect(parseReply("[crying] Bahut dukh hua. Office se baat kijiye. [go:/kisan/bookings]")).toEqual({
    text: "Bahut dukh hua. Office se baat kijiye.",
    emotion: "crying",
    go: "/kisan/bookings",
  });
  expect(parseReply("Namaste!")).toEqual({ text: "Namaste!", emotion: "neutral", go: undefined });
});

it("checks the chat body and says offline when no key is set", async () => {
  const bad = await request(app).post("/api/assistant/chat").send({ messages: [{ role: "assistant", content: "hi" }], lang: "hi" });
  expect(bad.status).toBe(400);

  const key = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_AUTH_TOKEN;
  const res = await request(app).post("/api/assistant/chat").send({ messages: [{ role: "user", content: "booking kaise karu?" }], lang: "hi", page: "/kisan" });
  expect(res.status).toBe(503);
  expect(res.body.offline).toBe(true);
  if (key) process.env.ANTHROPIC_API_KEY = key;
});
