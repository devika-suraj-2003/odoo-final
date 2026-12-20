# Dharti Agri Rentals: complete feature list

Checked against the code on 20 December 2026.

**How to read the status**

- **WORKING**: you can use it on a screen today.
- **PARTIAL**: a piece is missing. The missing piece is written next to it.
- **NOT BUILT**: not in the code.
- "Server only" means the backend can do it, but no screen has a button for it.

**Other notes**

- ⭐ marks a highlight. All ten are explained in Part 3.
- "Req 7" means requirement 7 of the 28 in our briefings.
- "Built by" comes from the git history (who committed the code). Two names means both worked on it.
- Login as: **Owner, Manager, Operator, Mechanic** at `/login`. **Farmers** log in on the home page `/`.

---

# Part 1. Features the problem statement asks for

## Scene 1. Calls before the monsoon

| No. | Feature | What it does | Where to see it | Status | Built by |
|---|---|---|---|---|---|
| 1.1 | Requests inbox (Req 1) | Keeps every call, missed call, WhatsApp voice note, walk-in, sarpanch and app request in one list until it is booked or closed. | Operations > Requests (Manager) | **PARTIAL**: you can log a WhatsApp voice note and type what it says, but the screen cannot attach the audio file (server only). | Athul, Dhananjay |
| 1.2 | ⭐ Missed call, instant reply (Req 1) | Type the phone number, and the farmer gets a Hindi message with a token (queue number) at once. | Requests, "Log missed call" box (Manager) | WORKING | Athul, Dhananjay |
| 1.3 | Booking with all details (Req 2) | Saves farmer, village, field, size, crop, machine, operator, date and time. | Operations > New booking (Manager) | WORKING | Athul, Dhananjay |
| 1.4 | Group booking for a sarpanch (Req 3) | Books many families in one go, in fair order. | No screen | **PARTIAL**: server only. The booking form has the code for "whole group", but no button switches it on. | Athul |
| 1.5 | Hindi confirmation (Req 4) | Creates a Hindi message with the token, date and time for every booking. | Pop-up after booking, and Operations > Messages (Manager) | WORKING | Athul, Dhananjay |
| 1.6 | Bigha to acre (Req 5) | Enter bigha or acres. The field is saved once in acres, using that district's own bigha size. | Farmers > a farmer > Add field (Manager) | WORKING | Athul, Dhananjay |
| 1.7 | Returning farmer (Req 6) | Type the phone number, and the farmer and saved fields appear. Nothing is typed twice. | New booking, steps 1 and 2 (Manager) | WORKING | Athul, Dhananjay |
| 1.8 | Farmer list and profile (Req 2, 6) | Search by name, phone or village. See fields, bookings, dues and score. | Operations > Farmers (Manager) | WORKING | Athul, Dhananjay |

## Scene 2. After the 100 mm rain

| No. | Feature | What it does | Where to see it | Status | Built by |
|---|---|---|---|---|---|
| 2.1 | ⭐ 100 mm rain trigger (Req 7) | Soybean sowing waits with a token. When the district reaches 100 mm, all waiting bookings get a time, in token order, and a message. | Operations > Rain (Manager) | WORKING | Athul, Dhananjay |
| 2.2 | Rain tracker (Req 7) | Shows each district's rain since 1 June and how much is still needed. | Rain page, and small gauges in the top bar (Manager) | WORKING | Athul, Dhananjay |
| 2.3 | Day schedule (Req 8) | Shows every machine's day on a time line, with broken machines striped in red. | Operations > Schedule (Manager) | **PARTIAL**: shows machines only. There is no operator view and no "free now" panel (both server only). | Athul, Dhananjay |
| 2.4 | Travel time between villages (Req 9) | Keeps enough driving time before and after each job. Shown as grey stripes. | Schedule (Manager) | WORKING | Athul, Dhananjay |
| 2.5 | Fair tokens (Req 10) | Each machine type has its own token numbers for the season: first come, first served. | Operations > Queue (Manager) | WORKING | Athul, Dhananjay |
| 2.6 | Public token board (Req 10) | A big screen anyone can open: working now, up next, waiting for rain. It shows no names or phone numbers. | `/queue` (no login) | WORKING | Athul, Dhananjay |
| 2.7 | Queue jump with a reason (Req 11) | Moves a token up only if a reason is given, and stores who did it. | No screen | **PARTIAL**: server only, no "Move up" button. | Athul |
| 2.8 | Group rates (Req 12) | A farmer in a group gets the group's agreed price automatically. | New booking, price summary (Manager) | WORKING (no screen to change group rates) | Athul, Dhananjay |
| 2.9 | Operators on leave (Req 13) | An operator on leave cannot be booked. The form shows the leave dates. | New booking, red warning (Manager) | **PARTIAL**: the check works, but there is no screen to enter leave (server only). | Athul |
| 2.10 | ⭐ No double booking (Req 14) | Checks machine, tractor, operator and travel time together. Even two clicks at the same second give only one booking. | New booking, red warning (Manager) | WORKING | Athul |
| 2.11 | Next free time (Req 8, 14) | When there is a clash, one button moves the booking to the next free time. | New booking, "Use next free time" (Manager) | WORKING | Athul, Dhananjay |
| 2.12 | Rain delay for a village | Moves a whole village's bookings by some days, checks for clashes and tells the farmers. | No screen | **PARTIAL**: server only. | Athul |

