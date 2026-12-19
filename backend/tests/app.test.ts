import request from "supertest";
import { expect, it } from "vitest";
import { app } from "../src/app";

it("GET /api/health returns ok", async () => {
  const res = await request(app).get("/api/health");
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ ok: true });
});

it("returns { error, details } for malformed JSON", async () => {
  const res = await request(app)
    .post("/api/health")
    .set("Content-Type", "application/json")
    .send("{bad");
  expect(res.status).toBe(400);
  expect(res.body).toEqual({ error: expect.any(String), details: {} });
});
