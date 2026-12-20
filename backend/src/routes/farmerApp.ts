// The farmer's own app. Staff tokens do not work here, and farmer tokens do not work anywhere else.
import { MachineType } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { isAadhaar } from "../lib/aadhaar";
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

// A small square photo made in the browser. Kept in the database, so it needs no file storage.
const avatar = z
  .string()
  .max(400_000, "The photo is too big")
  .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/, "Must be a jpg, png or webp photo");
const profileBody = z
  .object({
    name: name.optional(),
    photo: avatar.nullable().optional(),
    address: z.string().trim().max(300).nullable().optional(),
    aadhaar: z
      .string()
      .trim()
      .refine(isAadhaar, "Not a valid Aadhaar number: check the 12 digits")
      .nullable()
      .optional(),
  })
  .strict();
farmerAppRouter.patch("/farmer/profile", requireFarmer, validate({ body: profileBody }), async (req, res) => {
  res.json(await farmerApp.updateProfile(req.farmer!.farmerId, req.body));
});

const fieldBody = z
  .object({
    name: z.string().trim().min(1).max(40),
    value: z.number().positive().max(2000),
    unit: z.enum(["ACRE", "BIGHA"]),
    crop: z.enum(["SOYBEAN", "WHEAT", "OTHER"]),
    cropName: z.string().trim().min(2).max(40).nullish(),
    villageId: id.optional(),
    /** A village that is not in the list yet: it is added next to the farmer's own village. */
    newVillage: z.string().trim().min(2).max(40).optional(),
  })
  .strict()
  .refine((b) => b.crop !== "OTHER" || b.cropName, { path: ["cropName"], message: "Write the crop name" });
farmerAppRouter.post("/farmer/fields", requireFarmer, validate({ body: fieldBody }), async (req, res) => {
  res.status(201).json(await farmerApp.addField(req.farmer!.farmerId, req.body));
});
farmerAppRouter.patch("/farmer/fields/:id", requireFarmer, validate({ params: idParams, body: fieldBody }), async (req, res) => {
  res.json(await farmerApp.updateField(req.farmer!.farmerId, req.params.id as string, req.body));
});
farmerAppRouter.delete("/farmer/fields/:id", requireFarmer, validate({ params: idParams }), async (req, res) => {
  res.json(await farmerApp.deleteField(req.farmer!.farmerId, req.params.id as string));
});

farmerAppRouter.get("/farmer/usage", requireFarmer, async (req, res) => {
  res.json(await farmerApp.usage(req.farmer!.farmerId));
});

const quoteQuery = z.object({
  machineType: z.enum(MachineType),
  fieldId: id,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  hours: z.coerce.number().int().min(1).max(12).optional(),
});
farmerAppRouter.get("/farmer/quote", requireFarmer, validate({ query: quoteQuery }), async (req, res) => {
  const { machineType, fieldId, date, time, hours } = req.query as unknown as z.infer<typeof quoteQuery>;
  res.json(await farmerApp.quote(req.farmer!.farmerId, machineType, fieldId, date, time, hours));
});

const slotsQuery = z.object({
  machineType: z.enum(MachineType),
  fieldId: id,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  hours: z.coerce.number().int().min(1).max(12).optional(),
});
/** The free start times on one day for this field and machine. */
farmerAppRouter.get("/farmer/slots", requireFarmer, validate({ query: slotsQuery }), async (req, res) => {
  const { machineType, fieldId, date, hours } = req.query as unknown as z.infer<typeof slotsQuery>;
  res.json(await farmerApp.slots(req.farmer!.farmerId, machineType, fieldId, date, hours));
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

const bookBody = z.object({ machineType: z.enum(MachineType), fieldId: id, start: time.nullish(), hours: z.number().int().min(1).max(12).optional(), lang: z.string().max(5).optional() });
farmerAppRouter.post("/farmer/bookings", requireFarmer, validate({ body: bookBody }), async (req, res) => {
  res.status(201).json(await farmerApp.book(req.farmer!.farmerId, req.body));
});

farmerAppRouter.post("/farmer/bookings/:id/cancel", requireFarmer, validate({ params: idParams }), async (req, res) => {
  res.json(await farmerApp.cancel(req.farmer!.farmerId, req.params.id as string));
});