## Scene 3. Stuck in the black soil

| No. | Feature | What it does | Where to see it | Status | Built by |
|---|---|---|---|---|---|
| 3.1 | ⭐ Job record with photo proof (Req 15) | The operator records start and end hour meter, acres and photos on the phone. | My jobs > a job (Operator) | WORKING | Athul, Dhananjay |
| 3.2 | Farmer confirms with a code (Req 16) | The farmer gets a 4-digit code (OTP, one-time code) and the job closes only with it. | Job screen, last step (Operator) | WORKING | Athul, Dhananjay |
| 3.3 | Farmer confirms on screen (Req 16) | No signal? The farmer taps "yes" on the operator's phone. The bill record keeps how it was confirmed. | Job screen, "No signal" (Operator) | WORKING | Athul, Dhananjay |
| 3.4 | Bill made from the job (Req 17) | The charge comes from the meter hours or the acres done. Nobody types the amount. | Job screen, then Billing and khata (Manager) | WORKING | Athul, Dhananjay |
| 3.5 | Stuck time (Req 17) | Saves how long the machine was stuck and why. | Job screen, "Stuck" button (Operator) | **PARTIAL**: choosing who pays for the stuck time is server only. | Athul, Dhananjay |
| 3.6 | Diesel fills (Req 18) | Saves litres, amount, engine hours and the receipt photo for each machine. | Diesel (Operator), and Fleet > Diesel (Manager) | **PARTIAL**: linked to the machine on screen. Linking a fill to one job is server only. | Gautham, Athul, Dhananjay |

## Scene 4. Whitefly in August

| No. | Feature | What it does | Where to see it | Status | Built by |
|---|---|---|---|---|---|
| 4.1 | Give out a tool (Req 19) | Saves tool, farmer, days, condition and a photo. Rs 1,000 deposit, Rs 300 a day. | Operations > Small tools > Rent out (Manager) | WORKING | Gautham, Athul, Dhananjay |
| 4.2 | Take a tool back (Req 19) | Saves the condition, or the damage and its cost. | Small tools > Return (Manager) | WORKING (no photo at return) | Gautham, Athul, Dhananjay |
| 4.3 | Late fee, damage and refund (Req 20) | Late days are charged separately. Damage comes off the deposit, and the rest is paid back. The sum is shown before saving. | Small tools > Return (Manager) | WORKING | Gautham, Athul, Dhananjay |
| 4.4 | Who has which tool (Req 21) | Lists every tool that is out, with whom, and how many days late. | Small tools, "All out" and "Overdue" (Manager) | WORKING | Gautham, Athul, Dhananjay |
| 4.5 | Late farmers blocked (Req 21) | A farmer with an overdue tool cannot take another one. | Small tools > Rent out (Manager) | WORKING | Gautham, Athul |
| 4.6 | Tool reminders (Req 21) | "Return tomorrow" messages go out by themselves. | Messages (Manager) | WORKING. For tools already late, use the WhatsApp button; the bulk "late" reminder is server only. | Athul, Gautham, Dhananjay |

## Scene 5. The wheat harvest in March

