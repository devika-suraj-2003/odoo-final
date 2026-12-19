// "A year at Dharti": walks the whole brief through the real HTTP API, scene by scene.  npm run e2e
//
// It only ever uses its own database, dharti_e2e, on the server in DATABASE_URL. Every run drops that database,
// migrates and seeds it again, and starts the API on port 4100. The demo database is never opened.
// The database stays afterwards, so a failed step can be looked at.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const DB_NAME = "dharti_e2e";
const PORT = 4100;
const API = `http://localhost:${PORT}/api`;
const ROOT = path.resolve(__dirname, "..");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const IST = 330 * MINUTE;

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
const urlFor = (database: string) => {
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = `/${database}`;
  return url.href;
};
const demoDatabase = new URL(process.env.DATABASE_URL).pathname.slice(1);
const env: NodeJS.ProcessEnv = {
  ...process.env,
  DATABASE_URL: urlFor(DB_NAME),
  PORT: String(PORT),
  JWT_SECRET: randomUUID(),
  FAST2SMS_API_KEY: "", // never send a real SMS
};

/** For what the API cannot show or do: the AuditLog, and making a rental three days old. */
const db = new PrismaClient({ datasources: { db: { url: urlFor(DB_NAME) } } });

// ---------- The 28 requirements ----------

const REQUIREMENTS: [text: string, owner: string][] = [
  ["Capture every request, including missed calls and voice notes", "Athul"],
  ["Farmer, village, field, size, crop and date on each booking", "Athul"],
  ["Bulk booking for a sarpanch group", "Athul"],
  ["Hindi confirmation message for every booking", "Athul + Devika"],
  ["Field saved once in acres; bigha converted per district", "Athul"],
  ["Returning farmer never repeats field details", "Athul"],
  ["Seed drill bookings released after 100 mm rain", "Athul"],
  ["See which machine and operator is free and when", "Athul"],
  ["Travel time between villages in the schedule", "Athul"],
  ["Fair, visible booking order (tokens, public board)", "Athul"],
  ["Queue jump only with a stored reason", "Athul"],
  ["Group rates for farmer groups", "Athul"],
  ["Operators on leave are not scheduled", "Athul"],
  ["No machine promised to two farmers at once", "Athul"],
  ["Operator records hour meter, area and photo on phone", "Athul"],
  ["Farmer confirms the job on screen (OTP)", "Athul"],
  ["Bill created from the recorded job; stuck time recorded", "Athul + Gautham"],
  ["Diesel fill logged against machine and job", "Gautham"],
  ["Tool check-out and check-in with condition", "Gautham"],
  ["Late days separate; damage from Rs 1,000 deposit; refund", "Gautham"],
  ["Know which tool is with whom and who is late", "Gautham"],
  ["Service by engine hours; spare parts before the season", "Gautham"],
  ["Breakdown alerts the mechanic and tells waiting farmers", "Athul + Gautham"],
  ["Straw reaper booking after every harvest", "Gautham"],
  ["One clear bill per farmer, reminders until paid, no GST", "Gautham"],
  ["Payments by cash, UPI or after mandi sale", "Gautham"],
  ["Operator pay from hours; 40% subsidy and EMI tracking", "Gautham"],
  ["Owner dashboard: periods, income, cost, busy %, dues, share", "Gautham + Dhananjay"],
];

// ---------- Steps and checks ----------

interface Result {
  name: string;
  reqs: number[];
  owner?: string;
  problem?: string;
}
const results: Result[] = [];

/** Runs one step. `run` throws when something is wrong and returns what it saw. One bad step never stops the others. */
async function step(name: string, reqs: number[], run: () => Promise<string>, owner?: string) {
  try {
    const seen = await run();
    results.push({ name, reqs });
    console.log(`  PASS  ${name}\n        ${seen}`);
  } catch (error) {
    const problem = error instanceof Error ? error.message : String(error);
    results.push({ name, reqs, owner, problem });
    console.log(`  FAIL  ${name}\n        ${problem}`);
  }
}

const scene = (title: string) => console.log(`\n=== ${title}`);

function must(condition: unknown, problem: string): asserts condition {
  if (!condition) throw new Error(problem);
}

function same(actual: unknown, expected: unknown, what: string) {
  const [a, b] = [actual, expected].map((value) => JSON.stringify(value));
  must(a === b, `${what}: expected ${b}, got ${a}`);
}

// ---------- HTTP, the way the frontend calls it ----------

// The answers are read loosely on purpose: the point is to see what really comes back.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
type Who = "OWNER" | "MANAGER" | "OPERATOR" | "MECHANIC" | "PUBLIC";
interface Answer {
  status: number;
  body: Json;
}

const LOGINS = { OWNER: "9000000001", MANAGER: "9000000002", OPERATOR: "9000000003", MECHANIC: "9000000004" };
const tokens: Partial<Record<Who, string>> = {};

async function send(method: string, url: string, body?: unknown, token?: string): Promise<Answer> {
  const form = body instanceof FormData;
  const res = await fetch(API + url, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body !== undefined && !form && { "Content-Type": "application/json" }),
    },
    body: form ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const call = (who: Who, method: string, url: string, body?: unknown) => send(method, url, body, tokens[who]);

/** The body, if the status is the expected one. */
async function expectStatus(status: number, answer: Promise<Answer> | Answer, what: string): Promise<Json> {
  const { status: got, body } = await answer;
  must(got === status, `${what}: expected ${status}, got ${got} ${JSON.stringify(body)?.slice(0, 250)}`);
  if (status >= 400) must(typeof body?.error === "string", `${what}: the error has no text: ${JSON.stringify(body)}`);
  return body;
}

const get = (url: string, who: Who = "MANAGER") => expectStatus(200, call(who, "GET", url), `GET ${url}`);
const post = (url: string, body: unknown, status = 201, who: Who = "MANAGER") =>
  expectStatus(status, call(who, "POST", url, body), `POST ${url}`);
const patch = (url: string, body: unknown, status = 200, who: Who = "MANAGER") =>
  expectStatus(status, call(who, "PATCH", url, body), `PATCH ${url}`);

// ---------- Small helpers ----------

/** "10:30" in India, `days` from today. */
function at(days: number, clock: string) {
  const day = new Date(Date.now() + IST + days * DAY).toISOString().slice(0, 10);
  return new Date(`${day}T${clock}:00+05:30`).toISOString();
}
const plus = (iso: string, minutes: number) => new Date(Date.parse(iso) + minutes * MINUTE).toISOString();
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString();
const dateOf = (iso: string) => new Date(Date.parse(iso) + IST).toISOString().slice(0, 10);
const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
const HINDI = /[\u0900-\u097F]/;

/** A real 1 x 1 image, sent as the phone does. */
const PHOTO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const messages = async (farmerId: string, event?: string): Promise<Json[]> =>
  (await get(`/messages?farmerId=${farmerId}&limit=200${event ? `&event=${event}` : ""}`)).items;
const machine = async (id: string) => (await get(`/machines/${id}`)).machine;
const khata = (farmerId: string) => get(`/khata/${farmerId}`);
const rowsOf = (bill: Json, refId: string): string[] =>
  bill.entries.filter((e: Json) => e.refId === refId).map((e: Json) => `${e.kind} ${e.amount}`);

/** Every booking this run made, so one step can check all their messages. */
const made: { farmerId: string; token: number; machineType: string }[] = [];
async function book(body: object): Promise<Json> {
  const answer = await post("/bookings", body);
  made.push(...answer.bookings);
  return answer;
}

/** A seeded farmer outside the groups, with their one field. Each is used once. */
let pool: { farmer: Json; field: Json }[] = [];
function take(wanted: { crop?: string[]; district?: string; notIn?: string }) {
  const index = pool.findIndex(
    ({ field }) =>
      (!wanted.crop || wanted.crop.includes(field.crop)) &&
      (!wanted.district || field.districtId === wanted.district) &&
      field.villageId !== wanted.notIn,
  );
  must(index >= 0, "The seed has no farmer left for this step");
  return pool.splice(index, 1)[0];
}
const NOT_SOYBEAN = ["WHEAT", "OTHER"];
const lineOf = ({ farmer, field }: { farmer: Json; field: Json }, estQty?: number) => ({ farmerId: farmer.id, fieldId: field.id, estQty });

// ---------- Setup ----------

function runNode(args: string[], what: string) {
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { cwd: ROOT, env, encoding: "utf8" });
  if (status !== 0) throw new Error(`${what} failed:\n${stdout}\n${stderr}`);
}

