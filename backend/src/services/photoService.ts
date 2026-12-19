import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { UPLOAD_DIR } from "../middleware/upload";

/** Saves a photo that passed the `photo` schema and returns its /uploads/... path. A path is returned as it is. */
export async function storePhoto(photo: string): Promise<string> {
  const [, type, data] = photo.match(/^data:image\/(\w+);base64,(.+)$/s) ?? [];
  if (!data) return photo;
  const name = `${randomUUID()}.${type === "jpeg" ? "jpg" : type}`;
  await writeFile(path.join(UPLOAD_DIR, name), Buffer.from(data, "base64"));
  return `/uploads/${name}`;
}
