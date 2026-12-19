# Dharti Agri Rentals - Devika Testing Checklist

Use this checklist during the hackathon demo and integration test. The 28 requirement IDs are a trackable breakdown of the original product brief and frozen `API.md` contract. The six negative cases are additional tests. Do not mark a row PASS until someone has run its steps and recorded the result.

## Status key

- `NOT RUN`: no test execution recorded.
- `PASS`: executed and the expected result was observed.
- `FAIL`: executed and the expected result was not observed.
- `BLOCKED`: cannot run until the named dependency is available.

## Requirement checks

| Test ID | Feature | Test scenario | Steps | Expected result | Actual result | Pass/Fail status |
|---|---|---|---|---|---|---|
| R01 | Sign-in | Sign in as each demo role | Open login; sign in as owner, manager, operator, and mechanic using their demo accounts. | Each valid account signs in and reaches its role home. | Not run. | NOT RUN |
| R02 | Role access | A user cannot open another role's protected page | Sign in as operator; try a manager-only page; repeat with a manager and an owner-only page. | The app blocks access or redirects according to the role rules. | Not run. | NOT RUN |
| R03 | Farmer records | Find a farmer by phone and open the profile | Search by a valid farmer phone; open the matching profile. | The correct farmer and village are shown without exposing another farmer's private data. | Not run. | NOT RUN |
| R04 | Field area | Save a field using BIGHA and ACRES | Add one field in each unit for Indore and Dewas; inspect the saved acre values. | The field stores acres using the district's conversion: Indore 0.25 and Dewas 0.33 acres per bigha. | Not run. | NOT RUN |
| R05 | Places and distance | Look up villages and travel distance | Select two villages; request their route distance in both directions. | Village coordinates are available and both directional distance results have km and travel minutes. | Not run. | NOT RUN |
| R06 | Farmer groups | Create a group and use a group rate | Create a group with a farmer leader and members; quote a machine rate for a member. | Leader/member links are correct and the group rate is used where configured. | Not run. | NOT RUN |
| R07 | Request capture | Record requests from supported channels | Create requests for CALL, MISSED_CALL, WHATSAPP_VOICE, WALK_IN, SARPANCH, and WEB. | Requests retain their source, phone, and optional note; a missed call receives the specified acknowledgement. | Not run. | NOT RUN |
| R08 | Lost demand | Close an unavailable-machine request | Close a request because no machine is available and set lostDemand true. | The request is closed with its reason and is counted in lost-demand reporting. | Not run. | NOT RUN |
| R09 | Booking creation | Book a field and make a bulk group booking | Create one booking, then create a group booking with multiple fields. | Bookings are created in token order with the correct farmer, field, crop, machine, and messages. | Not run. | NOT RUN |
| R10 | Tokens and rates | Check token and seasonal-rate rules | Create bookings for two machine types and seasons; request rate quotes. | Tokens increase per machine type and season; the configured group or seasonal rate is selected. | Not run. | NOT RUN |
| R11 | Availability | Check clashes and next-free time | Request a slot that overlaps another booking; then request the next-free suggestion. | A clash is returned with the conflicting resource and next-free time; a free slot returns no clash. | Not run. | NOT RUN |
| R12 | Schedule | Reorder work and check travel blocks | Open a day's schedule; reorder compatible jobs; inspect travel blocks and operator leave. | Jobs keep their time slots when reordered, and scheduling respects travel and leave constraints. | Not run. | NOT RUN |
| R13 | Rain waiting | Release soybean seed-drill work at the threshold | Record rain after June 1 until the district reaches 100 mm; inspect waiting bookings. | Eligible bookings move from WAITING_RAIN to confirmed in token order and their farmers receive a message. | Not run. | NOT RUN |
| R14 | Job proof | Start and finish an operator job | Start a job with a photo and meter reading; finish it with actual quantity and a completion photo. | The job records its proof and meter values, completes once, and creates the correct charge. | Not run. | NOT RUN |
| R15 | Farmer confirmation | Confirm with OTP and on-screen fallback | Finish one job with the correct OTP; finish another using ON_SCREEN confirmation. | A correct OTP is accepted; each completion records its confirmation method and farmer name. | Not run. | NOT RUN |
| R16 | Offline operator work | Save and sync actions without signal | Disable network; start/stuck/finish a job and record diesel; restore network. | Actions are queued locally and sent in order with their original timestamps; rejected syncs are visible. | Not run. | NOT RUN |
| R17 | Breakdown reassignment | Report a breakdown during scheduled work | Report a broken machine with a part and note; inspect affected bookings and mechanic alerts. | The machine is marked broken, affected waiting jobs are reassigned, and the mechanic is notified. | Not run. | NOT RUN |
| R18 | Public token board | View public queue and rainfall data | Open `/queue` without signing in; inspect serving, next, waiting, and rainfall sections; wait 10 seconds. | The board uses `GET /api/queue`, groups tokens by machine type, shows rainfall status, and refreshes. | Not run; backend queue router is currently empty. | BLOCKED |
| R19 | Public bill and passbook | Open farmer-facing public links | Open a valid bill token and passbook token without signing in. | Only that farmer's allowed public details, balance, jobs, payments, and certificate are returned. | Not run. | NOT RUN |
| R20 | Tool rentals | Rent and return a small tool | Rent an available tool; return it on time, late, and with damage in separate cases. | Tool status, deposit, rent, late fee, damage, refund, and ledger effects follow the contract. | Not run. | NOT RUN |
| R21 | Khata and payments | Review balance and record payment | Open a farmer's khata; record CASH and UPI payments; try AFTER_MANDI. | Balance is derived from ledger entries; payments use positive amounts and AFTER_MANDI creates no payment row. | Not run. | NOT RUN |
| R22 | Reminders and messages | Send a reminder and inspect bilingual message | Send a due reminder; repeat within three days; inspect message history. | Eligible farmers receive a Hindi/English message; recent reminders are skipped and every saved message has a phone. | Not run. | NOT RUN |
| R23 | Maintenance | Record service and check due machines | Open maintenance due; record a service against a machine and its meter hours. | The service record is linked to the machine and due status reflects the recorded hours and interval. | Not run. | NOT RUN |
| R24 | Spare parts | Adjust stock and review preseason needs | Review parts; adjust stock; open preseason needs and the missing-belt item. | Stock changes are reflected and shortages are shown without allowing stock below zero. | Not run. | NOT RUN |
| R25 | Diesel | Submit a diesel fill and review leak flags | Record litres, amount, engine hours, and photo; open diesel history and leaks. | The fill is linked to its machine/job and suspicious consumption is flagged per the contract. | Not run. | NOT RUN |
| R26 | Operator pay | Review weekly pay and mark an operator paid | Open operator pay and payroll; mark a week paid. | Hours and whole-rupee amount are calculated and the paid state is recorded. | Not run. | NOT RUN |
| R27 | Owner operations | Review dashboard, finance, and settings | Open owner dashboard, lost-demand view, loans, subsidies, and settings; save a valid setting. | Dashboard totals and finance records are displayed; settings persist; audit requirements are respected. | Not run. | NOT RUN |
| R28 | Bilingual booking UI | Switch language and use Hindi voice booking | Switch English/Hindi; use the voice booking panel with a farmer, village, machine, and date. | Labels change language; transcription is visible; recognized details fill the existing booking form without a second booking workflow. | Parser logic was exercised separately; complete browser flow not run. | NOT RUN |