| No. | Feature | What it does | Where to see it | Status | Built by |
|---|---|---|---|---|---|
| 5.1 | Service by engine hours (Req 22) | A bar shows the hours left before service. It turns red when overdue. | Fleet > Machines (Manager, Mechanic) | WORKING | Gautham, Athul, Dhananjay |
| 5.2 | Service history (Req 22) | Records each service, which starts the hour count again. | Machines > a machine (Mechanic) | WORKING | Gautham, Athul, Dhananjay |
| 5.3 | Spare parts stock (Req 22) | Shows stock, the minimum to keep, and a warning when low. | Fleet > Spare parts (Manager, Mechanic) | WORKING | Gautham, Athul, Dhananjay |
| 5.4 | Pre-season buying list (Req 22) | Lists the parts to buy before the season starts. | Pre-season list (Mechanic) | WORKING | Gautham, Athul, Dhananjay |
| 5.5 | Breakdown report (Req 23) | The operator picks the broken part, adds a photo and sends. The answer says if the part is in stock. | Breakdown (Operator) | WORKING | Athul, Gautham, Dhananjay |
| 5.6 | Mechanic's board (Req 23) | Three columns: broken, in repair, service due. | Service board (Mechanic) | WORKING | Gautham, Athul, Dhananjay |
| 5.7 | ⭐ Waiting farmers moved and told (Req 23) | Every booking on the broken machine moves to another free machine or a later time, and each farmer gets a Hindi message. | Happens on sending 5.5. See Schedule and Messages (Manager) | WORKING (the "what will move" preview is server only) | Athul |
| 5.8 | Straw reaper after harvest (Req 24) | After every wheat harvest, a straw reaper booking is suggested and a Hindi warning about burning stubble is sent. | Messages shows the warning (Manager) | **PARTIAL**: no screen to see and accept the suggestions (server only). A reaper can still be booked in New booking. | Athul, Gautham |

## Scene 6. The owner, after the wheat is sold

| No. | Feature | What it does | Where to see it | Status | Built by |
|---|---|---|---|---|---|
| 6.1 | One clear bill (Req 25) | One page with each job, hour, acre, tool rent, late fee, damage and payment, and the balance. | Money > Billing and khata > a farmer (Manager) | WORKING | Athul, Gautham, Dhananjay |
| 6.2 | No GST line (Req 25) | The bill says there is no GST on machine hire. | On every bill | WORKING | Athul, Dhananjay |
| 6.3 | Payment reminders (Req 25) | Lists who owes, for how long, and sends Hindi reminders. Not more than once in 3 days. | Billing and khata > Reminders (Manager) | WORKING (staff press Send) | Athul, Gautham, Dhananjay |
| 6.4 | Cash, UPI or after mandi (Req 26) | Records part or full payments, or a promised date after the crop is sold. Refuses more than the balance. | Bill > Record payment (Manager) | WORKING | Athul, Gautham, Dhananjay |
| 6.5 | Operator pay (Req 27) | Pay = meter hours x hourly rate. The owner marks it paid. | Money > Operator pay (Owner), My pay (Operator) | WORKING | Gautham, Athul, Dhananjay |
| 6.6 | Tractor loan EMIs (Req 27) | Shows each loan, months paid, the next due date, and "mark paid". | Money > EMI and subsidy (Owner) | WORKING | Gautham, Athul, Dhananjay |
| 6.7 | 40% subsidy claim (Req 27) | Shows the harvester claim: applied, approved, received. | EMI and subsidy (Owner) | WORKING (view only; changing the step is server only) | Gautham, Athul, Dhananjay |
| 6.8 | Owner dashboard (Req 28) | Income, running cost and profit for today, this week or this season. | Overview > Dashboard (Owner) | WORKING | Gautham, Athul, Dhananjay |
| 6.9 | How busy each machine is (Req 28) | A bar shows how busy a machine is. Below 30% is red. | Dashboard (Owner) | **PARTIAL**: the chart shows the 12 busiest of 17 machines, and income by machine type. Income and cost for each single machine are server only. | Gautham, Athul, Dhananjay |
| 6.10 | Dues by village (Req 28) | A table of money owed, village by village, with a total. | Dashboard (Owner) | WORKING | Gautham, Athul, Dhananjay |
| 6.11 | Share the numbers (Req 28) | One click makes a clean PDF (A4 page) or a WhatsApp summary. | Dashboard, "Share as PDF" and "Share on WhatsApp" (Owner) | WORKING | Dhananjay |

---

# Part 2. Extra features we added ourselves

