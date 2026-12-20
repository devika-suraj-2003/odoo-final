# Dharti frontend → backend API contract

The frontend calls only these endpoints, all through `src/api/api.ts` and `src/api/extra.ts`.
Base URL: `VITE_API_URL` (if empty: `/api`, forwarded to `http://localhost:4000`). The real API is the default; only `VITE_USE_MOCK=true` in `frontend/.env` switches to demo data.

**Shapes:** every request and response type is in `src/types.ts`. The mock code beside each call in `api.ts` / `extra.ts` shows exactly what the screen expects back, so it can be read as the reference.

**Rules the frontend relies on**
- Auth: `Authorization: Bearer <token>` on every call. `/auth/login` and `/auth/register` return `{ token, user }`.
- Errors: `{ error: string, details?: object }` with 400/401/403/404/409.
- Booking clash: `409` with `details: { clash: { token, what, name, start, end, nextFree } }`.
- Lists return `{ items, total }` where noted as Paged.
- Money in whole rupees, area in acres, times in ISO UTC.

## Auth
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | /auth/register | `{ name, phone, role, password }` | `{ token, user }` |
| POST | /auth/login | `{ phone, password }` | `{ token, user }` |
| GET | /auth/me | | `User` |

## Farmers, fields, groups, lookups (Athul)
| GET | /farmers?search=&villageId= | | `Paged<Farmer>` (with balance, villageName) |
|---|---|---|---|
| GET | /farmers/:id | | `FarmerDetail` (fields, bookings, group) |
| GET | /farmers/by-phone/:phone | | `Farmer \| null` |
| POST | /farmers | `NewFarmer` | `Farmer` (409 + `details.phone` if duplicate) |
| POST | /fields | `NewField` (enteredValue + enteredUnit; server converts to acres by district) | `Field` |
| GET | /groups | | groups with `leaderName`, `members` |
| GET | /groups/:id/members | | `{ farmer, fields }[]` |
| POST | /groups | `FarmerGroup` without id | `FarmerGroup` |
| GET | /districts, /villages, /machines, /operators | | arrays |

## Requests inbox (Athul)
| GET | /requests | | `Paged<Request>` newest first |
|---|---|---|---|
| POST | /requests | `{ source, phone, note? }` (MISSED_CALL triggers Hindi auto-reply SMS) | `Request` |
| PATCH | /requests/:id | `{ status, closedReason?, lostDemand? }` | `Request` |

## Bookings, schedule, queue (Athul)
| GET | /bookings?date=&status= | | `Paged<Booking>` with farmerName, villageName, machineName, operatorName |
|---|---|---|---|
| POST | /bookings/check | `NewBooking` | `Clash \| null` |
| POST | /bookings | `NewBooking` (lines[] = bulk; start null = waiting for rain) | `{ bookings, messages: { farmerName, phone, token, text }[] }` |
| PATCH | /bookings/:id | `{ status }` | `Booking` |
| POST | /schedule/reorder | `{ orderedIds }` (same slots, new order) | 204 |
| GET | /dashboard/today | | `TodaySummary` |

## Operator phone (Athul)
| GET | /op/jobs | | `Booking[]` for the signed-in operator, with farmerPhone, fieldName, fieldAcres |
|---|---|---|---|
| GET | /op/jobs/:id | | `Booking` |
| POST | /op/jobs/:id/start | `{ photo }` (data URL) | `Booking` |
| POST | /op/jobs/:id/stuck | `{ minutes, reason }` | `Booking` |
| POST | /op/jobs/:id/finish | `{ photo, actualQty, confirmedBy: 'OTP'\|'ON_SCREEN', otp? }` (adds CHARGE line to khata) | `{ booking, amount }` |
| POST | /op/diesel | `{ machineId, litres, amount, engineHours, photo }` | `{ expectedLitres, flagged }` |
| GET | /op/pay | | `PayWeek` |
| POST | /op/breakdown | `{ machineId, partId, note, photo }` | `{ part?, inStock, mechanicName, affectedTokens }` |

