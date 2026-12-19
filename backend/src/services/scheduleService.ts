// The day board: one row per machine or operator.
import { prisma } from "../lib/prisma";
import { addMinutes, istDate } from "../lib/time";
import { bookingInclude, toBooking } from "./bookingView";
import { loadTravel } from "./calendar";

export type ScheduleView = "machine" | "operator";

interface Block {
  kind: "BOOKING" | "TRAVEL" | "LEAVE" | "BREAKDOWN";
  start: Date;
  end: Date;
  label: string;
  booking: ReturnType<typeof toBooking> | null;
}

export async function schedule(date: string, view: ScheduleView) {
  const day = istDate(date);
  const clip = (start: Date, end: Date | null) => ({
    start: start > day.start ? start : day.start,
    end: end && end < day.end ? end : day.end,
  });

  const rows = await prisma.booking.findMany({
    where: { status: { in: ["CONFIRMED", "IN_PROGRESS", "DONE"] }, start: { lt: day.end }, end: { gt: day.start } },
    include: { ...bookingInclude, field: { select: { ...bookingInclude.field.select, villageId: true } } },
    orderBy: { start: "asc" },
  });
  const travel = await loadTravel(prisma, [...new Set(rows.map((b) => b.field.villageId))]);

  function jobBlocks(id: string) {
    const jobs = rows.filter((b) => (view === "operator" ? b.operatorId === id : [b.machineId, b.tractorId].includes(id)));
    return jobs.flatMap((job, i): Block[] => {
      const { start, end, token, farmer, field } = job;
      if (!start || !end) return [];
      const block: Block = { kind: "BOOKING", start, end, label: `#${token} ${farmer.name}`, booking: toBooking(job) };
      const from = jobs[i - 1]?.field;
      const minutes = from ? travel(from.villageId, field.villageId) : 0;
      if (!minutes) return [block];
      const label = `${from.village.name} to ${field.village.name}`;
      return [{ kind: "TRAVEL", start: addMinutes(start, -minutes), end: start, label, booking: null }, block];
    });
  }

  const finish = (resources: { id: string; name: string }[], extra: (Block & { rowId: string })[]) =>
    resources.map(({ id, name }) => ({
      id,
      name,
      blocks: [...jobBlocks(id), ...extra.filter((b) => b.rowId === id).map(({ rowId: _rowId, ...block }) => block)].sort(
        (a, b) => a.start.getTime() - b.start.getTime(),
      ),
    }));

  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "en", { numeric: true });

  if (view === "operator") {
    const operators = await prisma.user.findMany({ where: { role: "OPERATOR" }, select: { id: true, name: true } });
    const leaves = await prisma.operatorLeave.findMany({ where: { from: { lt: day.end }, to: { gt: day.start } } });
    return finish(
      operators.sort(byName),
      leaves.map((l) => ({ rowId: l.operatorId, kind: "LEAVE", ...clip(l.from, l.to), label: l.reason, booking: null })),
    );
  }

  const machines = await prisma.machine.findMany({ select: { id: true, name: true }, orderBy: { type: "asc" } });
  const breakdowns = await prisma.breakdown.findMany({
    where: { at: { lt: day.end }, OR: [{ fixedAt: null }, { fixedAt: { gt: day.start } }] },
  });
  return finish(
    machines.sort(byName),
    breakdowns.map((b) => ({
      rowId: b.machineId, kind: "BREAKDOWN", ...clip(b.at, b.fixedAt), label: b.description, booking: null,
    })),
  );
}
