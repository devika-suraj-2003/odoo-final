// The operator's phone. :id is the booking id. Who may open a job is checked in services/jobService.ts.
import { StuckPaidBy } from "@prisma/client";
import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { id, idParams, photo, time } from "../lib/schemas";
import { requireAuth, requireRole, requireStaff, type AuthUser } from "../middleware/auth";
import { receivePhotos } from "../middleware/upload";
import { validate } from "../middleware/validate";
import { previewBreakdown, reportBreakdown } from "../services/breakdownService";
import * as jobService from "../services/jobService";
import { storePhoto } from "../services/photoService";

export const jobsRouter = Router();

const withId = validate({ params: idParams });
const onlyOperator = requireRole("OPERATOR");
const operatorOrStaff = requireRole("OPERATOR", "MANAGER", "OWNER");

/** Two decimals, like the database. Numbers arrive as text in a multipart form. */
const amount = z
  .union([z.number(), z.string().regex(/^\d+(\.\d+)?$/).transform(Number)], "Must be a number")
  .transform((value) => Math.round(value * 100) / 100);
const reading = amount.pipe(z.number().min(0).max(99_999_999));
const at = time.optional();

const jobsQuery = z.object({ date: z.iso.date().optional() });
jobsRouter.get("/op/jobs", requireAuth, onlyOperator, validate({ query: jobsQuery }), async (req, res) => {
  res.json(await jobService.listJobs(req.user!.id, (req.query as z.infer<typeof jobsQuery>).date));
});

jobsRouter.get("/op/jobs/:id", requireAuth, operatorOrStaff, withId, async (req, res) => {
  res.json(await jobService.getJob(req.params.id as string, req.user!));
});

/** POST /op/jobs/:id/<step>: the same checks for every step. */
function step<T extends z.ZodType>(
  name: string,
  body: T,
  run: (id: string, input: z.output<T>, user: AuthUser) => Promise<unknown>,
  photoFields: string[] = [],
) {
  jobsRouter.post(
    `/op/jobs/:id/${name}`,
    requireAuth,
    operatorOrStaff,
    receivePhotos(photoFields),
    validate({ params: idParams, body }),
    async (req, res) => {
      res.json(await run(req.params.id as string, req.body, req.user!));
    },
  );
}

step("start", z.object({ startMeter: reading, startMeterPhoto: photo, at }), jobService.startJob, ["startMeterPhoto"]);

step("stuck/start", z.object({ at }).prefault({}), (id, input, user) => jobService.startStuck(id, input.at, user));

step(
  "stuck/stop",
  z.object({ stuckReason: z.string().trim().min(3, "Give a reason").max(300), stuckPaidBy: z.enum(StuckPaidBy).optional(), at }),
  jobService.stopStuck,
);

step(
  "end",
  z.object({
    endMeter: reading,
    acresDone: amount.pipe(z.number().positive().max(10_000)),
    endMeterPhoto: photo.nullish(),
    photoUrl: photo,
    at,
  }),
  jobService.endJob,
  ["endMeterPhoto", "photoUrl"],
);

step(
  "confirm",
  z
    .object({
      confirmMethod: z.enum(["OTP", "ON_SCREEN"]).default("OTP"),
      otp: z.string().regex(/^\d{4}$/, "Must be 4 digits").optional(),
      confirmedByName: z.string().trim().min(2).max(100).optional(),
      at,
    })
    .refine((b) => b.confirmMethod !== "OTP" || b.otp, { path: ["otp"], message: "Required" })
    .refine((b) => b.confirmMethod !== "ON_SCREEN" || b.confirmedByName, { path: ["confirmedByName"], message: "Required" }),
  jobService.confirmJob,
);

const stuckBody = z.object({ stuckPaidBy: z.enum(StuckPaidBy) });
jobsRouter.patch("/bookings/:id/stuck", requireStaff, withId, validate({ body: stuckBody }), async (req, res) => {
  res.json(await jobService.setStuckPaidBy(req.params.id as string, req.body.stuckPaidBy, req.user!));
});

// ---------- Breakdown ----------

const breakdownQuery = z.object({ machineId: id, partId: id.optional() });
jobsRouter.get("/op/breakdown/preview", requireAuth, validate({ query: breakdownQuery }), async (req, res) => {
  res.json(await previewBreakdown({ ...(req.query as z.infer<typeof breakdownQuery>), reportedBy: req.user!.id }));
});

const breakdownBody = breakdownQuery.extend({
  description: z.string().trim().min(1).max(500),
  photoUrl: photo.optional(),
});
const report: RequestHandler = async (req, res) => {
  const photoUrl = req.body.photoUrl && (await storePhoto(req.body.photoUrl));
  res.status(201).json(await reportBreakdown({ ...req.body, photoUrl, reportedBy: req.user!.id }));
};
jobsRouter.post("/op/breakdown", requireAuth, validate({ body: breakdownBody }), report);
// The old path, which the operator screen still uses.
jobsRouter.post("/breakdowns", requireAuth, validate({ body: breakdownBody }), report);
