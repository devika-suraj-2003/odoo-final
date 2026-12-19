// Owner: Gautham. Small tools.
// TODO Gautham: GET /tools/overdue, POST /tools/overdue/remind, PATCH /tools/:id, see API.md.
import { ToolStatus, ToolType } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { id, idParams, photo } from "../lib/schemas";
import { requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { storePhoto } from "../services/photoService";
import { toolService } from "../services/tool.service";

export const toolsRouter = Router();

const condition = z.string().trim().min(1).max(255);

const toolsQuery = z.object({ status: z.enum(ToolStatus).optional() });
toolsRouter.get("/tools", requireStaff, validate({ query: toolsQuery }), async (req, res) => {
  res.json(await toolService.list((req.query as z.infer<typeof toolsQuery>).status));
});

const toolBody = z.object({ code: z.string().trim().min(1).max(50), type: z.enum(ToolType) });
toolsRouter.post("/tools", requireStaff, validate({ body: toolBody }), async (req, res) => {
  res.status(201).json(await toolService.create(req.body));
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
  res.status(201).json(await toolService.checkout({ ...req.body, outPhoto }));
});

const returnBody = z.object({
  inCondition: condition,
  inPhoto: photo.optional(),
  damage: z.number().int().min(0).optional(),
});
toolsRouter.post("/tools/rentals/:id/return", requireStaff, validate({ params: idParams, body: returnBody }), async (req, res) => {
  const inPhoto = req.body.inPhoto && (await storePhoto(req.body.inPhoto));
  res.json(await toolService.checkin(req.params.id as string, { ...req.body, inPhoto }));
});
