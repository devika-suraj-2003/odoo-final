import "dotenv/config";
import path from "node:path";
import cors from "cors";
import express from "express";
import { errorHandler } from "./middleware/error";

export const app = express();

app.use(cors({ origin: process.env.CORS_ORIGIN }));
app.use(express.json());
app.use("/uploads", express.static(path.resolve(__dirname, "../uploads")));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

// Must stay after every route.
app.use(errorHandler);