/** Rows written in a database, from the server's own statistics. Does not connect to that database. */
async function writesTo(database: string) {
  const admin = new PrismaClient({ datasources: { db: { url: urlFor("postgres") } } });
  try {
    const [row] = await admin.$queryRaw<{ n: bigint }[]>`
      SELECT tup_inserted + tup_updated + tup_deleted AS n FROM pg_stat_database WHERE datname = ${database}`;
    return Number(row?.n ?? 0);
  } finally {
    await admin.$disconnect();
  }
}

async function freshDatabase() {
  const admin = new PrismaClient({ datasources: { db: { url: urlFor("postgres") } } });
  try {
    await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${DB_NAME}" WITH (FORCE)`);
    await admin.$executeRawUnsafe(`CREATE DATABASE "${DB_NAME}"`);
  } finally {
    await admin.$disconnect();
  }
  runNode(["node_modules/prisma/build/index.js", "migrate", "deploy"], "Migrate");
  runNode(["--import", "tsx", "prisma/seed.ts"], "Seed");
}

const healthy = () => fetch(`${API}/health`).then((r) => r.ok, () => false);

async function startServer() {
  if (await healthy()) throw new Error(`Something already answers on port ${PORT}. Stop it first.`);
  // One process without a shell, so kill() really stops it on Windows too.
  const server = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], { cwd: ROOT, env, stdio: ["ignore", "ignore", "pipe"] });
  let errors = "";
  server.stderr.on("data", (chunk) => (errors += chunk));
  for (let tries = 0; tries < 120; tries++) {
    if (server.exitCode !== null) throw new Error(`The API did not start:\n${errors}`);
    if (await healthy()) return server;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  server.kill();
  throw new Error(`The API did not answer in 30 seconds:\n${errors}`);
}

async function stopServer(server: ChildProcess) {
  const gone = new Promise((resolve) => server.once("exit", resolve));
  if (server.exitCode === null && server.kill()) await gone;
}

/** The uploads folder is shared with the demo app, so the photos of this run are taken out again. */
async function removeUploads() {
  const rows = await db.$queryRaw<{ url: string | null }[]>`
    SELECT "startMeterPhoto" AS url FROM "Job" UNION SELECT "endMeterPhoto" FROM "Job" UNION SELECT "photoUrl" FROM "Job"
    UNION SELECT "outPhoto" FROM "ToolRental" UNION SELECT "inPhoto" FROM "ToolRental" UNION SELECT "photoUrl" FROM "DieselLog"
    UNION SELECT "photoUrl" FROM "Breakdown" UNION SELECT "audioUrl" FROM "Request"`;
  const files = rows.flatMap(({ url }) => (url && /^\/uploads\/[0-9a-f-]{36}\.\w+$/.test(url) ? [path.join(ROOT, url)] : []));
  await Promise.all(files.map((file) => unlink(file).catch(() => undefined)));
}

// ---------- The year ----------

