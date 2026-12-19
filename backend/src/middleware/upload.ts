import { randomUUID } from "node:crypto";
import path from "node:path";
import type { RequestHandler } from "express";
import multer from "multer";
import { HttpError } from "../lib/errors";

// The extension comes from this list, never from the sender's file name: /uploads is public,
// so an .html or .svg file there could run scripts.
const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/webm": "webm",
  "audio/wav": "wav",
  "audio/amr": "amr",
};

const upload = multer({
  storage: multer.diskStorage({
    destination: path.resolve(__dirname, "../../uploads"),
    filename: (_req, file, done) => done(null, `${randomUUID()}.${EXTENSIONS[file.mimetype]}`),
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, done) =>
    EXTENSIONS[file.mimetype]
      ? done(null, true)
      : done(new HttpError(400, "Send an image or a voice note", { file: "Wrong type" })),
}).single("file");

/** Saves the multipart field `file` into uploads/ and sets req.file. Use after requireAuth. */
export const receiveFile: RequestHandler = (req, res, next) =>
  upload(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      const tooLarge = err.code === "LIMIT_FILE_SIZE";
      return next(new HttpError(400, tooLarge ? "The file is over 10 MB" : "Send one file", { file: err.message }));
    }
    if (err) return next(err);
    if (!req.file) return next(new HttpError(400, "No file sent", { file: "Required" }));
    next();
  });