## A. For the farmer

| No. | Feature | What it does | Where to see it | Status | Built by |
|---|---|---|---|---|---|
| A1 | ⭐ Farmer portal | Farmers sign up and book a machine themselves. | Home page `/`, then `/kisan` (Farmer) | WORKING | Dhananjay, Athul |
| A2 | Two ways to log in | With a password, or with a 4-digit SMS code. | Home page `/` (Farmer) | WORKING | Dhananjay, Athul |
| A3 | Price and first free time | Shows the full price and the first free time before booking. | Book a machine (Farmer) | WORKING | Dhananjay, Athul |
| A4 | Choose how long | For hourly machines the farmer picks the number of hours. | Book a machine (Farmer) | WORKING | Dhananjay |
| A5 | My bookings | Shows token, time, operator, time used and amount. Refreshes every 30 seconds. | My bookings (Farmer) | WORKING | Dhananjay, Athul |
| A6 | Place in the line | Shows how many are ahead of the farmer. | My bookings (Farmer) | **PARTIAL**: the number is worked out, but the screen shows the raw text "kisan.inLine" because the wording is missing. | Athul |
| A7 | Cancel a booking | The farmer cancels, and the machine is free again. | My bookings (Farmer) | WORKING | Dhananjay, Athul |
| A8 | Farmer profile | Photo, address, Aadhaar, and a "how complete" bar. | Profile (Farmer) | WORKING | Dhananjay |
| A9 | My fields | The farmer adds, changes or removes fields, in bigha or acres. | Profile (Farmer) | WORKING | Dhananjay |
| A10 | Own crop and new village | If the crop or village is not in the list, the farmer types it. | Sign-up (crop), Profile (crop, village) (Farmer) | WORKING | Dhananjay |
| A11 | Usage history | When each machine and tool was used, and for how long. | Profile (Farmer) | WORKING | Dhananjay |
| A12 | Digital passbook | A private link with jobs, land, balance and bill. No login needed. | Farmer home > My khata (Farmer) | WORKING from the farmer portal. **The "Passbook link" button on the staff's farmer page opens a wrong link.** | Athul, Dhananjay |
| A13 | Public bill link | The farmer opens the bill from the message. No login needed. | `/bill/...` link | WORKING | Athul, Dhananjay |
| A14 | UPI QR code on the bill | Scan and pay the exact balance. | Any unpaid bill | WORKING (staff still record the payment) | Dhananjay |
| A15 | Listen in Hindi | Reads the passbook summary or a message aloud in Hindi. | Passbook (Farmer), Messages (Manager) | WORKING (not on the bill page) | Dhananjay |
| A16 | ⭐ No-stubble certificate | After a straw reaper job, the farmer downloads a PDF saying the field was cleared without burning. | Passbook (Farmer) | WORKING | Dhananjay, Athul |
| A17 | ⭐ Ramu, the talking helper | An old-farmer mascot who listens, answers aloud, opens the right page and books a machine by voice. | Round button on the page (Farmer, visitor, Operator, Mechanic) | WORKING. Smart AI answers need an API key (a paid password). Without it, he uses built-in answers. | Dhananjay |
| A18 | "Hey Ramu" | Say his name and he wakes up and listens. | Any page where Ramu shows | WORKING (Chrome or Edge, with microphone allowed) | Dhananjay |
| A19 | Ramu's moods | His face shows 8 feelings (happy, sad, surprised and so on), and he tells jokes. | Ramu chat | WORKING | Dhananjay |
| A20 | Six languages | English, Hindi, Punjabi, Bhojpuri, Marwari, Haryanvi. | Language button, every page | **PARTIAL**: English and Hindi are complete. The other four cover the main farmer and operator words, and the rest shows in Hindi. | Dhananjay, Athul |
| A21 | 3D farm home page | A live moving farm with fields, a village, a pond and tractors. | Home page `/` | WORKING | Dhananjay |

## B. Tools for the manager

