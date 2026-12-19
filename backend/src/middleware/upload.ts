import { randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import path from "node:path";
import type { RequestHandler } from "express";
import multer from "multer";
import { HttpError } from "../lib/errors";

export const UPLOAD_DIR = path.resolve(__dirname, "../../uploads");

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
    destination: UPLOAD_DIR,
    filename: (_req, file, done) => done(null, `${randomUUID()}.${EXTENSIONS[file.mimetype]}`),
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 4 },
  fileFilter: (_req, file, done) =>
    EXTENSIONS[file.mimetype]
      ? done(null, true)
      : done(new HttpError(400, "Send an image or a voice note", { [file.fieldname]: "Wrong type" })),
});

/** Multer's own errors have no status, so they would become a 500. */
function toHttpError(err: unknown) {
  if (!(err instanceof multer.MulterError)) return err;
  const message = err.code === "LIMIT_FILE_SIZE" ? "The file is over 10 MB" : "This file was not expected";
  return new HttpError(400, message, { [err.field ?? "file"]: err.message });
}

/** Saves the multipart field `file` into uploads/ and sets req.file. Use after requireAuth. */
export const receiveFile: RequestHandler = (req, res, next) =>
  upload.single("file")(req, res, (err: unknown) => {
    if (err) return next(toHttpError(err));
    if (!req.file) return next(new HttpError(400, "No file sent", { file: "Required" }));
    next();
  });

/**
 * Lets a route take its photos as multipart files too: each one becomes its /uploads/... path in req.body.
 * JSON bodies pass through. Use after requireAuth and before validate.
 */
export const receivePhotos = (fields: string[]): RequestHandler => {
  const receive = upload.fields(fields.map((name) => ({ name, maxCount: 1 })));
  return (req, res, next) => {
    if (!fields.length || !req.is("multipart/form-data")) return next();
    receive(req, res, (err: unknown) => {
      if (err) return next(toHttpError(err));
      const files = Object.values(req.files as Record<string, Express.Multer.File[]>).flat();
      for (const file of files) req.body[file.fieldname] = `/uploads/${file.filename}`;
      // A refused request must not leave its photos behind.
      res.on("finish", () => {
        if (res.statusCode >= 400) for (const file of files) unlink(file.path).catch(() => {});
      });
      next();
    });
  };
};
