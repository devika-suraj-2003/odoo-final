import "dotenv/config";
import path from "node:path";
import { Prisma } from "@prisma/client";
import cors from "cors";
import express from "express";
import { HttpError } from "./lib/errors";
import { errorHandler } from "./middleware/error";
import { assistantRouter } from "./routes/assistant";
import { authRouter } from "./routes/auth";
import { bookingsRouter } from "./routes/bookings";
import { dashboardRouter } from "./routes/dashboard";
import { dieselRouter } from "./routes/diesel";
import { farmerAppRouter } from "./routes/farmerApp";
import { farmersRouter } from "./routes/farmers";
import { financeRouter } from "./routes/finance";
import { jobsRouter } from "./routes/jobs";
import { ledgerRouter } from "./routes/ledger";
import { maintenanceRouter } from "./routes/maintenance";
import { payrollRouter } from "./routes/payroll";
import { queueRouter } from "./routes/queue";
import { rainRouter } from "./routes/rain";
import { toolsRouter } from "./routes/tools";

export const app = express();

// Prisma Decimals turn into strings in JSON; the API promises numbers.
app.set("json replacer", function (this: Record<string, unknown>, key: string, value: unknown) {
  const original = this[key];
  return Prisma.Decimal.isDecimal(original) ? original.toNumber() : value;
});

app.use(cors({ origin: process.env.CORS_ORIGIN }));
// Photos arrive as data URLs inside the JSON body.
app.use(express.json({ limit: "15mb" }));
app.use("/uploads", express.static(path.resolve(__dirname, "../uploads")));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

// All routers share /api, so each one must add requireAuth per route.
// router.use(requireAuth) would also lock the public pages in the routers after it.
app.use("/api", [
  // Athul
  authRouter,
  farmersRouter,
  bookingsRouter,
  queueRouter,
  rainRouter,
  jobsRouter,
  // Gautham
  ledgerRouter,
  toolsRouter,
  maintenanceRouter,
  dieselRouter,
  payrollRouter,
  financeRouter,
  dashboardRouter,
  // Farmer app
  farmerAppRouter,
  // Ramu, the guide
  assistantRouter,
]);

app.use("/api", () => {
  throw new HttpError(404, "Not found");
});

// Must stay after every route.
app.use(errorHandler);