| No. | Feature | What it does | Where to see it | Status | Built by |
|---|---|---|---|---|---|
| B1 | Voice booking in Hindi | Say "Shivram, kal subah 7 baje rotavator" and the form fills itself. | New booking, or Today > Speak a booking (Manager) | WORKING (Chrome or Edge. In other browsers, type the sentence) | Dhananjay |
| B2 | Today page | Today's jobs, four big action buttons, money and alerts on one page. | Overview > Today (Manager) | WORKING | Athul, Gautham, Dhananjay |
| B3 | Alert bell | Counts breakdowns, late call-backs, late tools, service due and low stock. | Bell in the top bar (Manager, Owner) | WORKING | Athul, Gautham, Dhananjay |
| B4 | Farmer app alerts | The bell also rings when a farmer books, cancels or signs up, and those bookings get a phone badge. | Today, Queue, Schedule (Manager, Owner) | **PARTIAL**: written and checked with a script, but not committed yet. The full test run was not finished. | Athul |
| B5 | Late call-back warning | A request not called back in 2 hours turns red. | Requests (Manager) | WORKING | Athul, Dhananjay |
| B6 | Close with a reason | A request can be closed only with a reason. "No machine free" counts as lost income. | Requests > Close (Manager) | WORKING | Athul, Dhananjay |
| B7 | Request to booking | One click opens the booking form already filled, and links the two. | Requests > Convert (Manager) | WORKING | Athul, Dhananjay |
| B8 | Live clash check | Warns while the form is being filled, before saving. | New booking (Manager) | WORKING | Athul, Dhananjay |
| B9 | Price change with a reason | A special price is allowed only with a written reason, which is stored. | New booking > Change price (Manager) | WORKING | Athul, Dhananjay |
| B10 | Several fields in one booking | Tick more than one field, and the jobs follow each other with driving time in between. | New booking, step 2 (Manager) | WORKING | Athul, Dhananjay |
| B11 | Tractor without rotavator | The tractor can be hired alone, at its own price. | New booking, and Farmer portal | WORKING | Dhananjay |
| B12 | Rain simulator | Move a slider to see how many waiting bookings would be confirmed, before saving. | Rain (Manager) | WORKING | Dhananjay, Athul |
| B13 | Optimise my day | Reorders each machine's jobs so nearby villages come together. Shows km, minutes and diesel saved. | Schedule > Optimise (Manager) | **PARTIAL**: it only knows the positions of 8 of the 40 villages, so savings are not right for the others. | Dhananjay, Athul |
| B14 | Village map | A map of all villages, with a heat spot where farmers are waiting. | Overview > Village map (Manager) | WORKING (village positions in the demo data are made up) | Dhananjay |
| B15 | Group trip planner | Suggests one trip for waiting farmers who live within 8 km of each other. | Village map (Manager) | WORKING (it only suggests; booking is done separately) | Dhananjay |
| B16 | Messages page | Every message sent, with its status, resend, listen and WhatsApp buttons. | Operations > Messages (Manager) | WORKING | Athul, Dhananjay |
| B17 | WhatsApp buttons | Opens WhatsApp with the text ready: booking, bill, reminder, tool, spare-part order. | On those pages (Manager) | WORKING | Dhananjay |
| B18 | Bill as PDF, copy link | Downloads the bill or copies its public link. | Bill page (Manager) | WORKING | Dhananjay |
| B19 | Photo proof on the bill | The job photos are printed next to the charge. | Bill page | WORKING | Dhananjay, Athul |
| B20 | Reliability score | 0 to 100 for each farmer: +5 on time, -10 late. Shown as a coloured badge. | Farmers, New booking, Khata (Manager) | WORKING | Gautham, Athul, Dhananjay |
| B21 | Quick search | Finds a farmer from the top bar by name or phone. | Top bar (Manager) | WORKING | Dhananjay |
| B22 | Big text and dark mode | Larger letters or dark colours. | User menu in the top bar (office staff, Mechanic) | WORKING (resets when the page is reloaded) | Dhananjay |

## C. Operator phone app

