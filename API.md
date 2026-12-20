# Dharti Agri Rentals: API contract

This is the only API contract. It follows [schema.prisma](backend/prisma/schema.prisma) and replaces `frontend/API_CONTRACT.md`. It is frozen: changes go through Athul.

- **Dhananjay:** start with [Changes from frontend/API_CONTRACT.md](#changes-from-frontendapi_contractmd).
- **Gautham:** your endpoints are in [Gautham](#gautham). Read [Ledger rules](#ledger-rules) and [Server helpers](#server-helpers) first.
- **Devika:** use the [demo users](#demo-users), [Message events](#message-events) and [Seed notes](#seed-notes).

## Demo users

Password for all four: `demo123`

| Role | Name | Phone |
|---|---|---|
| OWNER | Devika | 9000000001 |
| MANAGER | Athul | 9000000002 |
| OPERATOR | Gautham | 9000000003 |
| MECHANIC | Dhananjay | 9000000004 |

## Conventions

- Base URL `http://localhost:4000`. Every route is under `/api`. JSON in, JSON out.
- **Auth:** `Authorization: Bearer <token>`. "Staff" below means OWNER or MANAGER. "Any role" means any logged-in staff user. "Farmer" means a farmer's own token, from the [farmer app](#farmer-app). "Public" needs no token.
- **Errors:** always `{ "error": "message", "details": {} }`.

  | Code | Meaning |
  |---|---|
  | 400 | Invalid input. `details` has one message per field: `{ "phone": "Must be 10 digits starting 6-9" }` |
  | 401 | No token, or it has expired |
  | 403 | Your role is not allowed. Also every staff route for a farmer's token |
  | 404 | Not found |
  | 409 | Conflict: clash, duplicate, or not allowed in the current state |
  | 423 | Only POST /op/jobs/:id/confirm: too many wrong codes |
  | 429 | Only the [farmer app](#farmer-app) codes: too many wrong codes, or a new one asked too soon |

  Any endpoint with input can return 400. Any endpoint that isn't public can return 401 and 403. The **Errors** line lists only what is specific to that endpoint.
- **Booking clash:** `409` with `details.clash`, see [Clash](#clash).
- **Lists** marked *Paged* accept `?search=&page=&limit=` (defaults: page 1, limit 50) and return `{ "items": [], "total": 0 }`. Other lists return a plain array.
- **Ids** are strings (cuid). The examples use short ones such as `"far_shivram"`.
- **Money** is whole rupees (integer). **Acres, hours, litres and mm** are JSON numbers with up to 2 decimals.
- **Times** are ISO strings in UTC. A `date` filter such as `2026-06-20` means that day in IST.
- **Photos:** send a data URL (`data:image/jpeg;base64,...`) or a `/uploads/...` path. The response always has a `/uploads/...` path. The job steps also take `multipart/form-data` with a file in the same field. A request body can be up to 15 MB.
- **Phone:** 10 digits starting with 6-9.
- **Optional fields** are marked `?`. Empty values come back as `null`.

### Enums

| Enum | Values |
|---|---|
| Role | OWNER, MANAGER, OPERATOR, MECHANIC |
| Language | hi, en |
| AreaUnit | BIGHA, ACRE |
| Crop | SOYBEAN, WHEAT, OTHER |
| Season | KHARIF, RABI |
| Unit | HOUR, ACRE, DAY (bookings use HOUR or ACRE) |
| MachineType | TRACTOR_ROTAVATOR, TRACTOR, SEED_DRILL, HARVESTER, STRAW_REAPER (TRACTOR = tractor only, by the hour, on a TRACTOR_ROTAVATOR machine) |
| MachineStatus | AVAILABLE, BUSY, BROKEN, SERVICE |
| RequestSource | CALL, MISSED_CALL, WHATSAPP_VOICE, WALK_IN, SARPANCH, WEB |
| RequestStatus | NEW, CALLED_BACK, BOOKED, CLOSED |
| BookingStatus | REQUESTED, WAITING_RAIN, CONFIRMED, IN_PROGRESS, DONE, CANCELLED |
| ConfirmMethod | OTP, ON_SCREEN |
| StuckPaidBy | FARMER, DHARTI |
| LedgerKind | CHARGE, PAYMENT, DEPOSIT, REFUND, DAMAGE, LATE_FEE |
| PaymentMethod | CASH, UPI, AFTER_MANDI |
| ToolType | SPRAYER, PUMP |
| ToolStatus | IN_STORE, OUT, DAMAGED |
| BreakdownStatus | OPEN, FIXED |
| MessageChannel | WHATSAPP, SMS |
| MessageStatus | QUEUED, SENT, FAILED |
| SubsidyStatus | APPLIED, APPROVED, RECEIVED |

### Business rules

- **Season of a booking:** from its start date in India: June to October is KHARIF, the rest is RABI. Without a start date it comes from the crop: SOYBEAN is KHARIF, WHEAT is RABI, OTHER goes by today's date.
- **End of a booking:** `end` if sent, otherwise from `estQty`. HOUR bookings: that many hours. ACRE bookings: SEED_DRILL 2, HARVESTER 2.5 and STRAW_REAPER 3 acres an hour.
- **Working hours** for suggested times (`nextFree`, groups): 6:00 to 19:00 IST. A manager may still choose a start outside them.
- **Tokens** count up per machine type and season. They never restart, not even in a new year.
- **Rates:** the farmer's group rate if there is one, otherwise the RateCard for that machine type and season. Small tools are a fixed Rs 300 a day with a Rs 1,000 deposit.
- **Tractor:** SEED_DRILL and STRAW_REAPER bookings also need a tractor.
- **Rain:** a SOYBEAN + SEED_DRILL booking stays WAITING_RAIN, with a token and no time, until its field's district has 100 mm since 1 June.
- **Stuck time:** only matters for HOUR jobs. FARMER pays: the full meter hours are billed. DHARTI pays: stuck time is taken off the bill. DHARTI is the default until someone decides.

### Ledger rules

`LedgerEntry.amount` is always positive. `kind` decides what it does:

| Kind | Effect on balance | Used for |
|---|---|---|
| CHARGE | + | Job, tool rent, tool damage above Rs 1,000 |
| LATE_FEE | + | Late tool days x Rs 300 |
| PAYMENT | - | CASH or UPI received |
| DEPOSIT | 0 | Rs 1,000 taken at tool checkout |
| DAMAGE | 0 | Part of the deposit kept for damage, at most Rs 1,000 |
| REFUND | 0 | Rest of the deposit given back |

So **balance = CHARGE + LATE_FEE - PAYMENT**, and for each returned tool DEPOSIT = DAMAGE + REFUND. The balance is never stored. `refType` is `Job` or `ToolRental`.

A job charge is due 30 days after the farmer confirms the work. Tool rent, late fees and extra damage are due 30 days after they are charged. Payments clear the oldest charge first.

AFTER_MANDI is a promise, not money: it adds no row, and sets `method` and `dueDate` on the open charges. When the money arrives, record it as CASH or UPI.

### Message events

Templates are in `backend/src/messages/templates.ts`. These are the only placeholders each event receives. `{farmerName}` is filled in automatically, except in MISSED_CALL_ACK and FARMER_CODE, where the number may be unknown.

| Event | Placeholders besides {farmerName} |
|---|---|
| BOOKING_CONFIRMED | {machine} {date} {time} {token} |
| TOKEN_ISSUED | {machine} {token} |
| MISSED_CALL_ACK | {token} |
| RAIN_WAITING | {machine} {token} |
| SEED_DRILL_CONFIRMED | {date} {time} {token} |
| RAIN_DELAY | {machine} {date} {time} {token} |
| BREAKDOWN_NEW_TIME | {machine} {date} {time} {token} |
| OPERATOR_ON_WAY | {operatorName} {machine} {token} |
| JOB_OTP | {otp} |
| BILL_READY | {amount} {link} |
| PAYMENT_RECEIVED | {amount} {balance} |
| PAYMENT_REMINDER | {amount} {link} |
| TOOL_DUE_TOMORROW | {tool} {date} |
| TOOL_OVERDUE | {tool} {days} |
| DEPOSIT_REFUND | {tool} {amount} |
| STUBBLE_WARNING | none |
| FARMER_CODE | {otp} |

### Server helpers

| Import | Use |
|---|---|
| `middleware/auth` | `requireAuth` sets `req.user` (`{ id, role, name }`); `requireRole("OWNER")` goes after it; `requireStaff` does both for OWNER and MANAGER |
| `middleware/validate` | `validate({ body, query, params })` with zod schemas |
| `lib/errors` | `throw new HttpError(409, "message", { field: "reason" })` |
| `lib/prisma` | `prisma`, and the type `Db` for an optional `tx` |
| `services/messageService` | `create(farmerId, event, vars, tx?)` saves a message. Pass `{ phone }` instead of the id when the number may be unknown |
| `services/ledgerService` | `charge(input, tx?)` (due in 30 days if no `dueDate` is sent), `payment(input, tx?)`, `balance(farmerId, tx?)`, `balances(farmerIds, tx?)` for lists |
| `services/pricingService` | `getRate(machineType, season, groupId?, tx?)`, `seasonFor(at?)` from a date, `cropSeason(crop)` without one |
| `services/bookingView` | `bookingInclude` and `toBooking(row)` build the `Booking` shape |
| `services/photoService` | `storePhoto(photo)` saves a data URL and returns the `/uploads/...` path. Check the input with `photo` from `lib/schemas` |
| `lib/schemas`, `lib/time` | zod pieces (`phone`, `id`, `time`, `photo`, `paging`); `istDay(at?)`, `istDate("2026-06-20")` |
| `messages/format` | `machineLabel[type]`, `dateText(at)` and `timeText(at)` for {machine}, {date} and {time}, `rupees(amount)`, `billLink(token)`. A value can be `{ hi, en }` when the two languages differ |
| `services/strawReaperService` | `onHarvestDone(job, tx?)` |

- Write full paths in your router: `ledgerRouter.get("/khata", requireAuth, ...)`.
- Add `requireAuth` to each route. Never use `router.use(requireAuth)`: all routers share `/api`, so it would lock the public pages.
- Put fixed paths before `:id` paths: `/khata/reminders` before `/khata/:farmerId`, `/parts/preseason` before `/parts/:id`.
- Return Prisma Decimals as they are. They are sent as numbers.

### Seed notes

- `Farmer.reliabilityScore` starts at 60 by default.
- `Message.phone` is required: use the farmer's phone.
- Give every EMI of one loan the same `lender` and `principal`.
- `passbookToken` and `billToken` are generated automatically.
- Create charges and payments with `ledgerService` where you can: it sets due dates, reminders and the reliability score. For older rows written directly, set `dueDate` and `createdAt`, and add one Reminder per farmer who owes, with `nextDate` = the due date of the oldest open charge.
- Add one RateCard per machine type and season: 4 types x 2 seasons = 8 rows.
- VillageDistance needs a row for each direction.
- Soybean needs 100 mm since 1 June, so date the Indore readings (64 mm in total) after that.

## Shared shapes

Responses below refer to these by name.

### Farmer

`balance` and `villageName` are computed.

```json
{
  "id": "far_shivram", "name": "Shivram Patel", "phone": "9893011122",
  "villageId": "vil_sanwer", "villageName": "Sanwer", "groupId": "grp_sanwer", "language": "hi",
  "reliabilityScore": 75, "reliabilityReason": "3 payments on time",
  "passbookToken": "0b9f6c1e-6f0e-4a53-9c1f-2f6c7b1d8e10", "billToken": "5d2c7a90-1b7e-4c55-8a53-0c8f3e9a7b21",
  "createdAt": "2026-06-01T05:30:00.000Z", "balance": 2550
}
```

### Field

`cropName` is the farmer's own crop name when `crop` is OTHER, otherwise `null`.

```json
{
  "id": "fld_shivram_1", "farmerId": "far_shivram", "name": "Nadi wala khet", "villageId": "vil_sanwer", "districtId": "dis_indore",
  "acres": 3, "enteredValue": 12, "enteredUnit": "BIGHA", "crop": "SOYBEAN", "cropName": null, "createdAt": "2026-06-01T05:32:00.000Z"
}
```

### Group

```json
{
  "id": "grp_sanwer", "name": "Sanwer Kisan Samuh", "leaderFarmerId": "far_shivram", "leaderName": "Shivram Patel",
  "memberIds": ["far_shivram", "far_geeta"], "rates": { "SEED_DRILL": 850, "HARVESTER": 1900 }
}
```

### Machine

```json
{
  "id": "mac_tractor1", "name": "Tractor 1", "type": "TRACTOR_ROTAVATOR", "regNo": "MP09 AB 4521", "engineHours": 1240.5,
  "serviceIntervalHours": 250, "lastServiceAtHours": 1050, "expectedLitresPerHour": 4.5, "status": "AVAILABLE",
  "purchasePrice": 850000, "createdAt": "2026-01-10T06:00:00.000Z"
}
```

### Booking

Names and phone are joined. `job` is `null` until the operator starts. The OTP is never returned.

```json
{
  "id": "bkg_104", "token": 104, "season": "KHARIF", "farmerId": "far_shivram", "fieldId": "fld_shivram_1", "groupId": null,
  "crop": "SOYBEAN", "machineType": "SEED_DRILL", "machineId": "mac_drill1", "tractorId": "mac_tractor1", "operatorId": "usr_gautham",
  "start": "2026-06-20T00:30:00.000Z", "end": "2026-06-20T02:00:00.000Z", "travelMinutesBefore": 25,
  "unit": "ACRE", "rate": 900, "estQty": 3, "status": "DONE",
  "priceOverrideReason": null, "queueOverrideReason": null, "suggestedFromJobId": null,
  "createdBy": "usr_athul", "createdAt": "2026-06-12T06:10:00.000Z",
  "farmerName": "Shivram Patel", "farmerPhone": "9893011122", "villageId": "vil_sanwer", "villageName": "Sanwer",
  "fieldName": "Nadi wala khet", "fieldAcres": 3,
  "machineName": "Seed Drill 1", "tractorName": "Tractor 1", "operatorName": "Gautham",
  "job": {
    "id": "job_104", "bookingId": "bkg_104",
    "startMeter": 1240.5, "startMeterPhoto": "/uploads/104-start.jpg", "startedAt": "2026-06-20T00:35:00.000Z",
    "endMeter": 1243, "endMeterPhoto": "/uploads/104-end.jpg", "endedAt": "2026-06-20T03:05:00.000Z",
    "acresDone": 3, "photoUrl": "/uploads/104-field.jpg",
    "otpAttempts": 1, "confirmMethod": "OTP", "confirmedByName": null, "confirmedAt": "2026-06-20T03:08:00.000Z",
    "stuckStartedAt": null, "stuckMinutes": 20, "stuckReason": "Wet black soil", "stuckPaidBy": "DHARTI",
    "createdAt": "2026-06-20T00:35:00.000Z"
  }
}
```

### Clash

`what` says what is in the way:

| `what` | `name` | `token`, `start`, `end` |
|---|---|---|
| `machine`, `tractor`, `operator` | the one that is taken | of the other booking |
| `leave` | the operator | `token` is `null`; start and end of the leave |
| `status` | a machine or tractor that is BROKEN or in SERVICE | all `null` |

Travel between villages counts as busy time. `nextFree` is the earliest start in the next 7 days where the whole job fits, with the machine, tractor and operator you sent. It is `null` if there is none, so choose another machine or operator.

```json
{
  "error": "Tractor 1 is already booked",
  "details": {
    "clash": {
      "token": 101, "what": "tractor", "name": "Tractor 1",
      "start": "2026-06-20T00:30:00.000Z", "end": "2026-06-20T03:30:00.000Z", "nextFree": "2026-06-20T04:00:00.000Z"
    }
  }
}
```

### LedgerEntry

`signedAmount` is the effect on the balance: positive means the farmer owes more, negative means paid, 0 means deposit money. `bookingToken` and `photos` are joined for job lines.

```json
{
  "id": "led_1", "farmerId": "far_shivram", "kind": "CHARGE", "amount": 2700, "signedAmount": 2700, "method": null,
  "refType": "Job", "refId": "job_104", "dueDate": "2026-07-20T00:00:00.000Z", "note": "Seed Drill 1, 3 acres x Rs 900",
  "createdAt": "2026-06-20T03:08:00.000Z", "bookingToken": 104, "photos": ["/uploads/104-start.jpg", "/uploads/104-field.jpg"]
}
```

### Message

`farmerId` and `farmerName` are `null` when the number is not a known farmer. `phone` is always set.

```json
{
  "id": "msg_1", "farmerId": "far_shivram", "farmerName": "Shivram Patel", "phone": "9893011122",
  "event": "BOOKING_CONFIRMED", "channel": "WHATSAPP", "status": "SENT",
  "textHi": "राम राम Shivram Patel जी, आपका सीड ड्रिल 20/6 को सुबह 6:00 बजे आएगा। टोकन #104। - धरती",
  "textEn": "Ram Ram Shivram Patel ji, your seed drill will come on 20/6 at 6:00 AM. Token #104. - Dharti",
  "createdAt": "2026-06-12T06:10:00.000Z"
}
```

---

# Athul

## Auth

File: `auth.ts`

#### POST /api/auth/login
- **Auth:** Public
- **Request:** `{ "phone": "9000000002", "password": "demo123" }`
- **Response 200:**
```json
{ "token": "eyJhbGciOiJIUzI1NiJ9...", "user": { "id": "usr_athul", "name": "Athul", "role": "MANAGER", "phone": "9000000002" } }
```
- **Errors:** 401 `Invalid phone or password`, the same for both. The token lasts 8 hours.

#### GET /api/auth/me
- **Auth:** Any role
- **Response 200:** `{ "id": "usr_athul", "name": "Athul", "role": "MANAGER", "phone": "9000000002" }`
- **Errors:** 401 if the user no longer exists

#### GET /api/users
- **Auth:** Staff
- **Request:** `?role=OPERATOR` (optional)
- **Response 200:** `[{ "id": "usr_gautham", "name": "Gautham", "role": "OPERATOR", "phone": "9000000003", "hourlyPay": 120 }]`

#### POST /api/users
There is no public sign-up for staff. Farmers sign up in the [farmer app](#farmer-app).
- **Auth:** OWNER. Can create MANAGER, OPERATOR and MECHANIC.
- **Request:** `{ "name": "Raju Verma", "phone": "9000000005", "role": "OPERATOR", "password": "demo123", "hourlyPay": 120 }` (`hourlyPay` is optional, default 0)
- **Response 201:** `{ "id": "usr_raju", "name": "Raju Verma", "role": "OPERATOR", "phone": "9000000005", "hourlyPay": 120 }`. No token: the new user logs in on their own.
- **Errors:** 403 not the owner, or `role` is OWNER (there is only one); 409 `details.phone` already registered

#### GET /api/operators
- **Auth:** Any role
- **Response 200:** `[{ "id": "usr_gautham", "name": "Gautham", "phone": "9000000003", "onLeaveToday": false }]`

## Farmer app

File: `farmerApp.ts`. For `/kisan` and the sign-up on the home page. A farmer's token has role FARMER and lasts 30 days. It works only here: staff routes answer 403, and a staff token gets 401 here. Every answer is about the farmer in the token.

#### POST /api/farmer/otp
- **Auth:** Public. A 4-digit code for a phone, to log in or sign up. The phone may be new.
- **Request:** `{ "phone": "9893011122" }`
- **Response 200:** `{ "sent": false, "minutes": 10, "demoCode": "4821", "textHi": "राम राम, धरती ऐप के लिए आपका कोड 4821 है। ..." }`. It works once, for 10 minutes and 3 tries, and replaces the last one. No real SMS is sent: it is saved as a FARMER_CODE message. `demoCode` and `textHi` are for showing it on screen, and are left out when `NODE_ENV=production`. With `SMS_PROVIDER` set in .env (`smsgate`, `fast2sms` or `twilio`, see .env.example) the code goes out as a real SMS and the answer is `{ "sent": true, "minutes": 10 }` with no code. If that SMS fails, outside production the answer is the demo one plus `smsError`; in production it is a 429.
- **Errors:** 429 asked again within 30 seconds

#### POST /api/farmer/register
- **Auth:** Public. Creates a farmer, never staff.
- **Request:** `{ "name": "Geeta Bai Solanki", "phone": "9893011124", "code": "4821", "villageId": "vil_depalpur", "password": "secret1", "acres": 4, "crop": "OTHER", "cropName": "Sugarcane" }` (`cropName` only for OTHER; password 6 to 72 characters; no other fields)
- **Response 201:** `{ "token": "eyJhbGciOiJIUzI1NiJ9...", "farmer": { "id": "far_geeta", "name": "Geeta Bai Solanki", "phone": "9893011124" }, "hasPassword": true }`
  - A new farmer also gets a first field, "My field", with the acres and crop.
  - A phone the office added before gets the password. The farmer keeps the name, village, fields, bookings and khata the office has. The field is added only if there was none.
- **Errors:** 400 code missing, wrong or expired (`details.code`), or unknown village; 409 the phone already has a password; 429 too many tries

#### POST /api/farmer/login
- **Auth:** Public
- **Request:** `{ "phone": "9893011122", "password": "demo123" }`
- **Response 200:** same as register
- **Errors:** 401 `Wrong phone or password`, the same for an unknown phone, a farmer without a password and a wrong password

#### POST /api/farmer/login/otp
- **Auth:** Public
- **Request:** `{ "phone": "9893011122", "code": "4821" }`
- **Response 200:** same as register. With `hasPassword: false`, ask for a password next.
- **Errors:** 401 wrong or expired code; 404 right code, but nobody is registered with the phone; 429 too many tries

#### POST /api/farmer/password
- **Auth:** Farmer
- **Request:** `{ "password": "secret1" }`
- **Response 200:** `{ "ok": true }`

#### GET /api/farmer/villages
- **Auth:** Public. For the sign-up form.
- **Response 200:** `[{ "id": "vil_sanwer", "name": "Sanwer" }]`

#### GET /api/farmer/me
- **Auth:** Farmer
- **Response 200:** (`fields` are `Field` plus `villageName`)
```json
{
  "id": "far_shivram", "name": "Shivram Patel", "phone": "9893011122", "language": "hi",
  "passbookToken": "0b9f6c1e-6f0e-4a53-9c1f-2f6c7b1d8e10", "billToken": "5d2c7a90-1b7e-4c55-8a53-0c8f3e9a7b21",
  "hasPassword": true, "balance": 2550,
  "photo": null, "address": "Ward 4, near the Hanuman temple, Sanwer", "aadhaarLast4": "2346", "createdAt": "2026-06-01T05:30:00.000Z",
  "village": { "id": "vil_sanwer", "name": "Sanwer" }, "group": { "id": "grp_sanwer", "name": "Sanwer Kisan Samuh" },
  "fields": [{
    "id": "fld_shivram_1", "farmerId": "far_shivram", "name": "Nadi wala khet", "villageId": "vil_sanwer", "districtId": "dis_indore",
    "acres": 3, "enteredValue": 12, "enteredUnit": "BIGHA", "crop": "SOYBEAN", "cropName": null, "createdAt": "2026-06-01T05:32:00.000Z",
    "villageName": "Sanwer"
  }]
}
```

`photo`, `address` and `aadhaarLast4` are only in this answer: staff lists, the bill and the passbook never send them.

#### PATCH /api/farmer/profile
- **Auth:** Farmer
- **Request:** any of `{ "name": "Shivram Patel", "photo": "data:image/jpeg;base64,...", "address": "Ward 4, Sanwer", "aadhaar": "2341 2341 2346" }`. `photo` is a jpg, png or webp data URL up to 400 KB. `null` takes a photo, address or Aadhaar off.
- **Response 200:** same as GET /api/farmer/me
- **Errors:** 400 not a valid Aadhaar number (12 digits, the first 2-9, a Verhoeff check digit). The whole number is never saved: only `aadhaarLast4`

#### POST /api/farmer/fields
- **Auth:** Farmer
- **Request:** `{ "name": "Nadi wala khet", "value": 12, "unit": "BIGHA", "crop": "OTHER", "cropName": "Sugarcane", "villageId": "vil_sanwer" }` (`villageId` defaults to the farmer's village; or send `"newVillage": "Ratanpur"` for a village not in the list, which is added in the farmer's district; bigha turn into acres with the district's `bighaToAcre`)
- **Response 201:** same as GET /api/farmer/me
- **Errors:** 400 `cropName` missing for OTHER; 409 already 20 fields

#### PATCH /api/farmer/fields/:id
- **Auth:** Farmer
- **Request:** same as POST /api/farmer/fields
- **Response 200:** same as GET /api/farmer/me
- **Errors:** 404 not the farmer's own field

#### DELETE /api/farmer/fields/:id
- **Auth:** Farmer
- **Response 200:** same as GET /api/farmer/me
- **Errors:** 404 not the farmer's own field; 409 the last field, or a field with bookings (it stays for the bills)

#### GET /api/farmer/usage
- **Auth:** Farmer
- **Response 200:** when each machine and tool was taken and given back, and the minutes used. A job or loan that is still running counts up to now. The last 100 of each, newest first.
```json
{
  "memberSince": "2026-06-01T05:30:00.000Z", "machineMinutes": 95, "toolMinutes": 2880,
  "machines": [{
    "bookingId": "bkg_1", "token": 41, "machineType": "HARVESTER", "machineName": "Combine Harvester 1", "fieldName": "Nadi wala khet",
    "takenAt": "2026-03-18T00:35:00.000Z", "returnedAt": "2026-03-18T02:10:00.000Z", "minutes": 95, "stuckMinutes": 0, "running": false
  }],
  "tools": [{
    "id": "trn_1", "toolCode": "SPR-01", "toolType": "SPRAYER", "days": 2,
    "takenAt": "2026-03-10T03:00:00.000Z", "dueAt": "2026-03-12T03:00:00.000Z", "returnedAt": "2026-03-12T03:00:00.000Z",
    "minutes": 2880, "running": false, "late": false
  }]
}
```

#### GET /api/farmer/quote
- **Auth:** Farmer
- **Request:** `?machineType=HARVESTER&fieldId=fld_shivram_1&date=2026-03-18` (`date` is optional: look from 6:00 that day; `time=09:30` looks from that IST time instead; `hours=4` is how long an hourly machine is needed, 1 to 12, else one hour an acre)
- **Response 200:** The rate is the one the booking will have. `slot` is the first free time in 7 days. It is `null` when nothing is free (`noSlot` says so) or when the booking waits for rain.
```json
{
  "machineType": "HARVESTER", "fieldId": "fld_shivram_1", "unit": "ACRE", "rate": 2200, "estQty": 3, "total": 6600,
  "groupRate": false, "waitsForRain": false,
  "slot": {
    "start": "2026-03-18T00:30:00.000Z", "end": "2026-03-18T01:42:00.000Z", "travelMinutesBefore": 0,
    "machine": { "id": "mac_harvester1", "name": "Combine Harvester 1" }, "tractor": null,
    "operator": { "id": "usr_gautham", "name": "Gautham" }
  },
  "noSlot": null
}
```
- **Errors:** 404 not the farmer's own field

#### GET /api/farmer/bookings
- **Auth:** Farmer
- **Response 200:** the last 50, newest first: `Booking` plus `tokenPosition` (how many are ahead plus one, `null` when not waiting)

#### POST /api/farmer/bookings
- **Auth:** Farmer
- **Request:** `{ "machineType": "HARVESTER", "fieldId": "fld_shivram_1", "start": "2026-03-18T00:30:00.000Z" }` (`start` is the quote's `slot.start`; leave it out only when the booking waits for rain; optional `"hours": 4` for an hourly machine, as in the quote). The farmer gets a confirmation SMS when an SMS provider is set up; `lang` (`en` or anything else for Hindi) also becomes the farmer's SMS language.
- **Response 201:** same as POST /api/bookings, with the same clash check and messages. Also saved as a WEB request in the inbox, already BOOKED.
- **Errors:** 404 not the farmer's own field; 409 [Clash](#clash), or an open booking for this field and machine exists

#### POST /api/farmer/bookings/:id/cancel
- **Auth:** Farmer
- **Response 200:** `Booking`
- **Errors:** 404 not the farmer's own booking; 409 already started, done or cancelled

#### GET /api/farmer/khata
- **Auth:** Farmer
- **Response 200:** same as [GET /api/public/passbook/:token](#get-apipublicpassbooktoken)

#### GET /api/farmer/bill
- **Auth:** Farmer
- **Response 200:** same as [GET /api/public/bill/:token](#get-apipublicbilltoken)

## Farmers, fields, groups and lookups

File: `farmers.ts`

#### GET /api/farmers
- **Auth:** Staff. *Paged.*
- **Request:** `?search=shiv&villageId=vil_sanwer&page=1&limit=50` (search matches name or phone; `limit` up to 5000)
- **Response 200:** `{ "items": [Farmer], "total": 1 }`

#### GET /api/farmers/by-phone/:phone
- **Auth:** Staff
- **Response 200:** `Farmer`, or `null` when the number is unknown (not a 404)

#### GET /api/farmers/:id
- **Auth:** Staff
- **Response 200:** `Farmer` plus `fields: [Field]`, `bookings: [Booking]` (newest first), `group: Group | null`, `toolRentals: [ToolRental]` (open ones) and `messages: [Message]` (last 20)
- **Errors:** 404

#### POST /api/farmers
- **Auth:** Staff
- **Request:** `{ "name": "Geeta Bai Solanki", "phone": "9893011124", "villageId": "vil_depalpur", "language": "hi", "groupId": null }`
- **Response 201:** `Farmer` (new farmers start with `reliabilityScore` 60)
- **Errors:** 404 village or group; 409 `{ "error": "A farmer with this phone number already exists", "details": { "phone": "duplicate" } }`

#### PATCH /api/farmers/:id
- **Auth:** Staff
- **Request:** any of the POST fields
- **Response 200:** `Farmer`
- **Errors:** 404; 409 duplicate phone, or the farmer leads a group and would leave it

#### POST /api/fields
- **Auth:** Staff
- **Request:** `{ "farmerId": "far_shivram", "name": "Nadi wala khet", "villageId": "vil_sanwer", "districtId": "dis_indore", "enteredValue": 12, "enteredUnit": "BIGHA", "crop": "SOYBEAN" }`
- **Response 201:** `Field`. The server works out `acres`: 12 bigha x 0.25 = 3 acres in Indore.
- **Errors:** 400 `enteredValue` must be above 0, or the village is not in that district; 404 farmer, village or district

#### PATCH /api/fields/:id
- **Auth:** Staff
- **Request:** any of the POST fields except `farmerId`. `acres` is worked out again only when the value, unit or district changes.
- **Response 200:** `Field`
- **Errors:** 400 as above; 404

#### GET /api/groups
- **Auth:** Staff
- **Response 200:** array of `Group`, each with `members: [Farmer]`

#### GET /api/groups/:id/members
- **Auth:** Staff. For booking a whole group at once.
- **Response 200:** `[{ "farmer": Farmer, "fields": [Field] }]`
- **Errors:** 404

#### POST /api/groups
- **Auth:** Staff
- **Request:** `{ "name": "Sanwer Kisan Samuh", "leaderFarmerId": "far_shivram", "memberIds": ["far_shivram", "far_geeta"], "rates": { "SEED_DRILL": 850 } }` (`memberIds` and `rates` are optional; the leader is always a member)
- **Response 201:** `Group`
- **Errors:** 404 a farmer does not exist; 409 a member is already in another group

#### PATCH /api/groups/:id
- **Auth:** Staff
- **Request:** any of the POST fields. `memberIds` and `rates` replace the old ones.
- **Response 200:** `Group`
- **Errors:** 404; 409 a member is already in another group

#### DELETE /api/groups/:id
- **Auth:** Staff
- **Response 204:** no body. The members stay as farmers without a group.
- **Errors:** 404; 409 the group has bookings

#### GET /api/rates/quote
- **Auth:** Staff. Live price on the booking form.
- **Request:** `?farmerId=far_shivram&machineType=SEED_DRILL&estQty=3&date=2026-06-20&crop=SOYBEAN` (`date` sets the season; without it, `crop` does; both optional)
- **Response 200:** `{ "rate": 850, "unit": "ACRE", "source": "GROUP", "season": "KHARIF", "amount": 2550 }` (`source` is `GROUP` or `STANDARD`)
- **Errors:** 404 farmer, or no rate card for that season

#### GET /api/districts
- **Auth:** Any role
- **Response 200:** `[{ "id": "dis_indore", "name": "Indore", "bighaToAcre": 0.25 }]`

#### GET /api/villages
- **Auth:** Any role
- **Request:** `?districtId=dis_indore` (optional)
- **Response 200:** `[{ "id": "vil_sanwer", "name": "Sanwer", "districtId": "dis_indore", "lat": 22.97, "lng": 75.83 }]`

#### GET /api/villages/distance
- **Auth:** Any role
- **Request:** `?from=vil_sanwer&to=vil_depalpur`
- **Response 200:** `{ "fromVillageId": "vil_sanwer", "toVillageId": "vil_depalpur", "km": 38.5, "travelMinutes": 70 }` (0 and 0 for the same village)
- **Errors:** 404

## Requests inbox

File: `farmers.ts`

#### GET /api/requests
- **Auth:** Staff. *Paged*, newest first.
- **Request:** `?status=NEW&source=MISSED_CALL`
- **Response 200:**
```json
{
  "items": [{
    "id": "req_14", "source": "MISSED_CALL", "phone": "9893011122", "farmerId": "far_shivram", "farmerName": "Shivram Patel",
    "token": 14, "note": null, "audioUrl": null, "calledBackAt": null, "status": "NEW", "closedReason": null,
    "lostDemand": false, "machineType": null, "createdAt": "2026-06-18T04:12:00.000Z"
  }],
  "total": 1
}
```

#### POST /api/requests
- **Auth:** Staff
- **Request:** `{ "source": "MISSED_CALL", "phone": "9893011122", "note": "Wants a seed drill", "machineType": "SEED_DRILL", "audioUrl": "/uploads/voice-14.ogg" }` (only `source` and `phone` are required)
- **Response 201:** the request, plus `message`. The farmer is matched by phone. A MISSED_CALL gets a provisional `token`, and `message` is the auto-reply (MISSED_CALL_ACK), a full `Message` to show in the phone mock-up. It is sent and saved for unknown numbers too. For other sources `message` is `null`.

#### PATCH /api/requests/:id
- **Auth:** Staff
- **Request:** `{ "status": "CLOSED", "closedReason": "No seed drill free this week", "lostDemand": true, "machineType": "SEED_DRILL" }`
- **Response 200:** the request. `CALLED_BACK` also sets `calledBackAt`. Send `lostDemand: true` when it is closed because no machine was free.
- **To book a request:** send its id as `requestId` in POST /api/bookings. That sets BOOKED, so BOOKED is not allowed here.
- **Errors:** 400 CLOSED needs `closedReason`; 404; 409 already booked

#### POST /api/uploads
- **Auth:** Any role. For WhatsApp voice notes; photos can also go inside the JSON body.
- **Request:** `multipart/form-data` with one `file`, up to 10 MB: jpg, png or webp, or ogg, mp3, m4a, aac, webm, wav or amr audio
- **Response 201:** `{ "url": "/uploads/voice-14.ogg" }`
- **Errors:** 400 wrong type or too large

## Bookings

File: `bookings.ts`

#### GET /api/bookings
- **Auth:** Staff. *Paged*, by start time. `search` looks at the farmer's name and phone.
- **Request:** `?date=2026-06-20&status=CONFIRMED&machineType=SEED_DRILL&farmerId=far_shivram`, or a range `?from=2026-06-01&to=2026-06-30&limit=1000`. The range includes both days and always adds every WAITING_RAIN booking. `limit` (or `pageSize`) can be up to 1000 here.
- **Response 200:** `{ "items": [Booking], "total": 1 }`

#### GET /api/bookings/:id
- **Auth:** Staff
- **Response 200:** `Booking`
- **Errors:** 404

#### POST /api/bookings
One booking per line. Send several lines for a sarpanch group; they run one after another with travel time between them, and what would end after 19:00 starts at 6:00 the next morning.
- **Auth:** Staff
- **Request:**
```json
{
  "lines": [{ "farmerId": "far_shivram", "fieldId": "fld_shivram_1", "estQty": 3 }],
  "machineType": "SEED_DRILL", "machineId": "mac_drill1", "tractorId": "mac_tractor1", "operatorId": "usr_gautham",
  "start": "2026-06-20T00:30:00.000Z", "groupId": null, "rate": 900, "priceOverrideReason": null, "requestId": "req_14"
}
```
  - `crop` comes from the field, and `unit` and `season` are set by the server.
  - Leave out `machineId`, `tractorId` or `operatorId` and the server picks a free one.
  - `end` is optional, and only for a single line. Without `estQty`, an ACRE booking covers the whole field.
  - With `groupId`, every farmer must be in that group. The rate always comes from the farmer's own group.
  - `rate` is optional. If it differs from the group or standard rate, `priceOverrideReason` is required and goes to the AuditLog.
  - `start: null` is only for soybean seed drill bookings waiting for rain. They are saved as WAITING_RAIN even if a start is sent.
  - `requestId` is optional and marks that request BOOKED. 409 if it already is.
- **Response 201:**
```json
{
  "bookings": [{ "id": "bkg_104", "token": 104, "status": "CONFIRMED" }],
  "messages": [{
    "farmerName": "Shivram Patel", "phone": "9893011122", "token": 104,
    "textHi": "राम राम Shivram Patel जी, आपका सीड ड्रिल 20/6 को सुबह 6:00 बजे आएगा। टोकन #104।",
    "textEn": "Ram Ram Shivram Patel ji, your seed drill will come on 20/6 at 6:00 AM. Token #104."
  }]
}
```
  `bookings` holds full `Booking` objects. In a group, check each `status` to see who got a slot and who is waiting for rain.
- **Errors:** 400 missing start, `estQty` not above 0, or a changed rate without a reason; 404; 409 [Clash](#clash), and then no line is saved

#### POST /api/bookings/bulk
For a whole group. Each line gets its own next free time from `start`, with any free machine and operator. Tokens follow the order of the lines.
- **Auth:** Staff
- **Request:** `{ "groupId": "grp_sanwer", "machineType": "SEED_DRILL", "start": "2026-06-20T00:30:00.000Z", "lines": [{ "farmerId": "far_shivram", "fieldId": "fld_shivram_1", "estQty": 3 }], "rate": 850, "priceOverrideReason": null }` (`groupId`, `estQty` and `rate` are optional, as in POST /api/bookings)
- **Response 201:** `{ "booked": [Booking], "waiting": [Booking], "messages": [] }` (`messages` as in POST /api/bookings). `waiting` has WAITING_RAIN bookings, and REQUESTED ones that found no free time in 7 days.
- **Errors:** 400 and 404 as in POST /api/bookings. There is no clash.

#### POST /api/bookings/check
- **Auth:** Staff. Live check while the form is being filled; saves nothing.
- **Request:** same as POST /api/bookings
- **Response 200:** `null` if everything is free, otherwise the object inside `details.clash` (see [Clash](#clash))

#### GET /api/bookings/next-free
- **Auth:** Staff
- **Request:** `?machineType=SEED_DRILL&from=2026-06-20T00:30:00.000Z&villageId=vil_sanwer&estQty=3`
- **Response 200:**
```json
{
  "start": "2026-06-20T04:00:00.000Z", "end": "2026-06-20T05:30:00.000Z", "travelMinutesBefore": 25,
  "machine": { "id": "mac_drill1", "name": "Seed Drill 1" }, "tractor": { "id": "mac_tractor1", "name": "Tractor 1" },
  "operator": { "id": "usr_gautham", "name": "Gautham" }
}
```
- **Errors:** 404 nothing free in the next 7 days

#### POST /api/bookings/:id/cancel
- **Auth:** Staff. Frees the machine, tractor and operator. The reason goes to the AuditLog.
- **Request:** `{ "reason": "Farmer sold the field" }`
- **Response 200:** `Booking`
- **Errors:** 400 reason missing; 404; 409 already started, done or cancelled

#### PATCH /api/bookings/:id
Move, reassign or confirm. Also used to book a straw reaper suggestion.
- **Auth:** Staff
- **Request:** any of `{ "status": "CONFIRMED", "start": "2026-06-21T00:30:00.000Z", "machineId": "mac_drill2", "tractorId": "mac_tractor2", "operatorId": "usr_raju" }`
  - An id that is left out stays the same; `null` picks a free one. The job keeps its length, and the booking becomes CONFIRMED.
  - The farmer gets BOOKING_CONFIRMED when the time changes.
- **Response 200:** `Booking`
- **Errors:** 400 `status` can only be CONFIRMED here (cancel has its own endpoint, and the operator's job sets IN_PROGRESS and DONE); 404; 409 [Clash](#clash), or the booking has already started, was cancelled, or still waits for rain

#### PATCH /api/bookings/:id/stuck
- **Auth:** Staff. The manager decides who pays for stuck time.
- **Request:** `{ "stuckPaidBy": "FARMER" }`
- **Response 200:** `Booking`
- **Errors:** 404 no job yet; 409 job already confirmed and billed

#### GET /api/machines
- **Auth:** Any role
- **Request:** `?type=SEED_DRILL&status=AVAILABLE`
- **Response 200:** array of `Machine`

## Schedule and operator leave

File: `bookings.ts`

#### GET /api/schedule
- **Auth:** Staff
- **Request:** `?date=2026-06-20&view=machine` (`view` is `machine` or `operator`)
- **Response 200:** (`kind` is `BOOKING`, `TRAVEL`, `LEAVE` or `BREAKDOWN`; `booking` is a full `Booking` for BOOKING blocks, otherwise `null`)
```json
[{
  "id": "mac_tractor1", "name": "Tractor 1",
  "blocks": [
    { "kind": "TRAVEL", "start": "2026-06-20T00:05:00.000Z", "end": "2026-06-20T00:30:00.000Z", "label": "Betma to Sanwer", "booking": null },
    { "kind": "BOOKING", "start": "2026-06-20T00:30:00.000Z", "end": "2026-06-20T02:00:00.000Z", "label": "#104 Shivram Patel", "booking": { "id": "bkg_104" } }
  ]
}]
```

#### GET /api/schedule/free
- **Auth:** Staff. For the "Free now" panel.
- **Request:** `?at=2026-06-20T04:00:00.000Z` (default: now)
- **Response 200:** (`freeUntil` is when the next trip, job or leave starts, `null` if there is none; machines that are BROKEN or in SERVICE are left out)
```json
{
  "machines": [{ "id": "mac_drill2", "name": "Seed Drill 2", "type": "SEED_DRILL", "freeUntil": "2026-06-20T08:30:00.000Z" }],
  "operators": [{ "id": "usr_raju", "name": "Raju Verma", "freeUntil": null }]
}
```

#### GET /api/schedule/optimise
**Not built:** the schedule page works out the order itself and sends it to POST /api/schedule/reorder.
- **Auth:** Staff. A suggestion only; saves nothing.
- **Request:** `?date=2026-06-20`
- **Response 200:**
```json
{
  "beforeMinutes": 370, "afterMinutes": 220,
  "machines": [{
    "machineId": "mac_tractor1", "machineName": "Tractor 1", "beforeMinutes": 370, "afterMinutes": 220,
    "orderedIds": ["bkg_106", "bkg_104", "bkg_105"]
  }]
}
```

#### POST /api/schedule/reorder
- **Auth:** Staff. Call it once per machine to accept a suggestion.
- **Request:** `{ "orderedIds": ["bkg_106", "bkg_104", "bkg_105"] }` (bookings of one machine on one day)
- **Response 204:** no body. The jobs share the same start times in the new order. One starts later only when the job before it, with the drive, is not finished yet. Each keeps its tractor and operator. Farmers whose time changes get BOOKING_CONFIRMED. All of them move or none.
- **Errors:** 400 bookings are from different machines or days, or the day is over; 404; 409 [Clash](#clash), or a booking has already started

#### GET /api/leaves
- **Auth:** Staff
- **Request:** `?from=2026-06-15&to=2026-06-30&operatorId=usr_raju`
- **Response 200:** `[{ "id": "lev_1", "operatorId": "usr_raju", "operatorName": "Raju Verma", "from": "2026-06-20T18:30:00.000Z", "to": "2026-06-23T18:30:00.000Z", "reason": "Own sowing", "createdAt": "2026-06-15T05:00:00.000Z" }]`

#### POST /api/leaves
- **Auth:** Staff
- **Request:** `{ "operatorId": "usr_raju", "from": "2026-06-20T18:30:00.000Z", "to": "2026-06-23T18:30:00.000Z", "reason": "Own sowing" }`
- **Response 201:** the leave, plus `affectedTokens: [108]`, the bookings that now need another operator
- **Errors:** 400 `to` must be after `from`; 404

#### PATCH /api/leaves/:id
- **Auth:** Staff
- **Request:** any of `from`, `to`, `reason`
- **Response 200:** same as POST
- **Errors:** 400; 404

#### DELETE /api/leaves/:id
- **Auth:** Staff
- **Response 204:** no body
- **Errors:** 404

## Queue

File: `queue.ts`. The public board is under [Public pages](#public-pages).

#### POST /api/queue/:id/move
- **Auth:** Staff. `:id` is the booking id.
- **Request:** `{ "direction": "UP", "reason": "Field floods first, agreed with the group" }` (`UP` or `DOWN`)
- **Response 200:** `{ "items": [Booking] }`, the two bookings that swapped tokens. The reason is stored in `queueOverrideReason` and the AuditLog. Waiting bookings swap with waiting ones and CONFIRMED with CONFIRMED. Booked times do not change. Both farmers get TOKEN_ISSUED with their new token.
- **Errors:** 400 reason missing; 404; 409 already first or last, or already started

## Operator phone: jobs

File: `jobs.ts`. `:id` is the **booking** id. Operators can only open their own jobs (403 otherwise). A manager or owner can do every step for them.

**OpJob** is a `Booking` with these extra fields. `photos` is the proof trail, with only the photos that exist.

```json
{
  "id": "bkg_104", "fieldAcres": 3, "fieldEnteredValue": 12, "fieldEnteredUnit": "BIGHA",
  "mapsUrl": "https://www.google.com/maps/search/?api=1&query=22.97,75.83",
  "photos": [
    { "kind": "START_METER", "url": "/uploads/104-start.jpg", "at": "2026-06-20T00:35:00.000Z" },
    { "kind": "END_METER", "url": "/uploads/104-end.jpg", "at": "2026-06-20T03:05:00.000Z" },
    { "kind": "FIELD", "url": "/uploads/104-field.jpg", "at": "2026-06-20T03:05:00.000Z" }
  ]
}
```

**JobBill** is the answer of /end (a preview) and /confirm (the real bill). `warning` is a text when `acres` differs more than 20% from the saved field, otherwise `null`.

```json
{
  "booking": { "id": "bkg_104" }, "hours": 2.5, "acres": 3, "stuckMinutes": 20, "stuckPaidBy": "DHARTI",
  "unit": "ACRE", "rate": 900, "billQty": 3, "amount": 2700, "warning": null
}
```

**Offline mode:** without signal the phone saves the request and sends it later. Every step takes an optional `at`, the time it really happened, which is used instead of the server time. A time in the future counts as now. /start, /end and /confirm can be sent again: they return 200 with the saved job, and nothing is billed twice.

#### GET /api/op/jobs
- **Auth:** OPERATOR
- **Request:** `?date=2026-06-20` (default: today)
- **Response 200:** array of `OpJob`, by start time. Only CONFIRMED and IN_PROGRESS; a job still running from an earlier day is included.

#### GET /api/op/jobs/:id
- **Auth:** OPERATOR, Staff
- **Response 200:** `OpJob`
- **Errors:** 404

#### POST /api/op/jobs/:id/start
Sends the farmer OPERATOR_ON_WAY.
- **Auth:** OPERATOR, Staff
- **Request:** `{ "startMeter": 1240.5, "startMeterPhoto": "data:image/jpeg;base64,...", "at": "2026-06-20T00:35:00.000Z" }` (`at` is optional)
- **Response 200:** `OpJob`, now IN_PROGRESS
- **Errors:** 400 meter is below the last reading of the tractor or machine; 404; 409 booking is not CONFIRMED

#### POST /api/op/jobs/:id/stuck/start
- **Auth:** OPERATOR, Staff
- **Request:** no body, or `{ "at": "2026-06-20T01:10:00.000Z" }`
- **Response 200:** `OpJob` with `job.stuckStartedAt` set. Run the timer from it.
- **Errors:** 409 not in progress, already ended, or already stuck

#### POST /api/op/jobs/:id/stuck/stop
- **Auth:** OPERATOR, Staff
- **Request:** `{ "stuckReason": "Wet black soil", "stuckPaidBy": "DHARTI", "at": "2026-06-20T01:30:00.000Z" }` (`stuckPaidBy` and `at` are optional; `stuckPaidBy` counts for all stuck time of the job)
- **Response 200:** `OpJob`. The minutes are added to `job.stuckMinutes`.
- **Errors:** 400 reason missing; 409 not stuck

#### POST /api/op/jobs/:id/end
Saves the readings and sends the farmer a 4-digit OTP. Calling it again with other readings before the farmer confirms corrects them and sends a new OTP; with the same readings nothing changes.
- **Auth:** OPERATOR, Staff
- **Request:** `{ "endMeter": 1243, "endMeterPhoto": "data:image/jpeg;base64,...", "acresDone": 3, "photoUrl": "data:image/jpeg;base64,...", "at": "2026-06-20T02:05:00.000Z" }` (`endMeterPhoto` and `at` are optional)
- **Response 200:** `JobBill`, a preview
- **Errors:** 400 `endMeter` must be above `startMeter`, `acresDone` above 0; 409 not in progress, or still stuck

#### POST /api/op/jobs/:id/confirm
Adds the CHARGE, updates engine hours, marks the booking DONE, sends BILL_READY and, for a harvester, suggests a straw reaper. All of it or nothing.
- **Auth:** OPERATOR, Staff
- **Request:** `{ "confirmMethod": "OTP", "otp": "4821" }`, or without signal `{ "confirmMethod": "ON_SCREEN", "confirmedByName": "Shivram Patel", "at": "2026-06-20T02:08:00.000Z" }` (`at` is optional)
- **Response 200:** `JobBill`
- **Errors:** 400 `{ "error": "Wrong code. Ask the farmer to read it again.", "details": { "otp": "wrong", "attemptsLeft": 2 } }`; **423** from the 3rd wrong code on (`details.otp` is `locked`: use ON_SCREEN, also after a corrected /end); 409 job not ended yet

**How the bill is worked out:** HOUR bookings use `endMeter - startMeter`, minus stuck time if DHARTI pays. ACRE bookings use `acresDone`. `amount` = quantity x `rate`, rounded to whole rupees. If that is 0, no CHARGE is added. The meter belongs to the engine: the tractor, or the machine if it has none, gets `endMeter` as its engine hours. The hours of a pulled machine go up by `endMeter - startMeter`.

## Breakdown reporting

File: `jobs.ts`. The mechanic's side is in [Maintenance and parts](#maintenance-and-parts).

#### GET /api/op/breakdown/preview
- **Auth:** OPERATOR, MECHANIC, Staff. Saves nothing.
- **Request:** `?machineId=mac_harvester1&partId=prt_belt` (`partId` is optional)
- **Response 200:** what POST would do now
  - `affectedTokens`: every CONFIRMED booking that is not over yet and uses the machine, also as its tractor, by start time.
  - `moves`: the same time with another machine or tractor if one is free, otherwise the next free time. `newTractorName` is `null` for machines without a tractor.
  - `needsManager`: nothing is free in the next 7 days. The booking stays as it is and the farmer gets no message.
  - `stoppedMidField`: the job that was running on the machine. It is not moved.
  - `part` and `mechanicName` can be `null`.
```json
{
  "part": { "id": "prt_belt", "name": "Harvester drive belt", "machineType": "HARVESTER", "stock": 0, "minStock": 2 },
  "inStock": false, "mechanicName": "Dhananjay", "affectedTokens": [61, 62],
  "moves": [{
    "bookingId": "bkg_61", "token": 61, "farmerName": "Kailash Mandloi", "oldStart": "2026-03-18T01:30:00.000Z",
    "newStart": "2026-03-18T05:30:00.000Z", "newMachineName": "Harvester 2", "newTractorName": null
  }],
  "needsManager": [{ "bookingId": "bkg_62", "token": 62, "farmerName": "Geeta Bai", "start": "2026-03-18T07:30:00.000Z" }],
  "stoppedMidField": [{ "bookingId": "bkg_60", "token": 60, "farmerName": "Shivram Patel" }]
}
```
- **Errors:** 404; 409 machine is already BROKEN

#### POST /api/op/breakdown
- **Auth:** OPERATOR, MECHANIC, Staff
- **Request:** `{ "machineId": "mac_harvester1", "partId": "prt_belt", "description": "Belt snapped mid-field", "photoUrl": "data:image/jpeg;base64,..." }` (`partId` and `photoUrl` are optional)
- **Response 201:** same as the preview, plus `breakdownId`. The machine becomes BROKEN, the breakdown is in GET /api/breakdowns for the mechanic, the bookings are moved and their farmers get BREAKDOWN_NEW_TIME. All of it or nothing.
- **Errors:** 404; 409 machine is already BROKEN

## Rain

File: `rain.ts`

#### GET /api/rain
- **Auth:** Any role
- **Response 200:** `[{ "districtId": "dis_indore", "districtName": "Indore", "mm": 64 }]` (total since 1 June)

#### GET /api/rain/log
- **Auth:** Staff
- **Response 200:** `[{ "id": "rai_4", "districtId": "dis_indore", "date": "2026-06-17T00:00:00.000Z", "mm": 42, "createdAt": "2026-06-17T11:20:00.000Z" }]`, newest first

#### GET /api/rain/waiting
- **Auth:** Staff
- **Response 200:** `[{ "districtId": "dis_indore", "count": 11 }]`

#### POST /api/rain
- **Auth:** Staff
- **Request:** `{ "districtId": "dis_indore", "mm": 38, "date": "2026-06-19" }` (`date` is optional, default today)
- **Response 201:** `{ "total": 102, "crossed": true, "confirmed": [104, 105], "stillWaiting": [108], "bookings": [Booking] }`. `confirmed` and `stillWaiting` are tokens, and `bookings` are the confirmed ones.
  - From 100 mm, waiting bookings are confirmed in token order, from 6:00 the next morning, and the farmers get SEED_DRILL_CONFIRMED. Those without a free time in 7 days are in `stillWaiting`, and the next reading tries them again.
  - `crossed` is `true` only for the reading that passes 100 mm.
- **Errors:** 400 `mm` must be above 0, or `date` is in the future; 404

#### GET /api/rain/preview
- **Auth:** Staff. For the rain simulator; saves nothing.
- **Request:** `?districtId=dis_indore&mm=100` (`mm` is the district **total** to try, not the amount to add)
- **Response 200:** `{ "currentMm": 64, "crossed": true, "bookings": [{ "bookingId": "bkg_104", "token": 104, "farmerName": "Shivram Patel", "villageName": "Sanwer", "start": "2026-06-20T00:30:00.000Z", "machineName": "Seed Drill 1" }], "stillWaiting": [108] }`
- **Errors:** 404

#### GET /api/rain-delay/preview
- **Auth:** Staff. Saves nothing.
- **Request:** `?villageId=vil_sanwer&days=2`
- **Response 200:**
```json
{
  "moves": [{
    "bookingId": "bkg_104", "token": 104, "farmerName": "Shivram Patel",
    "oldStart": "2026-06-20T00:30:00.000Z", "newStart": "2026-06-22T00:30:00.000Z",
    "textHi": "राम राम Shivram Patel जी, बारिश के कारण सीड ड्रिल अब 22/6 को 6:00 बजे आएगा।",
    "textEn": "Ram Ram Shivram Patel ji, because of rain your seed drill will now come on 22/6 at 6:00."
  }],
  "needsManager": [{ "bookingId": "bkg_108", "token": 108, "farmerName": "Geeta Bai", "start": "2026-06-21T00:30:00.000Z" }]
}
```
- **Errors:** 400 `days` must be 1 to 14; 404

#### POST /api/rain-delay
- **Auth:** Staff
- **Request:** `{ "villageId": "vil_sanwer", "days": 2 }`
- **Response 200:** same as the preview, now saved. Moves the village's CONFIRMED bookings that are not over yet. If the new time clashes, the booking goes to its next free slot. Farmers get RAIN_DELAY. Bookings in `needsManager` found nothing free within 7 days of the new time: they keep their old time and get no message.
- **Errors:** 400; 404

---

# Gautham

## Khata, bills and reminders

File: `ledger.ts`

#### GET /api/khata
- **Auth:** Staff
- **Request:** `?villageId=vil_sanwer&search=shiv`
- **Response 200:** array of `Farmer` plus `"oldestUnpaidDays": 34`, `"oldestDueDate": "2026-07-20T00:00:00.000Z"` and `"lastReminderAt": null`, highest balance first. Farmers who owe nothing are in the list too, with 0 days and no due date

#### GET /api/khata/reminders
- **Auth:** Staff
- **Response 200:** `[{ "id": "rem_1", "farmerId": "far_kailash", "farmerName": "Kailash Mandloi", "villageName": "Depalpur", "balance": 10800, "nextDate": "2026-07-27T00:00:00.000Z", "lastSentAt": null, "count": 0, "textHi": "राम राम Kailash Mandloi जी, आपका ₹10800 बाकी है।", "textEn": "Ram Ram Kailash Mandloi ji, Rs 10800 is pending." }]`
- **Note:** everyone who owes money, the next reminder first. `nextDate` is the due date of the oldest open charge, then 7 days after the last reminder, until paid. A payment or an AFTER_MANDI promise updates it.

#### POST /api/khata/reminders
- **Auth:** Staff
- **Request:** `{ "farmerIds": ["far_kailash", "far_geeta"] }`
- **Response 200:** `{ "sent": 1, "skipped": 1 }`. Skips anyone who owes nothing or was reminded in the last 3 days. Sends PAYMENT_REMINDER.
- **Errors:** 404

#### GET /api/khata/:farmerId
- **Auth:** Staff
- **Response 200:** (`farmer` is a full `Farmer`, `entries` are full `LedgerEntry` objects plus `running`, oldest first)
```json
{
  "farmer": { "id": "far_shivram", "name": "Shivram Patel", "villageName": "Sanwer" },
  "entries": [{ "id": "led_1", "kind": "CHARGE", "amount": 2700, "signedAmount": 2700, "running": 2700 }],
  "jobs": [{
    "token": 104, "date": "2026-06-20T03:08:00.000Z", "machineName": "Seed Drill 1", "unit": "ACRE", "qty": 3, "rate": 900, "amount": 2700,
    "stuckMinutes": 20, "stuckPaidBy": "DHARTI"
  }],
  "toolRentals": [{ "id": "ren_1", "toolCode": "SPR-04", "days": 3, "rent": 900, "lateDays": 1, "lateFee": 300, "damage": 0, "refund": 1000 }],
  "total": 3900, "paid": 1350, "balance": 2550,
  "gstNote": "Machine hire - GST not applicable",
  "billToken": "5d2c7a90-1b7e-4c55-8a53-0c8f3e9a7b21", "upiId": "dharti.agri@upi"
}
```
- **Errors:** 404

#### POST /api/khata/:farmerId/payments
- **Auth:** Staff
- **Request:** `{ "amount": 1350, "method": "UPI", "note": "Paid at the office" }`, or a promise `{ "method": "AFTER_MANDI", "expectedMandiDate": "2026-10-25T00:00:00.000Z" }`
- **Response 201:** `{ "entry": LedgerEntry, "balance": 2550 }`. `entry` is `null` for AFTER_MANDI. CASH and UPI send PAYMENT_RECEIVED and update the reliability score.
- **Errors:** 400 amount not above 0, or no `expectedMandiDate`; 400 `{ "error": "More than the ₹2550 owed", "details": { "amount": "too_much", "balance": 2550 } }`; 404

## Small tools

File: `tools.ts`

#### GET /api/tools
- **Auth:** Staff
- **Response 200:** (`rentals` has the open ones; `lateDays` is counted up to now)
```json
{
  "tools": [{ "id": "tol_spr04", "code": "SPR-04", "type": "SPRAYER", "status": "OUT" }],
  "rentals": [{
    "id": "ren_1", "toolId": "tol_spr04", "toolCode": "SPR-04", "farmerId": "far_lakhan", "farmerName": "Lakhan Gurjar", "farmerPhone": "9893011129",
    "days": 3, "outAt": "2026-08-10T04:30:00.000Z", "dueAt": "2026-08-13T04:30:00.000Z", "inAt": null,
    "outCondition": "Good, battery full", "inCondition": null, "outPhoto": "/uploads/spr04-out.jpg", "inPhoto": null,
    "deposit": 1000, "rent": 900, "lateDays": 2, "lateFee": 0, "damage": 0, "refund": null
  }]
}
```

#### POST /api/tools
- **Auth:** Staff
- **Request:** `{ "code": "SPR-05", "type": "SPRAYER" }`
- **Response 201:** `{ "id": "tol_spr05", "code": "SPR-05", "type": "SPRAYER", "status": "IN_STORE" }`
- **Errors:** 409 `details.code` already used

#### GET /api/tools/overdue
- **Auth:** Staff
- **Response 200:** the late rentals in the same shape, most days late first

#### POST /api/tools/overdue/remind
- **Auth:** Staff
- **Request:** `{ "rentalIds": ["ren_1"] }`
- **Response 200:** `{ "sent": 1, "skipped": 0 }`. Sends TOOL_OVERDUE, at most once a day per rental.

#### POST /api/tools/rentals
- **Auth:** Staff
- **Request:** `{ "toolId": "tol_spr04", "farmerId": "far_lakhan", "days": 3, "outCondition": "Good, battery full", "outPhoto": "data:image/jpeg;base64,..." }`
- **Response 201:** the rental. Adds DEPOSIT 1000 and CHARGE `days` x 300.
- **Errors:** 400 condition or photo missing; 404; 409 tool is not IN_STORE, or the farmer has an overdue tool

#### POST /api/tools/rentals/:id/return
- **Auth:** Staff
- **Request:** `{ "inCondition": "Tank cracked", "inPhoto": "data:image/jpeg;base64,...", "damage": 400 }` (`inPhoto` is optional)
- **Response 200:** `{ "days": 3, "lateDays": 3, "rent": 900, "lateFee": 900, "damage": 400, "refund": 600, "extraDamage": 0 }`
  - `lateDays` = whole days after `dueAt`. `refund` = 1000 - damage, never below 0.
  - Adds LATE_FEE, DAMAGE (at most 1000), REFUND, and a CHARGE for `extraDamage`, the part above 1000. Zero amounts add no row.
  - The tool becomes DAMAGED if `damage` is above 0, otherwise IN_STORE. Sends DEPOSIT_REFUND and updates the reliability score.
- **Errors:** 404; 409 already returned

#### PATCH /api/tools/:id
- **Auth:** Staff
- **Request:** `{ "status": "IN_STORE" }` (a repaired tool goes back to the store)
- **Response 200:** the tool
- **Errors:** 404; 409 tool is OUT

**Reliability score:** starts at 60, +5 for each on-time payment or return, -10 for each late one, always 0 to 100. A payment is late when the oldest open charge was past its due date. Save the reason in `reliabilityReason`. It never changes the deposit.

## Maintenance and parts

File: `maintenance.ts`

#### GET /api/machines/:id
- **Auth:** Any role
- **Response 200:** (`machine` is a full `Machine`; `fills` and `breakdowns` have the shapes used in their own sections)
```json
{
  "machine": { "id": "mac_tractor1", "name": "Tractor 1" },
  "services": [{ "id": "srv_1", "machineId": "mac_tractor1", "date": "2026-05-20T06:00:00.000Z", "atHours": 1050, "notes": "Oil and filter", "parts": [{ "partId": "prt_filter", "name": "Oil filter", "qty": 1 }] }],
  "fills": [],
  "breakdowns": []
}
```
- **Errors:** 404

#### POST /api/machines/:id/service
- **Auth:** MECHANIC, Staff
- **Request:** `{ "atHours": 1240.5, "notes": "Oil and filter", "parts": [{ "partId": "prt_filter", "qty": 1 }] }` (all optional; `atHours` defaults to the machine's engine hours and cannot be below the last service)
- **Response 200:** `Machine`, with `lastServiceAtHours` updated and status AVAILABLE
- **Errors:** 404; 409 not enough stock, or an open breakdown

#### GET /api/maintenance/due
- **Auth:** MECHANIC, Staff
- **Response 200:** `[{ "machineId": "mac_harvester1", "name": "Harvester 1", "hoursSinceService": 330, "serviceIntervalHours": 250, "overdueHours": 80, "pct": 132, "level": "RED" }]` (`level`: GREEN below 80%, AMBER from 80%, RED from 100%)

#### GET /api/breakdowns
- **Auth:** MECHANIC, Staff. This is the mechanic's alert list.
- **Request:** `?status=OPEN`
- **Response 200:** (`affectedTokens` are bookings still waiting on this machine)
```json
[{
  "id": "brk_1", "machineId": "mac_harvester1", "machineName": "Harvester 1", "machineStatus": "BROKEN",
  "partId": "prt_belt", "partName": "Harvester drive belt", "partStock": 0, "description": "Belt snapped mid-field", "photoUrl": null,
  "reportedBy": "usr_gautham", "reportedByName": "Gautham", "at": "2026-03-18T04:10:00.000Z",
  "status": "OPEN", "fixedAt": null, "affectedTokens": []
}]
```

#### POST /api/breakdowns
The old path of [POST /api/op/breakdown](#post-apiopbreakdown): same request, answer and effect. Use the new one.

#### PATCH /api/breakdowns/:id
- **Auth:** MECHANIC, Staff
- **Request:** `{ "repairStarted": true }` when work begins, then `{ "status": "FIXED" }`
- **Response 200:** the breakdown
  - `repairStarted` sets the machine to SERVICE. Show "Fixing" when `status` is OPEN and `machineStatus` is SERVICE.
  - `FIXED` sets `fixedAt`, makes the machine AVAILABLE and uses 1 of the part, if there is one.
- **Errors:** 404; 409 part not in stock, or already fixed

#### GET /api/parts
- **Auth:** Any role
- **Request:** `?lowStock=true`
- **Response 200:** `[{ "id": "prt_belt", "name": "Harvester drive belt", "machineType": "HARVESTER", "stock": 0, "minStock": 2, "low": true }]` (`machineType` is `null` when the part fits any machine; `low` means stock <= minStock)

#### GET /api/parts/preseason
- **Auth:** MECHANIC, Staff
- **Request:** `?machineType=HARVESTER` (optional)
- **Response 200:** `[{ "part": { "id": "prt_belt", "name": "Harvester drive belt", "machineType": "HARVESTER", "stock": 0, "minStock": 2, "low": true }, "need": 2, "short": 2 }]` (`need` is `minStock`)

#### POST /api/parts
- **Auth:** MECHANIC, Staff
- **Request:** `{ "name": "Harvester drive belt", "machineType": "HARVESTER", "stock": 4, "minStock": 2 }`
- **Response 201:** the part

#### PATCH /api/parts/:id
- **Auth:** MECHANIC, Staff
- **Request:** any of `name`, `machineType`, `minStock`
- **Response 200:** the part
- **Errors:** 404

#### POST /api/parts/:id/adjust
- **Auth:** MECHANIC, Staff
- **Request:** `{ "delta": -1 }`
- **Response 200:** the part
- **Errors:** 404; 409 stock would go below 0

#### DELETE /api/parts/:id
- **Auth:** MECHANIC, Staff
- **Response 204:** no body
- **Errors:** 404; 409 part has been used in a service or breakdown

#### GET /api/reaper/suggestions
- **Auth:** Staff
- **Response 200:** array of `Booking` with status REQUESTED, `machineType` STRAW_REAPER and `suggestedFromJobId` set. To book one, send PATCH /api/bookings/:id with `status: "CONFIRMED"` and a `start`.

## Diesel

File: `diesel.ts`

#### POST /api/op/diesel
- **Auth:** OPERATOR, Staff
- **Request:** `{ "machineId": "mac_tractor1", "jobId": "job_104", "litres": 32.5, "amount": 3055, "engineHours": 1243, "photoUrl": "data:image/jpeg;base64,...", "at": "2026-06-20T03:20:00.000Z" }` (`jobId`, `engineHours` and `at` are optional; `at` is for a fill saved without signal)
- **Response 201:** `{ "id": "dsl_1", "expectedLitres": 27, "flagged": true }`
  - `expectedLitres` = hours worked since the last fill (from job meter readings) x `expectedLitresPerHour`. `flagged` means more than 20% above that. No hours since the last fill: `expectedLitres` is 0 and nothing is flagged. It is `null` for a machine without an engine.
  - If `engineHours` is above the machine's value, the machine is updated. DieselLog itself does not store it.
- **Errors:** 400 litres or amount not above 0; 404

#### GET /api/diesel
- **Auth:** Staff
- **Request:** `?machineId=mac_tractor1`
- **Response 200:** newest first (`operatorName` comes from the job, so it is `null` without a `jobId`)
```json
[{
  "id": "dsl_1", "machineId": "mac_tractor1", "machineName": "Tractor 1", "jobId": "job_104", "operatorName": "Gautham",
  "at": "2026-06-20T03:20:00.000Z", "litres": 32.5, "amount": 3055, "photoUrl": "/uploads/dsl1.jpg",
  "hoursWorked": 6, "expectedLitres": 27, "flagged": true
}]
```

#### GET /api/diesel/leaks
- **Auth:** Staff
- **Response 200:** `[{ "machineId": "mac_tractor1", "machineName": "Tractor 1", "litres": 96, "hoursWorked": 16, "litresPerHour": 6, "expectedLitresPerHour": 4.5, "overPct": 33 }]`, only machines more than 20% above expected over this season

## Operator pay

File: `payroll.ts`. Hours come from job meter readings. Pay = hours x `hourlyPay`.

#### GET /api/op/pay
- **Auth:** OPERATOR. Your own hours this week.
- **Response 200:** `{ "hourlyPay": 120, "days": [{ "date": "2026-06-20T00:00:00.000Z", "hours": 8.5 }], "totalHours": 8.5, "amount": 1020, "payDay": "2026-06-27T00:00:00.000Z" }` (`days` has only days with work; `payDay` is the Saturday after the week)

#### GET /api/payroll/week
- **Auth:** Staff
- **Request:** `?from=2026-06-15&to=2026-06-21` (default: this week, Monday to Sunday)
- **Response 200:** `[{ "operatorId": "usr_gautham", "name": "Gautham", "hours": 50, "stuckMinutes": 45, "hourlyPay": 120, "amount": 6000, "paid": false, "paidAt": null }]`

#### GET /api/payroll
Saved payments, paid or not, newest first.
- **Auth:** Staff. Takes `page` and `limit`.
- **Request:** `?operatorId=usr_gautham` (optional)
- **Response 200:** (`periodTo` is the moment after the last day)
```json
{
  "items": [{
    "id": "pay_1", "operatorId": "usr_gautham", "operatorName": "Gautham", "periodFrom": "2026-06-14T18:30:00.000Z", "periodTo": "2026-06-21T18:30:00.000Z",
    "hours": 50, "amount": 6000, "paidAt": null, "createdAt": "2026-06-20T06:00:00.000Z"
  }],
  "total": 1
}
```

#### POST /api/payroll/generate
Saves what one operator earned without paying it. Again for the same period: the hours are counted again.
- **Auth:** Staff
- **Request:** `{ "operatorId": "usr_gautham", "from": "2026-06-15", "to": "2026-06-21" }` (dates optional, same default)
- **Response 201:** one item of GET /api/payroll, with `paidAt` null
- **Errors:** 404; 409 already paid for this period, or no hours

#### POST /api/payroll/:operatorId/pay
- **Auth:** Staff
- **Request:** `{ "from": "2026-06-15", "to": "2026-06-21" }` (optional, same default)
- **Response 204:** no body. Saves an OperatorPayment.
- **Errors:** 404; 409 already paid for this period, or no hours

## Loans, subsidy and settings

File: `finance.ts`

#### GET /api/finance/loans
- **Auth:** OWNER
- **Response 200:** one row per machine that has EMIs. `emis[].status` is `PAID`, `DUE` or `OVERDUE`. `coveragePct` is machine income this month / EMI this month, `null` in a month without an EMI. `lender` and `principal` can be `null`.
```json
[{
  "machineId": "mac_tractor7", "machineName": "Tractor 7", "lender": "Mahindra Finance", "principal": 1300000, "emi": 31500, "months": 48, "paidMonths": 9,
  "nextDue": "2026-07-05T00:00:00.000Z", "coveragePct": 142,
  "emis": [{ "id": "emi_10", "dueDate": "2026-07-05T00:00:00.000Z", "amount": 31500, "paidAt": null, "status": "DUE" }]
}]
```

#### POST /api/finance/loans/:machineId/pay
- **Auth:** OWNER. Pays the oldest unpaid EMI of that machine.
- **Request:** no body
- **Response 200:** the updated row
- **Errors:** 404 no EMIs for this machine; 409 all EMIs are paid

#### POST /api/emis
Adds one EMI to a machine's loan.
- **Auth:** OWNER
- **Request:** `{ "machineId": "mac_tractor7", "dueDate": "2026-07-05T00:00:00.000Z", "amount": 31500, "lender": "Mahindra Finance", "principal": 1300000 }` (`lender` and `principal` are optional: they are copied from the machine's last EMI)
- **Response 201:** `{ "id": "emi_10", "machineId": "mac_tractor7", "lender": "Mahindra Finance", "principal": 1300000, "dueDate": "2026-07-05T00:00:00.000Z", "amount": 31500, "paidAt": null, "status": "DUE" }`
- **Errors:** 404

#### GET /api/finance/subsidies
- **Auth:** OWNER
- **Response 200:** `[{ "id": "sub_1", "machineId": "mac_harvester2", "machineName": "Harvester 2", "scheme": "SMAM", "purchasePrice": 2400000, "amount": 960000, "status": "APPLIED", "appliedAt": "2026-04-02T00:00:00.000Z", "approvedAt": null, "receivedAt": null }]`

#### POST /api/finance/subsidies
- **Auth:** OWNER
- **Request:** `{ "machineId": "mac_harvester2", "scheme": "SMAM", "appliedAt": "2026-04-02T00:00:00.000Z" }` (`scheme` is optional)
- **Response 201:** the claim, with `amount` = 40% of the purchase price
- **Errors:** 404; 409 the machine has a claim already, or no purchase price

#### PATCH /api/finance/subsidies/:id
- **Auth:** OWNER
- **Request:** `{ "status": "APPROVED" }`
- **Response 200:** the claim, with `approvedAt` or `receivedAt` set
- **Errors:** 404; 409 must go APPLIED, APPROVED, RECEIVED in that order

#### GET /api/settings
- **Auth:** Staff
- **Response 200:**
```json
{
  "season": "KHARIF",
  "rates": {
    "KHARIF": { "TRACTOR_ROTAVATOR": 1000, "TRACTOR": 800, "SEED_DRILL": 900, "HARVESTER": 2000, "STRAW_REAPER": 900 },
    "RABI": { "TRACTOR_ROTAVATOR": 1000, "TRACTOR": 900, "SEED_DRILL": 900, "HARVESTER": 2000, "STRAW_REAPER": 900 }
  },
  "toolRate": 300, "deposit": 1000, "rainThreshold": 100,
  "bigha": [{ "districtId": "dis_indore", "name": "Indore", "bighaToAcre": 0.25 }]
}
```

#### POST /api/settings
- **Auth:** OWNER
- **Request:** `{ "rates": { ... }, "bigha": [{ "districtId": "dis_indore", "bighaToAcre": 0.25 }] }`
- **Response 200:** same as GET
- **Note:** only `rates` and `bigha` can be saved. Send only what changed if you like. `season` comes from today's date; `toolRate`, `deposit` and `rainThreshold` are fixed. Existing bookings and fields keep their old rate and acres.
- **Errors:** 400 rates and bigha must be above 0; 404 district

## Dashboard and messages

File: `dashboard.ts`

#### GET /api/dashboard/today
- **Auth:** Staff
- **Response 200:** (`unpaidThisWeek` is what is still owed from this week's charges; `jobs` are today's `Booking` objects; alert `kind` is BREAKDOWN, SERVICE_DUE, LOW_STOCK, TOOL_OVERDUE or CALLBACK_LATE, which means a request is not called back within 2 hours)
```json
{
  "bookingsToday": 9, "machinesOut": 6, "toolsOverdue": 4, "unpaidThisWeek": 38400,
  "jobs": [],
  "alerts": [{ "id": "brk_1", "kind": "BREAKDOWN", "text": "Harvester 1: belt snapped mid-field", "at": "2026-03-18T04:10:00.000Z" }]
}
```

#### GET /api/dashboard/owner
- **Auth:** OWNER
- **Request:** `?period=season` (`today`, `week` or `season`; default `season`)
- **Response 200:** (`cost` = diesel + operator pay; parts have no price in the database. `income` is everything charged in the period: jobs, tool rent, late fees and extra damage. `split` says how that income was paid, `credit` is the part still owed. `outstanding`, `duesByVillage` and `topDebtors` are all dues up to now. `days` is always the last 14 days. A job's income and pay belong to the machine, not to the tractor that pulled it. `pct` is booked hours / 13 working hours a day. `lostDemand` is the first row of /dashboard/lost-demand.)
```json
{
  "period": "season", "income": 470200, "cost": 188400, "profit": 281800, "outstanding": 96500,
  "revenueMonth": 214000, "utilisation": 64, "emiThisMonth": 94700,
  "days": [{ "day": "20 Jun", "revenue": 27000, "bookings": 14 }],
  "byType": [{ "type": "SEED_DRILL", "revenue": 128700 }],
  "machines": [{ "machineId": "mac_tractor1", "name": "Tractor 1", "type": "TRACTOR_ROTAVATOR", "income": 86000, "cost": 31200, "pct": 86, "idle": false }],
  "duesByVillage": [{ "villageId": "vil_sanwer", "villageName": "Sanwer", "amount": 24300 }],
  "split": { "cash": 182000, "upi": 191700, "credit": 96500 },
  "lostDemand": { "farmers": 14, "type": "SEED_DRILL", "amount": 37800, "paybackDays": 34, "paybackNote": null },
  "topDebtors": [{ "farmerId": "far_kailash", "name": "Kailash Mandloi", "amount": 10800 }]
}
```

#### GET /api/dashboard/lost-demand
- **Auth:** OWNER
- **Request:** `?period=season`
- **Response 200:** `[{ "type": "SEED_DRILL", "farmers": 14, "avgJobValue": 2700, "amount": 37800, "purchasePrice": 95000, "paybackDays": 34, "paybackNote": null }]`, one row per machine type, most farmers first. `avgJobValue` is over all billed jobs. `paybackDays` = purchase price / (lost income + average profit of one such machine, per day of the period), rounded up. Above 365 days, or when there is no income to pay it back, `paybackDays` is `null` and `paybackNote` is `"won't pay back within a year"`. Without a purchase price both are `null`.

#### GET /api/messages
- **Auth:** Staff. *Paged*, newest first.
- **Request:** `?farmerId=far_shivram&event=BILL_READY&status=FAILED`
- **Response 200:** `{ "items": [Message], "total": 1 }`

#### POST /api/messages/:id/resend
- **Auth:** Staff
- **Request:** no body
- **Response 200:** the same `Message`, with `status` SENT
- **Errors:** 404

---

# Public pages

No token needed. Never return phone numbers of other farmers, staff details or ids that open other records.

#### GET /api/queue
- **File:** `queue.ts` (Athul). Devika's token board at `/queue` reloads this every 10 seconds.
- **Auth:** Public
- **Response 200:**
```json
{
  "updatedAt": "2026-06-20T03:00:00.000Z",
  "rain": [{ "districtName": "Indore", "mm": 64, "threshold": 100 }],
  "queues": [{
    "machineType": "SEED_DRILL",
    "nowServing": [{ "token": 101, "season": "KHARIF", "villageName": "Betma" }],
    "next": [{ "token": 104, "season": "KHARIF", "villageName": "Sanwer", "start": "2026-06-20T04:00:00.000Z" }],
    "waiting": [{ "token": 108, "season": "KHARIF", "villageName": "Depalpur", "reason": "RAIN" }]
  }]
}
```
  `reason` is `RAIN` or `SLOT`. There is one entry per machine type, also when it is empty. `next` has today's and later bookings by time. Each season has its own tokens, so the same number can appear once for KHARIF and once for RABI: show `season` too.

#### GET /api/public/bill/:token
- **File:** `ledger.ts` (Gautham). `:token` is `Farmer.billToken`.
- **Auth:** Public
- **Response 200:** same as GET /api/khata/:farmerId, but `farmer` has only `name`, `phone` and `villageName`
- **Errors:** 404

#### GET /api/public/passbook/:token
- **File:** `ledger.ts` (Gautham). `:token` is `Farmer.passbookToken`. Athul supplies `tokenPosition`.
- **Auth:** Public
- **Response 200:** (`tokenPosition` is how many are ahead plus one, `null` when not waiting; `certificate` is for farmers with a DONE straw reaper job, otherwise `null`)
```json
{
  "farmer": { "name": "Shivram Patel", "phone": "9893011122", "villageName": "Sanwer", "language": "hi" },
  "acres": 3,
  "jobs": [{ "token": 104, "machineType": "SEED_DRILL", "status": "CONFIRMED", "start": "2026-06-20T04:00:00.000Z", "amount": 2700, "tokenPosition": 2 }],
  "payments": [{ "createdAt": "2026-06-25T09:00:00.000Z", "amount": 1350, "method": "UPI" }],
  "balance": 2550, "billToken": "5d2c7a90-1b7e-4c55-8a53-0c8f3e9a7b21",
  "certificate": { "number": "DHR-NS-2026-0005", "acres": 3, "date": "2026-03-21T00:00:00.000Z" }
}
```
- **Errors:** 404

---

# Extras, only if time allows

All Athul, file `bookings.ts`. **None of these are built**, and no screen uses them.

#### GET /api/audit-log
- **Auth:** OWNER. *Paged*, newest first.
- **Response 200:** `{ "items": [{ "id": "aud_1", "userId": "usr_athul", "userName": "Athul", "action": "PRICE_OVERRIDE", "entity": "Booking", "entityId": "bkg_104", "reason": "Match Punjab crew rate", "at": "2026-03-12T06:10:00.000Z" }], "total": 1 }`

#### GET /api/bookings/export.csv
- **Auth:** Staff
- **Request:** same filters as GET /api/bookings
- **Response 200:** a CSV file

#### POST /api/demo/reset
- **Auth:** OWNER. Development only.
- **Request:** no body
- **Response 204:** the database is seeded again
- **Errors:** 404 in production

---

# Changes from frontend/API_CONTRACT.md

For Dhananjay: everything to change in `api.ts`, `extra.ts` and `types.ts`. Anything not listed keeps its path and shape.

### Everywhere
- Every `id` and `...Id` is a **string**, not a number. Remove the `Number(...)` calls around ids.
- Photo fields have the schema names below. Data URLs still work.

### Paths

| Old | New |
|---|---|
| POST /auth/register | Removed, with the public sign-up tab. Staff add users with POST /users, which returns the user and no token |
| POST /op/jobs/:id/stuck `{ minutes, reason }` | POST /op/jobs/:id/stuck/start, then /stuck/stop `{ stuckReason, stuckPaidBy? }` |
| POST /op/jobs/:id/finish | POST /op/jobs/:id/end (readings, sends the OTP), then /op/jobs/:id/confirm (OTP or on screen) |
| POST /finance/loans/:id/pay | POST /finance/loans/:machineId/pay |

### Requests

| Endpoint | Change |
|---|---|
| POST /bookings, /bookings/check | `lines[].qty` is `lines[].estQty`; `unit` is not needed; a changed `rate` needs `priceOverrideReason`; new optional `requestId` |
| PATCH /bookings/:id | `status` can only be CONFIRMED. To cancel, use POST /bookings/:id/cancel `{ reason }`. The Start and Mark done buttons on the queue page must go: the operator's job does that |
| PATCH /requests/:id | Send `requestId` with the booking instead of setting BOOKED before the form opens |
| POST /op/jobs/:id/start | `photo` is `startMeterPhoto`; new required `startMeter` |
| POST /op/diesel | `photo` is `photoUrl`; new optional `jobId` |
| POST /op/breakdown | `note` is `description`; `photo` is `photoUrl` |
| POST /khata/:farmerId/payments | AFTER_MANDI needs `expectedMandiDate` and no `amount` |
| POST /tools/rentals | New required `outCondition` and `outPhoto` |
| POST /tools/rentals/:id/return | `damageNote` is `inCondition` (required); new optional `inPhoto` |
| POST /machines/:id/service | `note` is `notes`; new optional `atHours` and `parts` |
| PATCH /breakdowns/:id | `status: 'FIXING'` is `repairStarted: true` |
| POST /settings | Only `rates` and `bigha` are saved |

### Response fields

| Type | Old | New |
|---|---|---|
| Booking | `startedAt`, `finishedAt`, `startPhoto`, `endPhoto`, `confirmedBy` | `job.startedAt`, `job.endedAt`, `job.startMeterPhoto`, `job.photoUrl`, `job.confirmMethod` |
| Booking | `actualQty` | `job.acresDone`, or `billQty` from /end and /confirm |
| Booking | `stuck[]` | `job.stuckMinutes`, `job.stuckReason`, `job.stuckPaidBy` (one total, not a list) |
| Booking | `machineName` "Seed Drill 1 + Tractor 1" | `machineName` and `tractorName` |
| Clash | `token: number` | `token`, `start` and `end` can be `null` |
| Clash | `what`: machine, tractor, operator | Also `leave` and `status` (BROKEN or in SERVICE) |
| Clash | `nextFree: string` | `null` when nothing is free in 7 days |
| BookingMessage, SentMessage | `text` | `textHi` and `textEn` |
| SentMessage | `at` | `createdAt` |
| SentMessage | `farmerName` always set | `farmerName` is `null` for unknown numbers; show `phone` |
| GET /messages | array | Paged `{ items, total }` |
| LedgerEntry | `date`, `text` | `createdAt`, `note` |
| LedgerEntry | `amount` below 0 for payments | `amount` is always positive; use `signedAmount` for the sign |
| POST /khata/:id/payments | `LedgerEntry` | `{ entry, balance }` |
| SmallTool | `name` | `code` and `type` |
| ToolRental | `returnedAt`, `damageNote`, `toolName` | `inAt`, `inCondition`, `toolCode` |
| ReturnResult | `rentDays` | `days`. Rent is charged at checkout, not at return |
| Part | `forType`, `qty`, `minQty` | `machineType`, `stock`, `minStock`; `'ANY'` is `null` |
| BreakdownReport | `note`, `status: 'FIXING'` | `description`; Fixing = `status` OPEN and `machineStatus` SERVICE |
| BreakdownReport | `reportedBy` (a name) | `reportedByName` |
| ServiceRecord | `at`, `note`, `by` | `date`, `notes`; there is no `by` |
| RainLog | `at`, `by` | `date`; there is no `by` |
| PayRow | `rate` | `hourlyPay` |
| Loan | `id`, `machine` | `machineId`, `machineName` |
| Subsidy | `machine`, `updatedAt` | `machineName`, `appliedAt`, `approvedAt`, `receivedAt` |
| Subsidy | `VERIFIED`, `SANCTIONED` | `APPROVED` |
| Settings | `bigha[].acresPerBigha`, `smsPhone` | `bigha[].bighaToAcre`; there is no `smsPhone` |
| OwnerDash | `lostDemand.acres` | Removed: requests have no acres |
| Passbook | `jobs[].type` | `jobs[].machineType` |

### Who builds it
`/dashboard/today`, `/op/diesel` and `/op/pay` move from Athul to Gautham, because they live in his route files.

---

# Changes

## 19 December 2026: the backend matches the frontend

For Dhananjay. The frontend is already changed where it had to be.

| What | Change |
|---|---|
| [Farmer app](#farmer-app) | Now in this file. The routes existed, but were not written down |
| POST /farmer/register | New required `code` from POST /farmer/otp. A phone the office added gets the password instead of a 409 |
| POST /farmer/otp | Also for phones that are not registered. 10 minutes and 3 tries (was 5 and 5). No real SMS any more: `lib/sms.ts` and `FAST2SMS_API_KEY` are gone. New `textHi`; `demoCode` only outside production |
| POST /farmer/login | One 401 for every failure. It was 404 for an unknown phone, and another text without a password |
| Farmer token | Has `role: "FARMER"`. Staff routes answer 403, not 401 |
| GET /farmer/quote | The rate follows the date of the job, as the bill does. It followed the crop |
| GET /farmer/bookings | New `tokenPosition` |
| GET /farmer/khata, GET /farmer/bill | New |
| POST /schedule/reorder | Built, for "Optimise my day" |
| GET /farmers | `limit` up to 5000. The farmers page and voice booking only got the first 50 |
| GET /queue | The public `/queue` page uses it now. It called GET /bookings, which needs a login |
| POST /op/breakdown | The operator's screen uses it now, and shows the real mechanic and the moved tokens |
| POST /users | Only the OWNER, as the code already did |
| Field | `cropName` |
| Message events | New FARMER_CODE |
| Farmer | New `photo`, `address`, `aadhaarLast4` (only the last 4 digits are kept). Only GET /farmer/me sends them |
| PATCH /farmer/profile, POST/PATCH/DELETE /farmer/fields, GET /farmer/usage | New, for the farmer's profile page |
| POST /farmer/otp | Real SMS again when `SMS_PROVIDER` is set (services/smsGateway.ts: SMSGate, Fast2SMS or Twilio). Without it, the demo code as before |
| All farmer messages | With `SMS_PROVIDER` set, every saved message (booking, token, rain, delays, operator on the way, job code, bill, payment, reminders, tools, stubble) is also sent as a real SMS a moment after it is saved, in the farmer's language (English, else Hindi); the message then shows channel SMS and status SENT or FAILED, and Resend sends it again. Demo-data numbers are never texted. "Return the tool tomorrow" goes out once a day before the due date. |
| Database | Migration `farmer_accounts`: new table `FarmerCode`. Passwords stay in `FarmerLogin` |
