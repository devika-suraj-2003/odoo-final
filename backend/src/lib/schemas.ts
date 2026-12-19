// zod pieces shared by the routes.
import { z } from "zod";

export const phone = z.string().regex(/^[6-9]\d{9}$/, "Must be 10 digits starting 6-9");
export const id = z.string().min(1);
export const name = z.string().trim().min(2).max(100);

/** An ISO time, as a Date. */
export const time = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

/** A data URL, or a file that was uploaded before. Save it with storePhoto() from services/photoService. */
export const photo = z
  .string()
  .regex(/^(data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*|\/uploads\/[\w-]+\.(jpg|png|webp))$/, "Must be a jpg, png or webp photo");

export const idParams = z.object({ id });

export const paging = {
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
};