| No. | Feature | What it does | Where to see it | Status | Built by |
|---|---|---|---|---|---|
| C1 | ⭐ Works with no signal | Start, stuck, finish and diesel are saved on the phone with the real time, and sent when the signal returns. | Green or yellow bar on top (Operator) | WORKING (breakdown reports still need signal) | Dhananjay, Athul |
| C2 | "Pretend no signal" switch | Shows offline mode in the demo without turning off Wi-Fi. | Same bar (Operator) | WORKING | Dhananjay |
| C3 | Small photos | Shrinks each photo so it uploads on a slow network. | Job screen (Operator) | WORKING | Dhananjay |
| C4 | Photo trail | Start and end photos side by side, with the time. | End of a finished job (Operator) | WORKING | Athul, Dhananjay |
| C5 | Bill preview | Shows the amount before the farmer confirms. | Job screen (Operator) | WORKING | Athul, Dhananjay |
| C6 | Acres warning | Warns if the acres typed are far from the saved field size. | Job screen (Operator) | WORKING | Athul |
| C7 | Voice menu | A big microphone button: say "diesel" or "agla kaam" and the page opens. | Bottom bar (Operator) | WORKING (Chrome or Edge) | Dhananjay |
| C8 | Call and map buttons | Calls the farmer, or opens the village in Google Maps. | My jobs (Operator) | WORKING | Dhananjay |
| C9 | My pay | Hours for each day and this week's pay. | My pay (Operator) | WORKING | Gautham, Athul, Dhananjay |
| C10 | Laptop view | The same pages use the full width on a big screen. | Any operator page | WORKING | Dhananjay |

## D. Owner and money

| No. | Feature | What it does | Where to see it | Status | Built by |
|---|---|---|---|---|---|
| D1 | ⭐ Lost demand and payback | Counts farmers sent away because no machine was free, the money lost, and the days for one more machine to pay for itself. | Dashboard, yellow card (Owner) | WORKING | Gautham, Athul, Dhananjay |
| D2 | Diesel leak alert | Flags a fill that is over 20% more than the hours worked should need. | Diesel (Operator), Fleet > Diesel (Manager) | WORKING | Gautham, Athul, Dhananjay |
| D3 | Season demand map | A colour chart of the next 28 days: which machines will be overbooked, and how many more are needed. | Overview > Season demand (Owner) | WORKING | Dhananjay |
| D4 | Cash, UPI and credit split | How the period's income was paid, or is still owed. | Dashboard (Owner) | WORKING | Gautham, Athul, Dhananjay |
| D5 | Income chart and top debtors | Income for the last 14 days, and who owes the most. | Dashboard (Owner) | WORKING | Gautham, Athul, Dhananjay |
| D6 | Settings | The owner changes rates for each season and the bigha size of each district. | Admin > Settings (Owner) | **PARTIAL**: the season, rain limit, tool rent, deposit and SMS phone boxes are shown but are not saved. | Athul, Dhananjay |

## E. Trust and safety

| No. | Feature | What it does | Where to see it | Status | Built by |
|---|---|---|---|---|---|
| E1 | Audit log (who did what) | Stores special prices, queue jumps and cancelled bookings, with the reason. | Database only | **PARTIAL**: saved, but no screen to read it. | Athul |
| E2 | Code lock | Three wrong codes lock the job code. The farmer can still confirm on screen. | Job screen (Operator) | WORKING | Athul |
| E3 | Safe login codes | Login codes die after 10 minutes or 3 wrong tries. Wait 30 seconds for a new one. | Farmer login | WORKING | Athul, Dhananjay |
| E4 | No double billing | Sending the same step twice, as phones do on a bad signal, bills only once. | Job screen (Operator) | WORKING | Athul |
| E5 | Role checks | Each role sees only its own pages, and the server checks again. Farmers see only their own data. | Any page | WORKING | Athul, Dhananjay |
| E6 | Real SMS, with a safety switch | Sends real SMS by one of 3 services. Off unless it is set up, and the made-up demo numbers never get a message. | Settings file on the server | WORKING when a service is set up. When off, messages are only saved in the app. | Dhananjay |
| E7 | Aadhaar privacy | Checks the number and keeps only the last 4 digits. | Profile (Farmer) | WORKING | Dhananjay |
| E8 | Scrambled passwords | Passwords are never stored as plain text. | Login | WORKING | Athul |
| E9 | Show or hide password | An eye button on every password box. | Login pages | WORKING | Dhananjay |
| E10 | Demo data label | A badge shows if the app is running on fake data, so nobody demos it by mistake. | Top bar | WORKING (hidden in normal use) | Dhananjay, Athul |

## F. Technical quality

