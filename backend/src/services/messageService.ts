// Owner: Athul
import type { Message } from "@prisma/client";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { templates, type MessageEvent } from "../messages/templates";

export type MessageVars = Record<string, string | number>;

function fill(text: string, event: MessageEvent, vars: MessageVars) {
  return text.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const value = vars[key];
    if (value === undefined) throw new Error(`Message ${event} needs {${key}}`);
    return String(value);
  });
}

/**
 * Text only, nothing saved. For a missed call from an unknown number:
 * Message rows need a farmerId, so that reply can be shown but not stored.
 */
export function render(event: MessageEvent, vars: MessageVars) {
  return {
    textHi: fill(templates[event].hi, event, vars),
    textEn: fill(templates[event].en, event, vars),
  };
}

/** Saves the message. {farmerName} is filled in from the farmer. Pass tx inside a transaction. */
export async function create(
  farmerId: string,
  event: MessageEvent,
  vars: MessageVars = {},
  tx: Db = prisma,
): Promise<Message> {
  const farmer = await tx.farmer.findUnique({ where: { id: farmerId }, select: { name: true } });
  if (!farmer) throw new HttpError(404, "Farmer not found");
  return tx.message.create({
    data: { farmerId, event, ...render(event, { farmerName: farmer.name, ...vars }) },
  });
}

export const messageService = { create, render };