async function year() {
  scene("0. Logging in");
  await step("every demo role logs in", [], async () => {
    for (const [role, phone] of Object.entries(LOGINS) as [keyof typeof LOGINS, string][]) {
      const { token, user } = await post("/auth/login", { phone, password: "demo123" }, 200, "PUBLIC");
      same(user.role, role, phone);
      tokens[role] = token;
    }
    return "OWNER, MANAGER, OPERATOR and MECHANIC";
  });

  const districts = await get("/districts");
  const districtId = (name: string): string => districts.find((d: Json) => d.name === name).id;
  const [indore, dewas] = [districtId("Indore"), districtId("Dewas")];
  const villages = await get("/villages");
  const villageIn = (district: string) => villages.find((v: Json) => v.districtId === district);
  const machines: Json[] = await get("/machines");
  const named = (name: string) => machines.find((m) => m.name === name);
  const [tractor1, tractor2, tractor8] = ["Tractor 1", "Tractor 2", "Tractor 8"].map(named);
  const [drill1, drill2] = ["Seed Drill 1", "Seed Drill 2"].map(named);
  const [harvester1, harvester2] = ["Combine Harvester 1", "Combine Harvester 2"].map(named);
  const operators: Json[] = await get("/operators");
  const gautham = operators.find((o) => o.phone === LOGINS.OPERATOR);
  const [opA, opB] = operators.filter((o) => o.id !== gautham.id);
  const hourlyPay = (await get("/users?role=OPERATOR")).find((u: Json) => u.id === gautham.id).hourlyPay;
  const settings = await get("/settings");
  const minutesBetween = async (from: string, to: string): Promise<number> =>
    (await get(`/villages/distance?from=${from}&to=${to}`)).travelMinutes;

  const { items } = await get("/farmers?limit=200");
  const profiles = await Promise.all(
    items.filter((f: Json) => !f.groupId).map(async (f: Json) => {
      const { fields, ...farmer } = await get(`/farmers/${f.id}`);
      return { farmer, field: fields[0] };
    }),
  );
  pool = profiles.sort((a, b) => a.farmer.phone.localeCompare(b.farmer.phone));
  const ungrouped = pool.length;
  console.log(`        seed: ${items.length} farmers (${ungrouped} without a group), ${machines.length} machines, ${operators.length} operators`);

  // ------------------------------------------------------------------
  scene("1. Calls before the monsoon");

  const newPhone = "6912345670";
  let missed: Json;
  await step("missed call from an unknown number: request, token and Hindi reply", [1], async () => {
    missed = await post("/requests", { source: "MISSED_CALL", phone: newPhone });
    same([missed.status, missed.farmerId], ["NEW", null], "request");
    must(missed.token > 0, "no token");
    const { event, phone, textHi } = missed.message;
    same([event, phone], ["MISSED_CALL_ACK", newPhone], "reply");
    must(HINDI.test(textHi) && textHi.includes(`#${missed.token}`), `not a Hindi text with the token: ${textHi}`);
    const list = await get(`/requests?search=${newPhone}`);
    same(list.items.map((r: Json) => [r.id, r.token]), [[missed.id, missed.token]], "inbox");
    return textHi;
  });

  await step("missed call from a known farmer is matched by phone", [1, 6], async () => {
    const { farmer } = pool[0];
    const request = await post("/requests", { source: "MISSED_CALL", phone: farmer.phone });
    same([request.farmerId, request.farmerName], [farmer.id, farmer.name], "farmer");
    same(request.token, missed.token + 1, "next token");
    return `${farmer.phone} is ${request.farmerName}, token #${request.token}`;
  });

  await step("WhatsApp voice note is saved with its audio", [1], async () => {
    const form = new FormData();
    form.append("file", new Blob(["voice"], { type: "audio/ogg" }), "note.ogg");
    const { url } = await post("/uploads", form);
    const { farmer } = pool[1];
    const request = await post("/requests", { source: "WHATSAPP_VOICE", phone: farmer.phone, audioUrl: url, note: "Seed drill, 3 acres" });
    same([request.audioUrl, request.farmerId], [url, farmer.id], "request");
    must((await fetch(`http://localhost:${PORT}${url}`)).ok, "the audio cannot be played");
    return url;
  });

  await step("a request cannot be closed without a reason, so none gets lost", [1], async () => {
    const request = await post("/requests", { source: "CALL", phone: "6912345679" });
    await patch(`/requests/${request.id}`, { status: "CLOSED" }, 400);
    same((await patch(`/requests/${request.id}`, { status: "CALLED_BACK" })).status, "CALLED_BACK", "status");
    return "400 without a reason; CALLED_BACK is saved";
  });

  let caller: Json;
  let savedField: Json;
  await step("12 bigha is 3.00 acres in Indore and 3.96 in Dewas", [5], async () => {
    caller = await post("/farmers", { name: "Ramlal Dangi", phone: newPhone, villageId: villageIn(indore).id });
    const add = (district: string) =>
      post("/fields", {
        farmerId: caller.id, name: `Field in ${villageIn(district).name}`, villageId: villageIn(district).id, districtId: district,
        enteredValue: 12, enteredUnit: "BIGHA", crop: "WHEAT",
      });
    savedField = await add(indore);
    const other = await add(dewas);
    same([savedField.acres, other.acres], [3, 3.96], "acres");
    same([savedField.enteredValue, savedField.enteredUnit], [12, "BIGHA"], "what the farmer said");
    return "Indore 3 acres, Dewas 3.96 acres";
  });

  await step("the request becomes a booking with farmer, village, field, size, crop and date", [1, 2], async () => {
    const start = at(5, "09:00");
    const { bookings: [booking] } = await book({
      lines: [{ farmerId: caller.id, fieldId: savedField.id }], machineType: "SEED_DRILL", start, requestId: missed.id,
    });
    const { farmerName, farmerPhone, villageName, fieldName, estQty, unit, crop } = booking;
    same([farmerName, farmerPhone, villageName, fieldName], [caller.name, newPhone, villageIn(indore).name, savedField.name], "who and where");
    same([estQty, unit, crop, booking.start, booking.status], [3, "ACRE", "WHEAT", start, "CONFIRMED"], "what and when");
    const list = await get(`/requests?search=${newPhone}`);
    same([list.items[0].status, list.items[0].farmerId], ["BOOKED", caller.id], "request");
    return `#${booking.token} ${farmerName}, ${villageName}, ${fieldName}, ${estQty} acres, ${crop}, ${dateOf(start)}`;
  });

  await step("the returning farmer books with the saved field only", [6], async () => {
    const found = await get(`/farmers/by-phone/${newPhone}`);
    const { fields } = await get(`/farmers/${found.id}`);
    const field = fields.find((f: Json) => f.id === savedField.id);
    must(field, "the saved field is not on the farmer's page");
    const { bookings: [booking] } = await book({
      lines: [{ farmerId: found.id, fieldId: field.id }], machineType: "SEED_DRILL", start: at(6, "09:00"),
    });
    same([booking.estQty, booking.crop, booking.fieldName], [3, "WHEAT", savedField.name], "from the saved field");
    return `only phone, field and time were sent; size ${booking.estQty} acres and crop ${booking.crop} came from the field`;
  });

  await step("a sarpanch books 20 families at once, in token order at the group's rate", [3, 12], async () => {
    const families = Array.from({ length: 20 }, () => take({ crop: NOT_SOYBEAN }));
    const group = await post("/groups", {
      name: "Sarpanch e2e group", leaderFarmerId: families[0].farmer.id, memberIds: families.map((f) => f.farmer.id), rates: { SEED_DRILL: 820 },
    });
    const { booked, waiting, messages: sent } = await post("/bookings/bulk", {
      groupId: group.id, machineType: "SEED_DRILL", start: at(8, "06:00"), lines: families.map((f) => lineOf(f)),
    });
    made.push(...booked, ...waiting);
    same([booked.length, waiting.length, sent.length], [20, 0, 20], "booked, waiting, messages");
    const inOrder = families.map((f) => booked.find((b: Json) => b.farmerId === f.farmer.id).token);
    same(inOrder, inOrder.map((_, i) => inOrder[0] + i), "tokens in the order of the list");
    same([...new Set(booked.map((b: Json) => b.rate))], [820], "rates");
    return `20 booked, tokens #${inOrder[0]} to #${inOrder[19]}, Rs 820 an acre`;
  });

  // ------------------------------------------------------------------
  scene("2. After the 100 mm rain");

  const rainIn = async (district: string): Promise<number> =>
    (await get("/rain")).find((r: Json) => r.districtId === district).mm;
  const soybean: { farmer: Json; field: Json }[] = [];
  let waiting: Json[] = [];
  await step("3 soybean seed drill bookings wait for rain, with tokens", [7, 10], async () => {
    same(await rainIn(indore), 64, "Indore rain since 1 June");
    for (let i = 0; i < 3; i++) {
      const one = take({ crop: ["SOYBEAN"], district: indore });
      soybean.push(one);
      waiting.push((await book({ lines: [lineOf(one)], machineType: "SEED_DRILL", start: null })).bookings[0]);
    }
    same(waiting.map((b) => [b.status, b.start]), waiting.map(() => ["WAITING_RAIN", null]), "bookings");
    const list = waiting.map((b) => b.token);
    same(list, list.map((_, i) => list[0] + i), "tokens");
    return `#${list.join(", #")} wait at 64 mm`;
  });

  await step("the rain preview at 100 mm shows them and saves nothing", [7], async () => {
    const state = async () => JSON.stringify([
      await rainIn(indore), (await get("/messages?limit=1")).total,
      ...(await Promise.all(waiting.map((b) => get(`/bookings/${b.id}`)))).map((b) => [b.status, b.start, b.machineId]),
    ]);
    const before = await state();
    const preview = await get(`/rain/preview?districtId=${indore}&mm=100`);
    same([preview.currentMm, preview.crossed], [64, true], "preview");
    same(preview.bookings.map((b: Json) => b.token), waiting.map((b) => b.token), "tokens");
    same(await state(), before, "state after the preview");
    return `${preview.bookings.length} would be confirmed; rain, bookings and messages are unchanged`;
  });

  await step("the reading that passes 100 mm confirms them in token order, with messages", [7, 10, 4], async () => {
    const below = await post("/rain", { districtId: indore, mm: 35 });
    same([below.total, below.crossed, below.confirmed], [99, false, []], "at 99 mm");
    const { total, crossed, confirmed, bookings } = await post("/rain", { districtId: indore, mm: 3 });
    same([total, crossed, confirmed], [102, true, waiting.map((b) => b.token)], "at 102 mm");
    const starts = bookings.map((b: Json) => b.start);
    same(starts, [...starts].sort(), "start times in token order");
    for (const b of bookings) {
      must(b.status === "CONFIRMED" && b.machineName && b.tractorName && b.operatorName, `#${b.token} has no full team`);
      const [text] = await messages(b.farmerId, "SEED_DRILL_CONFIRMED");
      must(text && HINDI.test(text.textHi) && text.textHi.includes(`#${b.token}`), `#${b.token} got no Hindi message`);
    }
    waiting = bookings;
    return bookings.map((b: Json) => `#${b.token} ${b.start} ${b.machineName}`).join("; ");
  });

  let first: Json;
  const farm = take({ crop: NOT_SOYBEAN });
  await step("the same machine, tractor or operator again: 409 with a nextFree that can be booked", [14, 8], async () => {
    const team = { machineId: drill1.id, tractorId: tractor1.id, operatorId: opA.id };
    const start = at(20, "10:00");
    first = (await book({ lines: [lineOf(farm, 2)], machineType: "SEED_DRILL", start, ...team })).bookings[0];
    same(first.end, plus(start, 60), "2 acres take an hour");
    const other = lineOf(take({ crop: NOT_SOYBEAN }), 2);
    const attempt = { lines: [other], machineType: "SEED_DRILL", start: at(20, "10:30") };
    const free = { machineId: drill2.id, tractorId: tractor2.id, operatorId: opB.id };
    for (const [what, part] of [["machine", "machineId"], ["tractor", "tractorId"], ["operator", "operatorId"]] as const) {
      const { details: { clash } } = await post("/bookings", { ...attempt, ...free, [part]: team[part] }, 409);
      same([clash.what, clash.token], [what, first.token], `${what} clash`);
    }
    const { details: { clash } } = await post("/bookings", { ...attempt, ...team }, 409);
    must(clash.nextFree > first.end, `nextFree ${clash.nextFree} is not after the first job`);
    await book({ ...attempt, ...team, start: clash.nextFree });
    return `clash with #${first.token}; nextFree ${clash.nextFree} was accepted`;
  });

  await step("two people booking the same machine at the same moment: exactly one gets it", [14], async () => {
    const both = [take({ crop: NOT_SOYBEAN }), take({ crop: NOT_SOYBEAN })];
    const body = { machineType: "SEED_DRILL", start: at(21, "10:00"), machineId: drill1.id };
    const answers = await Promise.all(both.map((f) => call("MANAGER", "POST", "/bookings", { ...body, lines: [lineOf(f, 2)] })));
    same(answers.map((a) => a.status).sort(), [201, 409], "answers");
    made.push(...answers.find((a) => a.status === 201)!.body.bookings);
    return "201 and 409";
  });

  await step("a job in another village needs the travel time first", [9], async () => {
    const team = { machineType: "SEED_DRILL", machineId: drill1.id, tractorId: tractor1.id, operatorId: opA.id };
    const near = take({ crop: NOT_SOYBEAN });
    const far = take({ crop: NOT_SOYBEAN, notIn: near.field.villageId });
    const travel = await minutesBetween(near.field.villageId, far.field.villageId);
    const { bookings: [job] } = await book({ ...team, lines: [lineOf(near, 2)], start: at(22, "08:00") });
    const next = { ...team, lines: [lineOf(far, 2)] };
    const tooSoon = plus(job.end, travel - 1);
    must(await post("/bookings/check", { ...next, start: tooSoon }, 200), "the live check found no clash");
    await post("/bookings", { ...next, start: tooSoon }, 409);
    const { bookings: [second] } = await book({ ...next, start: plus(job.end, travel) });
    same(second.travelMinutesBefore, travel, "travelMinutesBefore");
    const rows = await get(`/schedule?date=${dateOf(job.start)}&view=machine`);
    const { blocks } = rows.find((r: Json) => r.id === drill1.id);
    same(blocks.map((b: Json) => b.kind), ["BOOKING", "TRAVEL", "BOOKING"], "the day of the drill");
    return `${travel} minutes: 409 one minute too early, 201 on time; the schedule shows "${blocks[1].label}"`;
  });

  await step("an operator on leave is refused and never picked", [13], async () => {
    const one = take({ crop: NOT_SOYBEAN });
    const start = at(24, "09:00");
    const query = `/bookings/next-free?machineType=SEED_DRILL&from=${start}&villageId=${one.field.villageId}&estQty=2`;
    const usual = (await get(query)).operator;
    await post("/leaves", { operatorId: usual.id, from: at(24, "00:00"), to: at(25, "00:00"), reason: "Own sowing" });
    const body = { lines: [lineOf(one, 2)], machineType: "SEED_DRILL", start };
    const { details: { clash } } = await post("/bookings", { ...body, operatorId: usual.id }, 409);
    same([clash.what, clash.name], ["leave", usual.name], "clash");
    const { bookings: [booking] } = await book(body);
    must(booking.operatorId !== usual.id, `${usual.name} was picked while on leave`);
    const rows = await get(`/schedule?date=${dateOf(start)}&view=operator`);
    must(rows.find((r: Json) => r.id === usual.id).blocks.some((b: Json) => b.kind === "LEAVE"), "the leave is not in the schedule");
    return `${usual.name} is on leave, so ${booking.operatorName} was picked`;
  });

  await step("a broken machine, and one in service, are refused", [14, 8], async () => {
    const one = lineOf(take({ crop: NOT_SOYBEAN }), 2);
    for (const [machineType, broken] of [["TRACTOR_ROTAVATOR", tractor8], ["HARVESTER", harvester1]] as const) {
      must(["BROKEN", "SERVICE"].includes(broken.status), `${broken.name} is ${broken.status} in the seed`);
      const { details: { clash } } = await post("/bookings", { lines: [one], machineType, machineId: broken.id, start: at(23, "09:00") }, 409);
      same([clash.what, clash.name], ["status", broken.name], "clash");
    }
    return `${tractor8.name} is ${tractor8.status}, ${harvester1.name} is ${harvester1.status}`;
  });

  await step("a group member pays the group's rate; another price needs a reason", [12], async () => {
    const group = (await get("/groups")).find((g: Json) => g.name === "Sanwer Growers");
    const member = (await get(`/groups/${group.id}/members`)).find((m: Json) => NOT_SOYBEAN.includes(m.fields[0].crop));
    const start = at(25, "09:00");
    const day = dateOf(start);
    const ask = (farmerId: string) => get(`/rates/quote?farmerId=${farmerId}&machineType=SEED_DRILL&estQty=2&date=${day}`);
    const [groupQuote, normal] = [await ask(member.farmer.id), await ask(pool[0].farmer.id)];
    same([groupQuote.source, groupQuote.rate], ["GROUP", group.rates.SEED_DRILL], "group quote");
    same([normal.source, normal.rate], ["STANDARD", settings.rates[normal.season].SEED_DRILL], "standard quote");
    const body = { lines: [{ farmerId: member.farmer.id, fieldId: member.fields[0].id, estQty: 2 }], machineType: "SEED_DRILL", start };
    same((await book(body)).bookings[0].rate, groupQuote.rate, "rate on the booking");
    const cheaper = { ...body, start: at(26, "09:00"), rate: 700 };
    await post("/bookings", cheaper, 400);
    const { bookings: [special] } = await book({ ...cheaper, priceOverrideReason: "Match Punjab crew rate" });
    const log = await db.auditLog.findFirst({ where: { entityId: special.id, action: "PRICE_OVERRIDE" } });
    must(log?.reason?.includes("Match Punjab crew rate"), "the price reason is not in the AuditLog");
    return `group Rs ${groupQuote.rate}, standard Rs ${normal.rate}; Rs 700 only with a reason in the AuditLog`;
  });

  await step("the token board works without a login and shows no names or phones", [10], async () => {
    const board = await get("/queue", "PUBLIC");
    const drills = board.queues.find((q: Json) => q.machineType === "SEED_DRILL");
    for (const b of waiting) must(drills.next.some((n: Json) => n.token === b.token && n.season === b.season), `#${b.token} is missing`);
    const text = JSON.stringify(board);
    for (const { farmer } of soybean) must(!text.includes(farmer.phone) && !text.includes(farmer.name), "a farmer's name or phone is public");
    return `${drills.next.length} seed drill tokens in order`;
  });

  await step("a queue jump needs a reason, which goes to the AuditLog", [11], async () => {
    const [ahead, jumper] = waiting.slice(1);
    const url = `/queue/${jumper.id}/move`;
    await post(url, { direction: "UP" }, 400);
    same((await get(`/bookings/${jumper.id}`)).token, jumper.token, "token after the refusal");
    const reason = "Field floods first, agreed with the group";
    const moved = await post(url, { direction: "UP", reason }, 200);
    same(moved.items.map((b: Json) => [b.id, b.token]), [[jumper.id, ahead.token], [ahead.id, jumper.token]], "swapped tokens");
    const log = await db.auditLog.findFirst({ where: { entityId: jumper.id, action: "QUEUE_MOVED" }, include: { user: true } });
    must(log?.reason?.includes(reason) && log.user.phone === LOGINS.MANAGER, "no AuditLog row with the reason and the manager");
    return `#${jumper.token} became #${ahead.token}; AuditLog: "${log!.reason}"`;
  });

  await step("free now: who is free and until when", [8], async () => {
    const during = await get(`/schedule/free?at=${plus(first.start, 30)}`);
    const has = (list: Json[], id: string) => list.some((x) => x.id === id);
    must(!has(during.machines, drill1.id) && !has(during.machines, tractor1.id) && !has(during.operators, opA.id), "a busy team is shown as free");
    must(!has(during.machines, tractor8.id), "a broken tractor is shown as free");
    const before = await get(`/schedule/free?at=${plus(first.start, -60)}`);
    const { freeUntil } = before.machines.find((m: Json) => m.id === drill1.id);
    same(freeUntil, first.start, "freeUntil of the drill");
    return `${during.machines.length} machines and ${during.operators.length} operators free during job #${first.token}`;
  });

  // ------------------------------------------------------------------
  scene("3. Stuck in the black soil");

  // Before any job of today, so the later scenes can check what these jobs add.
  const dashboard = (period: string) => get(`/dashboard/owner?period=${period}`, "OWNER");
  const [todayBefore, payBefore] = [await dashboard("today"), await get("/op/pay", "OPERATOR")];
  const startOfDay = at(0, "00:00");
  const jobStart = [ago(180), startOfDay].sort().at(-1)!;
  const today = { machineId: tractor1.id, operatorId: gautham.id, machineType: "TRACTOR_ROTAVATOR", start: jobStart };
  const op = (id: string, action: string, body: unknown, status = 200) => post(`/op/jobs/${id}/${action}`, body, status, "OPERATOR");
  const codeFor = async (farmerId: string): Promise<string> => (await messages(farmerId, "JOB_OTP"))[0].textHi.match(/\d{4}/)[0];
  const meter = (await machine(tractor1.id)).engineHours;
  const customer = take({ crop: NOT_SOYBEAN });
  let job: Json;
  let bill: Json;

  // A full tank before the work, so the next fill only covers this run's hours.
  const fuel: { amount: number }[] = [];
  const fill = async (body: { litres: number; amount: number; at?: string; jobId?: string }) => {
    const answer = await post("/op/diesel", { machineId: tractor1.id, photoUrl: PHOTO, ...body }, 201, "OPERATOR");
    fuel.push(body);
    return answer;
  };

  await step("the operator starts the job on the phone: meter and photo", [15], async () => {
    await fill({ litres: 5, amount: 470, at: plus(jobStart, 1) });
    job = (await book({ ...today, lines: [lineOf(customer, 2)] })).bookings[0];
    const list = await get("/op/jobs", "OPERATOR");
    must(list.some((j: Json) => j.id === job.id), "the job is not in today's list");
    await op(job.id, "start", { startMeter: meter - 1, startMeterPhoto: PHOTO }, 400);
    const started = await op(job.id, "start", { startMeter: meter, startMeterPhoto: PHOTO, at: plus(jobStart, 5) });
    same([started.status, started.job.startMeter, started.photos[0].kind], ["IN_PROGRESS", meter, "START_METER"], "job");
    must((await fetch(`http://localhost:${PORT}${started.photos[0].url}`)).ok, "the photo cannot be opened");
    must((await messages(customer.farmer.id, "OPERATOR_ON_WAY")).length === 1, "no OPERATOR_ON_WAY message");
    return `#${job.token} started at ${meter}; a meter below the last reading was refused`;
  });

  await step("stuck for 30 minutes: the time and the reason are recorded", [17], async () => {
    await op(job.id, "stuck/start", { at: ago(120) });
    await op(job.id, "end", { endMeter: meter + 3, acresDone: 2, photoUrl: PHOTO }, 409);
    const { job: saved } = await op(job.id, "stuck/stop", { stuckReason: "Wet black soil", stuckPaidBy: "DHARTI", at: ago(90) });
    same([saved.stuckMinutes, saved.stuckReason, saved.stuckPaidBy], [30, "Wet black soil", "DHARTI"], "stuck time");
    return "30 minutes, Wet black soil, Dharti pays";
  });

  await step("the job ends with meter, area and photo; Dharti's stuck time is not billed", [15, 17], async () => {
    for (const endMeter of [meter, meter - 1]) await op(job.id, "end", { endMeter, acresDone: 2, photoUrl: PHOTO }, 400);
    await op(job.id, "end", { endMeter: meter + 3, acresDone: 0, photoUrl: PHOTO }, 400);
    bill = await op(job.id, "end", { endMeter: meter + 3, acresDone: 2, photoUrl: PHOTO, endMeterPhoto: PHOTO, at: ago(60) });
    same(job.rate, settings.rates[job.season].TRACTOR_ROTAVATOR, "rate");
    same([bill.hours, bill.billQty, bill.amount], [3, 2.5, 2.5 * job.rate], "3 hours less 30 minutes");
    must(!/"otp"/.test(JSON.stringify(bill)), "the code is sent to the operator's phone");
    same(rowsOf(await khata(customer.farmer.id), bill.booking.job.id), [], "charges before the farmer agreed");
    return `3 h on the meter, 2.5 h x Rs ${job.rate} = Rs ${bill.amount}`;
  });

  await step("3 wrong codes lock the OTP (423); the farmer confirms on screen", [16], async () => {
    const code = await codeFor(customer.farmer.id);
    const wrong = { confirmMethod: "OTP", otp: code === "1111" ? "2222" : "1111" };
    for (const left of [2, 1]) same((await op(job.id, "confirm", wrong, 400)).details.attemptsLeft, left, "attemptsLeft");
    await op(job.id, "confirm", wrong, 423);
    await op(job.id, "confirm", { confirmMethod: "OTP", otp: code }, 423);
    const done = await op(job.id, "confirm", { confirmMethod: "ON_SCREEN", confirmedByName: customer.farmer.name });
    same([done.booking.status, done.booking.job.confirmMethod, done.booking.job.confirmedByName], ["DONE", "ON_SCREEN", customer.farmer.name], "job");
    return "400, 400, 423, the right code is refused too, then ON_SCREEN";
  });

  await step("exactly one CHARGE, also when the phone sends the confirm again", [17], async () => {
    const jobId = bill.booking.job.id;
    const charge = [`CHARGE ${bill.amount}`];
    same(rowsOf(await khata(customer.farmer.id), jobId), charge, "khata");
    const again = { confirmMethod: "ON_SCREEN", confirmedByName: customer.farmer.name };
    same((await op(job.id, "confirm", again)).amount, bill.amount, "second answer");
    same(rowsOf(await khata(customer.farmer.id), jobId), charge, "khata after sending it again");
    same((await messages(customer.farmer.id, "BILL_READY")).length, 1, "BILL_READY messages");
    same((await machine(tractor1.id)).engineHours, meter + 3, "engine hours");
    return `one CHARGE of Rs ${bill.amount}, one BILL_READY, engine at ${meter + 3} h`;
  });

  const payer = take({ crop: NOT_SOYBEAN });
  let secondBill: Json;
  await step("stuck time the farmer pays is billed; OTP sent twice at once bills once", [16, 17], async () => {
    const { bookings: [{ id, rate }] } = await book({ ...today, lines: [lineOf(payer, 2)] });
    await op(id, "start", { startMeter: meter + 3, startMeterPhoto: PHOTO, at: ago(50) });
    await op(id, "stuck/start", { at: ago(40) });
    await op(id, "stuck/stop", { stuckReason: "Tree roots", at: ago(25) });
    await patch(`/bookings/${id}/stuck`, { stuckPaidBy: "FARMER" });
    await op(id, "end", { endMeter: meter + 5, acresDone: 2, photoUrl: PHOTO, at: ago(20) });
    const body = { confirmMethod: "OTP", otp: await codeFor(payer.farmer.id) };
    const twice = await Promise.all([1, 2].map(() => op(id, "confirm", body)));
    secondBill = twice[0];
    same([secondBill.stuckMinutes, secondBill.billQty, secondBill.amount], [15, 2, 2 * rate], "full 2 hours");
    same(rowsOf(await khata(payer.farmer.id), secondBill.booking.job.id), [`CHARGE ${2 * rate}`], "khata");
    return `15 stuck minutes, all 2 h billed: Rs ${secondBill.amount}, one CHARGE`;
  });

  await step("a diesel fill is logged against machine and job; a leak above 20% is flagged", [18], async () => {
    const jobId = bill.booking.job.id;
    const litresFor = (hours: number) => Math.round(hours * tractor1.expectedLitresPerHour * 100) / 100;
    const fair = await fill({ jobId, litres: 16, amount: 1500, at: ago(55) });
    same([fair.expectedLitres, fair.flagged], [litresFor(3), false], "16 litres for 3 hours");
    const leak = await fill({ jobId: secondBill.booking.job.id, litres: 14, amount: 1316 });
    same([leak.expectedLitres, leak.flagged], [litresFor(2), true], "14 litres for 2 hours");
    const rows = await get(`/diesel?machineId=${tractor1.id}`);
    const row = rows.find((r: Json) => r.id === fair.id);
    same([row.jobId, row.machineName, row.operatorName, row.litres], [jobId, tractor1.name, gautham.name, 16], "log");
    same(rows.find((r: Json) => r.id === leak.id).flagged, true, "flag in the log");
    await get("/diesel/leaks");
    return `16 l for ${litresFor(3)} expected is fine; 14 l for ${litresFor(2)} expected is flagged`;
  });

  // ------------------------------------------------------------------
  scene("4. Whitefly in August");

  const { tools } = await get("/tools");
  const [tool, spare] = tools.filter((t: Json) => t.type === "SPRAYER" && t.status === "IN_STORE");
  const borrower = take({});
  /** A refused check-out would leave its photo in the uploads folder, so it sends a path instead. */
  const checkout = (toolId: string, farmerId: string, status = 201, outPhoto = status === 201 ? PHOTO : "/uploads/refused.jpg") =>
    post("/tools/rentals", { toolId, farmerId, days: 3, outCondition: "Good, battery full", outPhoto }, status);
  /** A real rental can only be late after days of waiting, so its dates are moved in the test database. */
  const makeLate = async (id: string, days: number) => {
    const { outAt, dueAt } = await db.toolRental.findUniqueOrThrow({ where: { id } });
    const back = (days + 3.5) * DAY;
    await db.toolRental.update({
      where: { id }, data: { outAt: new Date(outAt.getTime() - back), dueAt: new Date(dueAt.getTime() - back) },
    });
  };
  let rental: Json;

  await step("check-out with condition and photo: Rs 1,000 deposit, 3 days x Rs 300", [19, 20], async () => {
    await post("/tools/rentals", { toolId: tool.id, farmerId: borrower.farmer.id, days: 3 }, 400);
    const before = (await khata(borrower.farmer.id)).balance;
    rental = await checkout(tool.id, borrower.farmer.id);
    const after = await khata(borrower.farmer.id);
    same([rental.outCondition, rental.deposit, rental.rent], ["Good, battery full", 1000, 900], "rental");
    same(rowsOf(after, rental.id).sort(), ["CHARGE 900", "DEPOSIT 1000"], "khata");
    same(after.balance - before, 900, "the deposit is not part of the dues");
    await checkout(tool.id, take({}).farmer.id, 409);
    return `${tool.code}: deposit 1000, rent 900; the same tool cannot go out twice`;
  });

  await step("who has which tool, and who is late", [21], async () => {
    const { tools: list, rentals } = await get("/tools");
    same(list.find((t: Json) => t.id === tool.id).status, "OUT", "status");
    const open = rentals.find((r: Json) => r.id === rental.id);
    same([open.toolCode, open.farmerName, open.farmerPhone], [tool.code, borrower.farmer.name, borrower.farmer.phone], "who has it");
    must(!(await get("/tools/overdue")).some((r: Json) => r.id === rental.id), "late on the first day");
    await makeLate(rental.id, 3);
    const late = (await get("/tools/overdue")).find((r: Json) => r.id === rental.id);
    same([late?.lateDays, late?.farmerName], [3, borrower.farmer.name], "overdue list");
    const { alerts } = await get("/dashboard/today");
    must(alerts.some((a: Json) => a.kind === "TOOL_OVERDUE" && a.id === rental.id), "no alert on the manager's board");
    same(await post("/tools/overdue/remind", { rentalIds: [rental.id] }, 200), { sent: 1, skipped: 0 }, "reminder");
    return `${tool.code} is with ${open.farmerName}, 3 days late, alert and reminder sent`;
  });

  await step("a farmer with an overdue tool gets no other tool", [21, 19], async () => {
    const { error } = await checkout(spare.id, borrower.farmer.id, 409);
    must(error.includes(tool.code), `the reason does not name the tool: ${error}`);
    return error;
  });

  await step("back 3 days late with Rs 400 damage: late fee 900, refund 600", [19, 20], async () => {
    const back = await post(`/tools/rentals/${rental.id}/return`, { inCondition: "Tank cracked", inPhoto: PHOTO, damage: 400 }, 200);
    same(back, { days: 3, lateDays: 3, rent: 900, lateFee: 900, damage: 400, refund: 600, extraDamage: 0 }, "return");
    same(rowsOf(await khata(borrower.farmer.id), rental.id).sort(),
      ["CHARGE 900", "DAMAGE 400", "DEPOSIT 1000", "LATE_FEE 900", "REFUND 600"], "khata");
    same((await get("/tools")).tools.find((t: Json) => t.id === tool.id).status, "DAMAGED", "tool");
    const saved = await db.toolRental.findUniqueOrThrow({ where: { id: rental.id } });
    same([saved.outCondition, saved.inCondition], ["Good, battery full", "Tank cracked"], "conditions");
    return "rent 900 + late 900 owed; 400 kept and 600 returned from the deposit";
  });

  await step("damage above the deposit: no refund, the rest is charged", [20], async () => {
    const next = await checkout(spare.id, borrower.farmer.id);
    const back = await post(`/tools/rentals/${next.id}/return`, { inCondition: "Broken", damage: 1400 }, 200);
    same([back.lateFee, back.refund, back.extraDamage], [0, 0, 400], "return");
    same(rowsOf(await khata(borrower.farmer.id), next.id).sort(), ["CHARGE 400", "CHARGE 900", "DAMAGE 1000", "DEPOSIT 1000"], "khata");
    return "1000 kept, 400 charged; the farmer could rent again after returning the late tool";
  });

  // ------------------------------------------------------------------
  scene("5. Wheat harvest in March");

  const parts: Json[] = await get("/parts");
  const belt = parts.find((p) => p.name.includes("belt"));
  const filter = parts.find((p) => p.name === "Air filter");
  await step("the harvester is 80 hours over its service; the mechanic services it", [22], async () => {
    const due = async () => (await get("/maintenance/due", "MECHANIC")).find((m: Json) => m.machineId === harvester1.id);
    const before = await due();
    same([before.hoursSinceService, before.overdueHours, before.level], [330, 80, "RED"], "due");
    const serviced = await post(`/machines/${harvester1.id}/service`, { notes: "Full service", parts: [{ partId: filter.id, qty: 1 }] }, 200, "MECHANIC");
    same([serviced.status, serviced.lastServiceAtHours], ["AVAILABLE", before.hoursSinceService + harvester1.lastServiceAtHours], "machine");
    same([(await due()).overdueHours, (await due()).level], [0, "GREEN"], "due afterwards");
    same((await get("/parts")).find((p: Json) => p.id === filter.id).stock, filter.stock - 1, "air filters left");
    return "RED at 330 of 250 h, GREEN after the service, 1 air filter used";
  });

  await step("missing spare parts show up before the season", [22], async () => {
    const low = await get("/parts?lowStock=true", "MECHANIC");
    must(low.some((p: Json) => p.id === belt.id), "the belt is not in the low stock list");
    const list = await get("/parts/preseason?machineType=HARVESTER", "MECHANIC");
    const row = list.find((r: Json) => r.part.id === belt.id);
    same([row.part.stock, row.need, row.short], [0, belt.minStock, belt.minStock], "belt");
    return `${belt.name}: 0 in stock, ${row.short} short`;
  });

  const harvests: Json[] = [];
  const request = { machineId: harvester2.id, partId: belt.id };
  let preview: Json;
  await step("breakdown preview: shows what would move and saves nothing", [23], async () => {
    for (const clock of ["08:00", "14:00"]) {
      const body = { lines: [lineOf(take({ crop: ["WHEAT"] }))], machineType: "HARVESTER", machineId: harvester2.id, start: at(28, clock) };
      harvests.push((await book(body)).bookings[0]);
    }
    preview = await get(`/op/breakdown/preview?machineId=${harvester2.id}&partId=${belt.id}`, "OPERATOR");
    same(preview.affectedTokens, harvests.map((b) => b.token), "affected tokens");
    same([preview.inStock, preview.mechanicName], [false, "Dhananjay"], "part and mechanic");
    same((await machine(harvester2.id)).status, "AVAILABLE", "harvester after the preview");
    for (const b of harvests) same((await get(`/bookings/${b.id}`)).machineId, harvester2.id, `#${b.token} after the preview`);
    return `#${preview.affectedTokens.join(", #")} would move to ${preview.moves[0]?.newMachineName}; belt not in stock`;
  });

  let breakdownId: string;
  await step("the breakdown reaches the mechanic, and the waiting farmers move and are told", [23], async () => {
    const { breakdownId: id, ...report } = await post("/op/breakdown", { ...request, description: "Belt snapped mid-field", photoUrl: PHOTO }, 201, "OPERATOR");
    breakdownId = id;
    same(report, preview, "what happened and the preview");
    same((await machine(harvester2.id)).status, "BROKEN", "harvester");
    for (const b of harvests) {
      const now = await get(`/bookings/${b.id}`);
      same([now.machineId, now.status], [harvester1.id, "CONFIRMED"], `#${b.token}`);
      const [text] = await messages(b.farmerId, "BREAKDOWN_NEW_TIME");
      must(text && HINDI.test(text.textHi) && text.textHi.includes(`#${b.token}`), `#${b.token} was not told in Hindi`);
    }
    const alerts = await get("/breakdowns?status=OPEN", "MECHANIC");
    const alert = alerts.find((b: Json) => b.id === id);
    same([alert?.machineName, alert?.partName, alert?.reportedByName], [harvester2.name, belt.name, gautham.name], "mechanic's alert");
    return `${harvests.length} bookings moved to ${harvester1.name} with Hindi messages; the mechanic sees "${alert.description}"`;
  });

  await step("the repair needs the part; then the harvester is AVAILABLE again", [23, 22], async () => {
    const url = `/breakdowns/${breakdownId}`;
    await patch(url, { repairStarted: true }, 200, "MECHANIC");
    same((await machine(harvester2.id)).status, "SERVICE", "during the repair");
    await patch(url, { status: "FIXED" }, 409, "MECHANIC");
    await post(`/parts/${belt.id}/adjust`, { delta: 2 }, 200, "MECHANIC");
    same((await patch(url, { status: "FIXED" }, 200, "MECHANIC")).status, "FIXED", "breakdown");
    same((await machine(harvester2.id)).status, "AVAILABLE", "after the repair");
    same((await get("/parts")).find((p: Json) => p.id === belt.id).stock, 1, "belts left");
    return "409 without a belt; with one: FIXED, AVAILABLE, 1 belt used";
  });

  const wheat = take({ crop: ["WHEAT"] });
  let harvestBill: Json;
  await step("a wheat harvest suggests a straw reaper and warns about stubble", [24], async () => {
    const { bookings: [b] } = await book({
      lines: [lineOf(wheat)], machineType: "HARVESTER", machineId: harvester2.id, operatorId: gautham.id, start: jobStart,
    });
    const hours = (await machine(harvester2.id)).engineHours;
    const acresDone = wheat.field.acres;
    await op(b.id, "start", { startMeter: hours, startMeterPhoto: PHOTO, at: ago(15) });
    await op(b.id, "end", { endMeter: hours + 1, acresDone, photoUrl: PHOTO, at: ago(5) });
    harvestBill = await op(b.id, "confirm", { confirmMethod: "OTP", otp: await codeFor(wheat.farmer.id) });
    same(harvestBill.amount, Math.round(acresDone * b.rate), "acres x rate");
    const [text] = await messages(wheat.farmer.id, "STUBBLE_WARNING");
    must(text && HINDI.test(text.textHi), "no stubble message");
    const idea = (await get("/reaper/suggestions")).find((s: Json) => s.suggestedFromJobId === harvestBill.booking.job.id);
    same([idea?.machineType, idea?.status, idea?.estQty], ["STRAW_REAPER", "REQUESTED", acresDone], "suggestion");
    const booked = await patch(`/bookings/${idea.id}`, { status: "CONFIRMED", start: at(30, "09:00") });
    must(booked.status === "CONFIRMED" && booked.machineName && booked.tractorName && booked.operatorName, "the suggestion has no full team");
    made.push(booked);
    return `${acresDone} acres x Rs ${b.rate} = Rs ${harvestBill.amount}; reaper #${booked.token} booked with ${booked.machineName} + ${booked.tractorName}`;
  });

  // ------------------------------------------------------------------
  scene("6. The owner after the wheat is sold");

  await step("one bill per farmer: jobs with hours or acres, and no GST", [25], async () => {
    const hourly = await khata(customer.farmer.id);
    const line = hourly.jobs.find((j: Json) => j.token === job.token && j.machineName === tractor1.name && j.qty === 2.5);
    same([line?.unit, line?.rate, line?.amount, line?.stuckMinutes], ["HOUR", job.rate, bill.amount, 30], "hour line");
    const acres = (await khata(wheat.farmer.id)).jobs.find((j: Json) => j.amount === harvestBill.amount);
    same([acres?.unit, acres?.qty], ["ACRE", wheat.field.acres], "acre line");
    same(hourly.total - hourly.paid, hourly.balance, "total less paid");
    same(hourly.entries.at(-1).running, hourly.balance, "running balance");
    must(/GST not applicable/i.test(hourly.gstNote), `GST line: ${hourly.gstNote}`);
    return `2.5 h x Rs ${line.rate} = Rs ${line.amount}; "${hourly.gstNote}"`;
  });

  await step("reminders until it is paid", [25], async () => {
    const id = customer.farmer.id;
    const listed = async () => (await get("/khata/reminders")).some((r: Json) => r.farmerId === id);
    must(await listed(), "a farmer who owes money is not in the reminder list");
    same(await post("/khata/reminders", { farmerIds: [id] }, 200), { sent: 1, skipped: 0 }, "first");
    same(await post("/khata/reminders", { farmerIds: [id] }, 200), { sent: 0, skipped: 1 }, "again on the same day");
    const [text] = await messages(id, "PAYMENT_REMINDER");
    must(text && HINDI.test(text.textHi) && text.textHi.includes("/bill/"), "no Hindi reminder with the bill link");
    return text.textHi;
  });

  await step("cash, UPI and after the mandi sale; never more than is owed", [26, 25], async () => {
    const id = customer.farmer.id;
    const pay = (body: object, status = 201) => post(`/khata/${id}/payments`, body, status);
    const { balance, entries } = await khata(id);
    const { details } = await pay({ method: "CASH", amount: balance + 1 }, 400);
    same(details, { amount: "too_much", balance }, "too much");
    same((await khata(id)).entries.length, entries.length, "khata after the refusal");
    same((await pay({ method: "CASH", amount: 500 })).balance, balance - 500, "after cash");
    same((await pay({ method: "UPI", amount: 400 })).balance, balance - 900, "after UPI");
    await pay({ method: "AFTER_MANDI" }, 400);
    const expectedMandiDate = at(45, "05:30");
    same(await pay({ method: "AFTER_MANDI", expectedMandiDate }), { entry: null, balance: balance - 900 }, "promise");
    const promised = await khata(id);
    same([promised.entries.length, promised.balance], [entries.length + 2, balance - 900], "rows and balance after the promise");
    const charge = promised.entries.find((e: Json) => e.refId === bill.booking.job.id);
    same([charge.method, charge.dueDate], ["AFTER_MANDI", expectedMandiDate], "charge");
    same((await pay({ method: "UPI", amount: balance - 900 })).balance, 0, "after paying the rest");
    must(!(await get("/khata/reminders")).some((r: Json) => r.farmerId === id), "still reminded after paying everything");
    return `Rs ${balance + 1} refused; 500 cash + 400 UPI, the promise only moved the due date, then paid in full and no more reminders`;
  });

  await step("the operator is paid for the meter hours", [27], async () => {
    const mine = await get("/op/pay", "OPERATOR");
    const worked = 3 + 2 + 1;
    same(Math.round((mine.totalHours - payBefore.totalHours) * 100) / 100, worked, "hours of this run");
    same(mine.amount, Math.round(mine.totalHours * hourlyPay), "amount");
    const row = (await get("/payroll/week")).find((r: Json) => r.operatorId === gautham.id);
    same([row.hours, row.amount, row.paid], [mine.totalHours, mine.amount, false], "payroll");
    await post(`/payroll/${gautham.id}/pay`, {}, 204);
    await post(`/payroll/${gautham.id}/pay`, {}, 409);
    const { items: [saved] } = await get(`/payroll?operatorId=${gautham.id}`);
    same([saved.amount, !!saved.paidAt], [mine.amount, true], "saved payment");
    return `${mine.totalHours} h x Rs ${hourlyPay} = Rs ${mine.amount}, paid once`;
  });

  await step("EMIs and the 40% subsidy", [27], async () => {
    const [loan] = await get("/finance/loans", "OWNER");
    const paid = await post(`/finance/loans/${loan.machineId}/pay`, undefined, 200, "OWNER");
    same(paid.paidMonths, loan.paidMonths + 1, "paid months");
    must(paid.nextDue > loan.nextDue, "the next due date did not move");
    for (const claim of await get("/finance/subsidies", "OWNER")) same(claim.amount, claim.purchasePrice * 0.4, `claim for ${claim.machineName}`);
    const claim = await post("/finance/subsidies", { machineId: harvester1.id, scheme: "SMAM", appliedAt: ago(0) }, 201, "OWNER");
    same([claim.amount, claim.status], [harvester1.purchasePrice * 0.4, "APPLIED"], "new claim");
    const url = `/finance/subsidies/${claim.id}`;
    await patch(url, { status: "RECEIVED" }, 409, "OWNER");
    for (const status of ["APPROVED", "RECEIVED"]) same((await patch(url, { status }, 200, "OWNER")).status, status, "claim");
    return `${loan.machineName}: ${paid.paidMonths} of ${paid.months} EMIs paid; subsidy Rs ${claim.amount} from applied to received`;
  });

  await step("owner dashboard: income, cost, busy %, dues and payment split", [28], async () => {
    for (const period of ["today", "week", "season"]) {
      const d = await dashboard(period);
      same([d.period, d.profit], [period, d.income - d.cost], `${period}: profit`);
      same(d.split.cash + d.split.upi + d.split.credit, d.income, `${period}: split`);
      same(sum(d.duesByVillage.map((v: Json) => v.amount)), d.outstanding, `${period}: dues by village`);
      must(d.machines.length === machines.length, `${period}: ${d.machines.length} machines`);
      must(d.machines.every((m: Json) => m.pct >= 0 && m.pct <= 100), `${period}: busy % out of range`);
    }
    const now = await dashboard("today");
    const change = (id: string) => {
      const [a, b] = [todayBefore, now].map((d) => d.machines.find((m: Json) => m.machineId === id));
      return [b.income - a.income, b.cost - a.cost, b.pct > 0];
    };
    same(change(tractor1.id), [bill.amount + secondBill.amount, sum(fuel.map((f) => f.amount)) + 5 * hourlyPay, true], `${tractor1.name} today`);
    same(change(harvester2.id), [harvestBill.amount, hourlyPay, true], `${harvester2.name} today`);
    const owed = sum((await get("/khata")).map((f: Json) => Math.max(0, f.balance)));
    same(now.outstanding, owed, "dues and the khata");
    const t = now.machines.find((m: Json) => m.machineId === tractor1.id);
    return `today: income Rs ${now.income}, cost Rs ${now.cost}; ${t.name} Rs ${t.income} / Rs ${t.cost}, ${t.pct}% busy; Rs ${owed} owed in ${now.duesByVillage.length} villages`;
  });

  await step("lost demand: a farmer turned away counts for the owner", [28, 1], async () => {
    const row = async () => (await get("/dashboard/lost-demand", "OWNER")).find((r: Json) => r.type === "HARVESTER");
    const before = await row();
    const lost = await post("/requests", { source: "CALL", phone: "6912345678", machineType: "HARVESTER" });
    await patch(`/requests/${lost.id}`, { status: "CLOSED", closedReason: "No harvester free this week", lostDemand: true, machineType: "HARVESTER" });
    const after = await row();
    same(after.farmers, before.farmers + 1, "farmers");
    same(after.amount, after.farmers * after.avgJobValue, "amount");
    return `${after.farmers} x Rs ${after.avgJobValue} = Rs ${after.amount}; payback ${after.paybackDays ?? after.paybackNote}`;
  });

  // The only check that reads the frontend's source: no API can show whether the screen has the button.
  await step("the owner can share the numbers", [28], async () => {
    const file = path.join(ROOT, "../frontend/src/pages/owner/Dashboard.tsx");
    const css = path.join(ROOT, "../frontend/src/index.css");
    must(existsSync(file), "frontend/src/pages/owner/Dashboard.tsx not found");
    const page = readFileSync(file, "utf8");
    must(/window\.print\(/.test(page), "No Share as PDF: the owner dashboard never calls window.print()");
    must(/@media print/.test(readFileSync(css, "utf8")), "No print CSS: Share as PDF would print the sidebar and buttons");
    must(/wa\.me\/\?text=/.test(page) && /encodeURIComponent/.test(page), "No Share on WhatsApp: no wa.me link with an encoded summary");
    must(/period/.test(page) && /duesByVillage/.test(page), "The share does not follow the chosen period or leaves out dues by village");
    // The WhatsApp summary is built from the same numbers this run checked above
    const d = await dashboard("week");
    must(d.duesByVillage.length > 0 && d.machines.length > 0, "nothing to summarise for the week");
    return "Share as PDF (A4 print) and Share on WhatsApp (period summary) on the owner dashboard";
  }, "Dhananjay");

  // ------------------------------------------------------------------
  scene("7. Security, and checks over everything above");

  await step("no token or a wrong one: 401", [], async () => {
    for (const url of ["/farmers", "/bookings", "/khata", "/dashboard/owner", "/op/jobs", "/messages"]) {
      await expectStatus(401, call("PUBLIC", "GET", url), `GET ${url} without a token`);
      await expectStatus(401, send("GET", url, undefined, `${tokens.OWNER}x`), `GET ${url} with a changed token`);
    }
    await post("/auth/login", { phone: LOGINS.OWNER, password: "wrong" }, 401, "PUBLIC");
    return "6 routes, and a wrong password";
  });

  await step("wrong role: 403", [], async () => {
    for (const url of ["/farmers", "/khata", "/dashboard/owner", "/payroll/week"]) await expectStatus(403, call("OPERATOR", "GET", url), `operator on ${url}`);
    await post("/rain", { districtId: indore, mm: 10 }, 403, "OPERATOR");
    for (const url of ["/dashboard/owner", "/finance/loans"]) await expectStatus(403, call("MANAGER", "GET", url), `manager on ${url}`);
    const foreign = (await get(`/bookings/${first.id}`));
    await expectStatus(403, call("OPERATOR", "GET", `/op/jobs/${foreign.id}`), "another operator's job");
    return "operator on manager routes, manager on owner routes, another operator's job";
  });

  await step("bad input: 400 that names the field", [], async () => {
    const villageId = villageIn(indore).id;
    for (const phone of ["12345", "5912345678", "98930111222"]) {
      const { details } = await post("/farmers", { name: "Test", phone, villageId }, 400);
      must(details.phone, `phone ${phone}: the field is not named`);
    }
    const field = { farmerId: caller.id, name: "Zero", villageId, districtId: indore, enteredUnit: "ACRE", crop: "WHEAT" };
    must((await post("/fields", { ...field, enteredValue: 0 }, 400)).details.enteredValue, "0 acres: the field is not named");
    await post("/bookings", { lines: [{ ...lineOf(farm), estQty: 0 }], machineType: "SEED_DRILL", start: at(27, "09:00") }, 400);
    return "bad phones, 0 acres, 0 quantity (end meter <= start is in scene 3)";
  });

  await step("the farmer's bill and passbook open without a login", [25, 10], async () => {
    const { farmer } = await khata(wheat.farmer.id);
    const open = await get(`/public/bill/${farmer.billToken}`, "PUBLIC");
    same([open.farmer.name, open.balance], [farmer.name, (await khata(farmer.id)).balance], "bill");
    same(Object.keys(open.farmer).sort(), ["name", "phone", "villageName"], "farmer on the public bill");
    const book = await get(`/public/passbook/${farmer.passbookToken}`, "PUBLIC");
    same([book.farmer.phone, book.balance], [farmer.phone, open.balance], "passbook");
    must(book.jobs.some((j: Json) => j.tokenPosition > 0), "no place in the queue");
    for (const url of ["/public/bill/nope", "/public/passbook/nope"]) await expectStatus(404, call("PUBLIC", "GET", url), url);
    return `${farmer.name}: balance Rs ${open.balance}, ${book.jobs.length} bookings with their place in the queue`;
  });

  await step("every booking of this run has a Hindi message with its token", [4], async () => {
    for (const { farmerId, token } of made) {
      const found = (await messages(farmerId)).some(
        (m) => ["BOOKING_CONFIRMED", "RAIN_WAITING", "TOKEN_ISSUED"].includes(m.event) && HINDI.test(m.textHi) && m.textHi.includes(`#${token}।`),
      );
      must(found, `booking #${token} has no Hindi confirmation`);
    }
    const { items: all } = await get("/messages?limit=200");
    const broken = all.find((m: Json) => /[{}]|undefined|null/.test(m.textHi + m.textEn) || !HINDI.test(m.textHi));
    must(!broken, `unfinished message: ${broken?.textHi}`);
    return `${made.length} bookings checked, ${all.length} messages without a gap`;
  });

  await step("no machine, tractor or operator is in two places, travel included", [14, 9], async () => {
    const { items: all } = await get(`/bookings?from=${dateOf(at(0, "12:00"))}&to=${dateOf(at(60, "12:00"))}&limit=1000`);
    const active = all.filter((b: Json) => ["CONFIRMED", "IN_PROGRESS"].includes(b.status));
    const trips = new Map<string, Promise<number>>();
    const travel = (a: string, b: string) => {
      const key = `${a}&${b}`;
      if (!trips.has(key)) trips.set(key, a === b ? Promise.resolve(0) : minutesBetween(a, b));
      return trips.get(key)!;
    };
    const users = new Map<string, Json[]>();
    for (const b of active) for (const id of [b.machineId, b.tractorId, b.operatorId]) if (id) users.set(id, [...(users.get(id) ?? []), b]);
    let pairs = 0;
    for (const jobs of users.values()) {
      jobs.sort((a, b) => a.start.localeCompare(b.start));
      for (let i = 1; i < jobs.length; i++, pairs++) {
        const [a, b] = [jobs[i - 1], jobs[i]];
        must(plus(a.end, await travel(a.villageId, b.villageId)) <= b.start, `#${a.token} and #${b.token} (${b.machineName}) overlap`);
      }
    }
    return `${active.length} bookings, ${pairs} pairs checked one by one`;
  });
}

// ---------- Report ----------

function report() {
  const failed = results.filter((r) => r.problem);
  console.log("\n=== The 28 brief requirements\n");
  const rows = REQUIREMENTS.map(([text, owner], i) => {
    const steps = results.filter((r) => r.reqs.includes(i + 1));
    const bad = steps.filter((r) => r.problem);
    const owners = new Set(bad.map((r) => r.owner ?? owner));
    const wrong = steps.length ? bad.map((r) => r.problem!.split("\n")[0]).join(" | ") : "no step tests this";
    return [String(i + 1), text, steps.length && !bad.length ? "PASS" : "FAIL", bad.length ? [...owners].join(", ") : owner, wrong || "-"];
  });
  const table = [["#", "Requirement", "Result", "Owner", "What's wrong"], ...rows];
  const widths = [0, 1, 2, 3].map((c) => Math.max(...table.map((row) => row[c].length)));
  for (const row of table) console.log(row.map((cell, c) => cell.padEnd(widths[c] ?? 0)).join("  "));
  console.log(`\nSteps: ${results.length - failed.length} passed, ${failed.length} failed. ` +
    `Requirements: ${rows.filter((r) => r[2] === "PASS").length} of ${rows.length} passed.`);
  return failed.length;
}

async function main() {
  if (demoDatabase === DB_NAME) throw new Error(`DATABASE_URL already points to ${DB_NAME}. Run this with the normal .env.`);
  // The jobs of scene 3 happened up to 3 hours ago and must still be today, in this week.
  if (new Date(Date.now() + IST).getUTCHours() < 4) throw new Error("Run this after 4:00 in the morning, Indian time.");

  if (await healthy()) throw new Error(`Something already answers on port ${PORT}. Stop it first.`);
  const before = await writesTo(demoDatabase);
  console.log(`Setting up ${DB_NAME}: migrate and seed...`);
  await freshDatabase();
  const server = await startServer();
  console.log(`API on port ${PORT}, database ${DB_NAME}`);
  try {
    await year();
  } catch (error) {
    // Only for what runs between the steps, such as a missing row in the seed.
    results.push({ name: "the run itself", reqs: [], problem: String(error) });
    console.error("\nThe run stopped early:", error);
  } finally {
    await stopServer(server);
    await removeUploads();
    await db.$disconnect();
  }
  const failed = report();
  console.log(`Test server stopped. Rows written in ${demoDatabase} by anyone during the run: ${(await writesTo(demoDatabase)) - before}.`);
  process.exitCode = failed ? 1 : 0;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