## Rain (Athul)
| GET | /rain | | `RainTotal[]` |
|---|---|---|---|
| GET | /rain/log | | `{ id, districtId, mm, at, by }[]` |
| GET | /rain/waiting | | `{ districtId, count }[]` |
| POST | /rain | `{ districtId, mm }` (crossing threshold confirms waiting bookings + SMS) | `{ total, crossed, confirmed: number[] }` |

## Khata and billing (Gautham, routes/ledger.ts)
| GET | /khata | | `KhataRow[]` (balance, oldestUnpaidDays, lastReminderAt) |
|---|---|---|---|
| GET | /khata/:farmerId | | `FarmerBill` (entries with running balance, billToken, upiId) |
| POST | /khata/:farmerId/payments | `{ amount, method, note? }` | `LedgerEntry` |
| POST | /khata/reminders | `{ farmerIds }` (skip if reminded < 3 days) | `{ sent, skipped }` |
| GET | /public/bill/:token | no auth | `FarmerBill` |
| GET | /public/passbook/:token | no auth | `Passbook` (see extra.ts) |

## Small tools (Gautham, routes/tools.ts)
| GET | /tools | | `{ tools, rentals }` (open rentals, joined names) |
|---|---|---|---|
| POST | /tools/rentals | `{ toolId, farmerId, days }` | `ToolRental` |
| POST | /tools/rentals/:id/return | `{ damage, damageNote? }` (rent + late fee + damage above ₹1,000 go to khata) | `ReturnResult` |

## Machines, mechanic, parts, diesel (Gautham, routes/maintenance.ts, diesel.ts)
| GET | /machines/:id | | `{ machine, services, fills, breakdowns }` |
|---|---|---|---|
| POST | /machines/:id/service | `{ note }` | `Machine` |
| GET | /breakdowns | | `BreakdownReport[]` |
| PATCH | /breakdowns/:id | `{ status: 'FIXING'\|'FIXED' }` (FIXED uses 1 part, machine AVAILABLE) | `BreakdownReport` |
| GET | /parts | | `Part[]` |
| POST | /parts/:id/adjust | `{ delta }` | `Part` |
| GET | /parts/preseason | | `{ part, need, short }[]` |
| GET | /diesel | | `DieselFill[]` newest first |

## Owner (Gautham, routes/finance.ts, payroll.ts, dashboard.ts)
| GET | /dashboard/owner | | `OwnerDash` (see extra.ts) |
|---|---|---|---|
| GET | /finance/loans | | `Loan[]` |
| POST | /finance/loans/:id/pay | | `Loan` |
| GET | /finance/subsidies | | `Subsidy[]` |
| GET | /payroll/week | | `PayRow[]` |
| POST | /payroll/:operatorId/pay | | 204 |
| GET | /messages | | `SentMessage[]` |
| POST | /messages/:id/resend | | `SentMessage` |
| GET | /settings | | `Settings` |
| POST | /settings | `Settings` | `Settings` |

## Added 19 Dec (new features)

**Offline mode (operator phone).** With no signal, the phone saves start, stuck, finish and diesel and sends them later in order. Each of these bodies now has an optional `at` (ISO time it really happened). If `at` is present, use it instead of the server time for `startedAt`, stuck `at`, `finishedAt` and the diesel fill time.

| Method | Path | Body change |
|---|---|---|
| POST | /op/jobs/:id/start | `{ photo, at? }` |
| POST | /op/jobs/:id/stuck | `{ minutes, reason, at? }` |
| POST | /op/jobs/:id/finish | `{ photo, actualQty, confirmedBy, otp?, at? }`. Offline finishes always come with `confirmedBy: 'ON_SCREEN'`. If the job is already DONE, return it again with 200 (the phone may resend). |
| POST | /op/diesel | `{ machineId, litres, amount, engineHours, photo, at? }` |

**Season demand heatmap (owner).** Built in the browser from `GET /bookings?from=yyyy-MM-dd&to=yyyy-MM-dd&pageSize=1000` (bookings starting in that range, plus all WAITING_RAIN) and `GET /machines`. No new endpoint.

**Hindi voice booking.** Runs only in the browser and fills the normal booking form. No backend change.