| No. | Feature | What it does | Where to see it | Status | Built by |
|---|---|---|---|---|---|
| F1 | 113 automated tests | The computer checks the backend rules, including two people booking at once. | `backend/tests` (`npm test`) | WORKING | Athul |
| F2 | "A year at Dharti" test | Plays the whole year through the server and checks all 28 requirements. | `backend/scripts/e2e-year.ts` (`npm run e2e`) | WORKING. Last run 53 of 54 steps. The one failed step found clashing bookings in the demo data. | Athul |
| F3 | Farmer message test | Checks the text of every farmer message. | `backend/scripts/e2e-messages.ts` | **PARTIAL**: written and run, but not committed yet. | Athul |
| F4 | API contract | One document for every server address. A test compares real answers with it. | `API.md` | WORKING | Athul |
| F5 | Demo data | 40 villages, 150 farmers, 17 machines, 10 operators and 575 finished jobs. Safe to load again. | `npm run prisma:seed` | WORKING | Devika, Dhananjay |
| F6 | Clear error messages | Every form and every server address checks the input and says what is wrong. | All forms | WORKING | Athul, Dhananjay |

---

# Part 3. Special features, in demo order

| Order | Feature | Why it is special |
|---|---|---|
| 1 | ⭐ Missed call, instant reply (1.2) | A missed call used to be a lost customer. Now the farmer holds a token within seconds, before anyone calls back. |
| 2 | ⭐ Farmer portal (A1) | The farmer books without calling. It uses the same clash check as the office, so both can never sell the same slot. |
| 3 | ⭐ Ramu, the talking helper (A17) | Made for farmers who do not like typing. They talk to an old farmer, and he books the machine. |
| 4 | ⭐ No double booking (2.10) | It checks machine, tractor, operator and driving time together. Our test sends two identical bookings at the same moment, and only one wins. |
| 5 | ⭐ 100 mm rain trigger (2.1) | One rain entry gives times to all waiting farmers in fair order. Nobody can jump in by calling first. |
| 6 | ⭐ Job record with photo proof (3.1) | Meter photo, field photo and the farmer's own code end the "12 bigha or 3 acres" fight. The bill writes itself. |
| 7 | ⭐ Works with no signal (C1) | Fields have no network. The work is saved with its real time and billed once, even if it is sent twice. |
| 8 | ⭐ Waiting farmers moved and told (5.7) | One breakdown report finds other machines or new times for everyone waiting, and tells each farmer in Hindi. |
| 9 | ⭐ No-stubble certificate (A16) | Farmers caught burning stubble lose Kisan Samman Nidhi and MSP sales for a year. This gives them a record that their field was cleared without burning. |
| 10 | ⭐ Lost demand and payback (D1) | Most systems show what you earned. Ours also shows what you lost, and whether one more machine is worth buying. |

**Before the demo**

- Rain trigger: the demo data has no bookings waiting for rain. First make two soybean seed drill bookings with "Waiting for rain" in Indore, then add the rain.
- Voice features: use Chrome or Edge, and allow the microphone.

---

# Part 4. Numbers at a glance

| What | Number |
|---|---|
| Brief requirements covered | **28 / 28** on the server. **20** complete on screen, **8** with a missing screen part (Req 1, 3, 8, 11, 13, 18, 24, 28) |
| Total features in this list | **126** |
| From the problem statement (Part 1) | **51** |
| Extra features (Part 2) | **75** |
| Status | **109** working, **17** partial |
| Hindi message types | **17** (each also in English) |
| Languages | **6** |
| Screens | **42** |
| API endpoints (server addresses) | **118** |
| Database tables | **31** |
| Automated tests | **113**, plus the 54-step year test |

---

# Planned but not built

These are in the briefings or in `API.md`, but not in the code (or not on any screen).

**Not in the code at all**

- 3-day weather strip.
- Install the app on the phone (PWA, installable web page).
- Keyboard shortcuts.
- Screen to read the audit log.
- Download bookings as a CSV (spreadsheet file).
- One-click demo reset.
- Server version of "Optimise my day" (`/schedule/optimise`). The page works out the order by itself.
- Booking details page. The address `/bookings/...` shows only a placeholder.

**Ready on the server, but no screen yet**

- Group booking for a sarpanch, and the page for groups and their rates.
- "Move up" in the queue, with a reason.
- Operator leave.
- Straw reaper suggestions.
- Rain delay for a village.
- Who pays for stuck time.
- "Free now" panel and operator schedule.
- Attaching the WhatsApp voice file.
- Cancelling or moving a booking by staff.
- Adding a new staff member.
- Preview of what moves after a breakdown.
- Income and running cost for each single machine.
- Diesel leak summary for each machine (single fills are flagged on screen).
