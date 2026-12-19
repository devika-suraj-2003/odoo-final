// The farmer's own app. Staff tokens do not work here, and farmer tokens do not work anywhere else.
import { MachineType } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { id, idParams, name, phone, time } from "../lib/schemas";
import { requireFarmer } from "../middleware/farmerAuth";
import { validate } from "../middleware/validate";
import * as farmerApp from "../services/farmerAppService";

export const farmerAppRouter = Router();

const password = z.string().min(6, "At least 6 characters").max(72);
const code = z.string().regex(/^\d{4}$/, "4 digits");

farmerAppRouter.post("/farmer/otp", validate({ body: z.object({ phone }) }), async (req, res) => {
  res.json(await farmerApp.requestOtp(req.body.phone));
});

farmerAppRouter.post("/farmer/login/otp", validate({ body: z.object({ phone, code }) }), async (req, res) => {
  res.json(await farmerApp.loginWithOtp(req.body.phone, req.body.code));
});

farmerAppRouter.post("/farmer/login", validate({ body: z.object({ phone, password: z.string().min(1) }) }), async (req, res) => {
  res.json(await farmerApp.loginWithPassword(req.body.phone, req.body.password));
});

// Public sign-up creates a farmer and nothing else: there is no role field to choose
farmerAppRouter.get("/farmer/villages", async (_req, res) => {
  res.json(await farmerApp.villages());
});

const signUp = z
  .object({
    name,
    phone,
    code,
    villageId: id,
    password,
    acres: z.number().positive().max(500),
    crop: z.enum(["SOYBEAN", "WHEAT", "OTHER"]),
    cropName: z.string().trim().min(2).max(40).optional(),
  })
  .strict()
  .refine((b) => b.crop !== "OTHER" || b.cropName, { path: ["cropName"], message: "Write the crop name" });
farmerAppRouter.post("/farmer/register", validate({ body: signUp }), async (req, res) => {
  res.status(201).json(await farmerApp.register(req.body));
});

farmerAppRouter.post("/farmer/password", requireFarmer, validate({ body: z.object({ password }) }), async (req, res) => {
  res.json(await farmerApp.setPassword(req.farmer!.farmerId, req.body.password));
});

farmerAppRouter.get("/farmer/me", requireFarmer, async (req, res) => {
  res.json(await farmerApp.me(req.farmer!.farmerId));
});

const quoteQuery = z.object({
  machineType: z.enum(MachineType),
  fieldId: id,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
farmerAppRouter.get("/farmer/quote", requireFarmer, validate({ query: quoteQuery }), async (req, res) => {
  const { machineType, fieldId, date } = req.query as unknown as z.infer<typeof quoteQuery>;
  res.json(await farmerApp.quote(req.farmer!.farmerId, machineType, fieldId, date));
});

farmerAppRouter.get("/farmer/bookings", requireFarmer, async (req, res) => {
  res.json(await farmerApp.myBookings(req.farmer!.farmerId));
});

farmerAppRouter.get("/farmer/khata", requireFarmer, async (req, res) => {
  res.json(await farmerApp.myKhata(req.farmer!.farmerId));
});

farmerAppRouter.get("/farmer/bill", requireFarmer, async (req, res) => {
  res.json(await farmerApp.myBill(req.farmer!.farmerId));
});

const bookBody = z.object({ machineType: z.enum(MachineType), fieldId: id, start: time.nullish() });
farmerAppRouter.post("/farmer/bookings", requireFarmer, validate({ body: bookBody }), async (req, res) => {
  res.status(201).json(await farmerApp.book(req.farmer!.farmerId, req.body));
});

farmerAppRouter.post("/farmer/bookings/:id/cancel", requireFarmer, validate({ params: idParams }), async (req, res) => {
  res.json(await farmerApp.cancel(req.farmer!.farmerId, req.params.id as string));
});
