// Owner: Gautham. Small tools.
import { ToolType } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { id, idParams, photo } from "../lib/schemas";
import { requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { storePhoto } from "../services/photoService";
import {
  checkout, createTool, giveBack, listOverdue, listTools, putBackInStore, remindOverdue,
} from "../services/tool.service";

export const toolsRouter = Router();

const condition = z.string().trim().min(1).max(255);

toolsRouter.get("/tools", requireStaff, async (_req, res) => {
  res.json(await listTools());
});

const toolBody = z.object({ code: z.string().trim().min(1).max(50), type: z.enum(ToolType) });
toolsRouter.post("/tools", requireStaff, validate({ body: toolBody }), async (req, res) => {
  res.status(201).json(await createTool(req.body));
});

toolsRouter.get("/tools/overdue", requireStaff, async (_req, res) => {
  res.json(await listOverdue());
});

const remindBody = z.object({ rentalIds: z.array(id).min(1).max(500) });
toolsRouter.post("/tools/overdue/remind", requireStaff, validate({ body: remindBody }), async (req, res) => {
  res.json(await remindOverdue(req.body.rentalIds));
});

const rentalBody = z.object({
  toolId: id,
  farmerId: id,
  days: z.number().int().positive().max(365),
  outCondition: condition,
  outPhoto: photo,
});
toolsRouter.post("/tools/rentals", requireStaff, validate({ body: rentalBody }), async (req, res) => {
  const outPhoto = await storePhoto(req.body.outPhoto);
  res.status(201).json(await checkout({ ...req.body, outPhoto }));
});

const returnBody = z.object({
  inCondition: condition,
  inPhoto: photo.optional(),
  damage: z.number().int().min(0).max(1_000_000).default(0),
});
toolsRouter.post("/tools/rentals/:id/return", requireStaff, validate({ params: idParams, body: returnBody }), async (req, res) => {
  const inPhoto = req.body.inPhoto && (await storePhoto(req.body.inPhoto));
  res.json(await giveBack(req.params.id as string, { ...req.body, inPhoto }));
});

const statusBody = z.object({ status: z.literal("IN_STORE") });
toolsRouter.patch("/tools/:id", requireStaff, validate({ params: idParams, body: statusBody }), async (req, res) => {
  res.json(await putBackInStore(req.params.id as string));
});
