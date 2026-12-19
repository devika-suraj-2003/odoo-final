// Owner: Athul
import type { Message } from "@prisma/client";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import type { Translated } from "../messages/format";
import { templates, type MessageEvent } from "../messages/templates";

export type MessageVars = Record<string, string | number | Translated>;

function fill(language: "hi" | "en", event: MessageEvent, vars: MessageVars) {
  return templates[event][language].replace(/\{(\w+)\}/g, (_match, key: string) => {
    const value = vars[key];
    if (value === undefined) throw new Error(`Message ${event} needs {${key}}`);
    return typeof value === "object" ? value[language] : String(value);
  });
}

/** Text only, nothing saved. For previews. */
export function render(event: MessageEvent, vars: MessageVars) {
  return {
    textHi: fill("hi", event, vars),
    textEn: fill("en", event, vars),
  };
}

/**
 * Saves the message. Pass a farmer id, or { phone } for a number that may not be a known farmer.
 * {farmerName} is filled in when the farmer is known. Pass tx inside a transaction.
 */
export async function create(
  to: string | { phone: string },
  event: MessageEvent,
  vars: MessageVars = {},
  tx: Db = prisma,
): Promise<Message> {
  const farmer = await tx.farmer.findUnique({
    where: typeof to === "string" ? { id: to } : to,
    select: { id: true, name: true, phone: true },
  });
  if (!farmer && typeof to === "string") throw new HttpError(404, "Farmer not found");

  const phone = typeof to === "string" ? farmer!.phone : to.phone;
  const text = render(event, farmer ? { farmerName: farmer.name, ...vars } : vars);
  return tx.message.create({ data: { farmerId: farmer?.id, phone, event, ...text } });
}

export const messageService = { create, render };
