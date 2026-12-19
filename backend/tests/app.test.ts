import { Prisma } from "@prisma/client";
import express from "express";
import request from "supertest";
import { expect, it } from "vitest";
import { z } from "zod";
import { app } from "../src/app";
import { errorHandler } from "../src/middleware/error";
import { requireAuth, requireRole, signToken } from "../src/middleware/auth";
import { validate } from "../src/middleware/validate";

it("GET /api/health returns ok", async () => {
  const res = await request(app).get("/api/health");
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ ok: true });
});

it("returns { error, details } for malformed JSON and unknown paths", async () => {
  const bad = await request(app).post("/api/health").set("Content-Type", "application/json").send("{bad");
  expect(bad.status).toBe(400);
  expect(bad.body).toEqual({ error: expect.any(String), details: {} });

  const missing = await request(app).get("/api/nope");
  expect(missing.status).toBe(404);
  expect(missing.body).toEqual({ error: "Not found", details: {} });
});

// Same settings as the real app, with routes that only exist for the test.
const probe = express();
probe.set("json replacer", app.get("json replacer"));
probe.use(express.json());
probe.get("/me", requireAuth, (req, res) => void res.json(req.user));
probe.get("/owner", requireAuth, requireRole("OWNER"), (_req, res) => void res.json({}));
probe.post(
  "/v/:id",
  validate({
    params: z.object({ id: z.string().min(3) }),
    query: z.object({ page: z.coerce.number().default(1) }),
    body: z.object({ acres: z.number().positive() }),
  }),
  (req, res) => void res.json({ body: req.body, query: req.query, params: req.params }),
);
probe.get("/decimal", (_req, res) => void res.json({ items: [{ acres: new Prisma.Decimal("2.50") }] }));
probe.use(errorHandler);

const bearer = (role: "OWNER" | "OPERATOR") => `Bearer ${signToken({ id: "u1", role, name: "Test" })}`;

it("requireAuth and requireRole give 401, 403 or pass", async () => {
  expect((await request(probe).get("/me")).status).toBe(401);
  expect((await request(probe).get("/me").set("Authorization", "Bearer junk")).status).toBe(401);
  const me = await request(probe).get("/me").set("Authorization", bearer("OPERATOR"));
  expect(me.body).toEqual({ id: "u1", role: "OPERATOR", name: "Test" });
  expect((await request(probe).get("/owner").set("Authorization", bearer("OPERATOR"))).status).toBe(403);
  expect((await request(probe).get("/owner").set("Authorization", bearer("OWNER"))).status).toBe(200);
});

it("validate parses every part and reports errors by field", async () => {
  const ok = await request(probe).post("/v/abc?page=2").send({ acres: 2.5, extra: 1 });
  expect(ok.body).toEqual({ body: { acres: 2.5 }, query: { page: 2 }, params: { id: "abc" } });

  const bad = await request(probe).post("/v/a").send({ acres: 0 });
  expect(bad.status).toBe(400);
  expect(bad.body).toEqual({
    error: "Validation failed",
    details: { acres: expect.any(String), id: expect.any(String) },
  });
});

it("sends Prisma Decimals as numbers", async () => {
  expect((await request(probe).get("/decimal")).body).toEqual({ items: [{ acres: 2.5 }] });
});