## Required negative tests

| Test ID | Feature | Test scenario | Steps | Expected result | Actual result | Pass/Fail status |
|---|---|---|---|---|---|---|
| N01 | Phone validation | Invalid phone number | Submit a phone shorter than 10 digits or not starting with 6-9. | Validation rejects it with a field-level error; no record is created. | Not run. | NOT RUN |
| N02 | Field validation | Zero acres | Submit a field with zero entered area or zero acres. | Validation rejects the field; no zero-area field is saved. | Not run. | NOT RUN |
| N03 | Job meter validation | End meter below start meter | Submit a job end reading smaller than its start reading. | The API returns a validation error and leaves the job incomplete. | Not run. | NOT RUN |
| N04 | Booking conflict | Double-book the same resource/time | Submit overlapping bookings for the same machine, tractor, or operator. | The second booking is rejected with a 409 clash response and the first remains unchanged. | Not run. | NOT RUN |
| N05 | Payment validation | Payment exceeds outstanding balance | Submit a payment greater than the farmer's computed balance. | The API rejects the payment with a conflict; no payment ledger row is added. | Not run. | NOT RUN |
| N06 | OTP validation | Incorrect OTP | Submit a job completion with a wrong OTP. | The API rejects completion, reports the OTP error, and does not create a charge. | Not run. | NOT RUN |

## Checks already run during implementation

These are implementation checks, not end-to-end feature acceptance:

| Check | Result |
|---|---|
| Seed script TypeScript check | Passed without connecting to the database. |
| Message event/placeholder comparison | Passed for all 16 events listed in `API.md`. |
| English/Hindi JSON syntax and key parity | Passed; both dictionaries have 667 matching keys. |
| Voice parser cases | Passed for Hindi name/village, today, tomorrow, parson, weekday, machine, and time; date formatting was stubbed for this isolated logic check. |
| Frontend production build | Not run; frontend dependencies are missing and npm restore failed with a network reset. |
| Database seed execution | Not run; it would write to the configured database. |
| Public queue live-data check | Blocked; `backend/src/routes/queue.ts` has no endpoint implementation yet. |
