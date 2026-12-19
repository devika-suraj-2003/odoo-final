# Dharti Agri Rentals - Pitch and Demo

**Presentation:** 5 slides, about 6 minutes 30 seconds total.  
**Demo mode:** frontend mock data. This is a working UI prototype, not proof of database persistence or a live backend integration.

## Slide 1 - The problem (40 seconds)

**On the slide**

- Farmers request machinery by phone, missed call, or voice note.
- Work is coordinated through diaries and informal follow-ups.
- Rain, travel time, machine availability, and payments make the schedule hard to track.

**Say**

"A farmer may call during a busy season and need a specific machine for a particular field. The team has to remember who called, where the field is, whether rain has arrived, and when the machine can get there. Dharti needs one clear workflow from the first request through the job and its bill."

## Slide 2 - The proposed solution (45 seconds)

**On the slide**

- One role-based workspace for farm-rental operations.
- Farmer, field, booking, schedule, and payment screens.
- English and Hindi interface.

**Say**

"Dharti Agri Rentals is a software prototype for bringing those daily operations into one place. The interface is organized around the work of the owner, manager, operator, and mechanic. The goal is to make the status of a request and its next step easier to see."

## Slide 3 - What the prototype demonstrates (60 seconds)

**On the slide**

- Booking form with Hindi voice-to-form assistance.
- Farmer and field selection, machine choice, date/time, and a cost summary.
- Existing management screens for today's work, requests, schedules, rain, and billing.

**Say**

"The browser prototype already has the booking workflow and supporting management screens. Voice input is intended to recognize a known farmer, village, machine, and date, then fill the same booking form a manager would use. The form remains the single booking workflow."

**Be clear**

"For this demo, data comes from the frontend mock mode. It is not being saved to the team's PostgreSQL database."

## Slide 4 - Live demonstration (3 minutes 10 seconds)

1. **0:00-0:25 - Sign in.** Open the frontend login and choose the owner or manager demo account.
2. **0:25-0:45 - Open booking.** Go to New Booking and point out the existing farmer/field, machine, time, and summary sections.
3. **0:45-1:35 - Use voice assistance.** In Chrome or Edge with microphone permission, say:  
   `शिवराम पटेल, सांवेर, कल सुबह 7 बजे रोटावेटर`  
   If speech recognition is unavailable, type the same sentence and press **Fill form**.
4. **1:35-2:10 - Review the result.** Show the recognized farmer, village, machine, date, and time. Confirm that the ordinary booking form is populated and inspect the selected field and price summary.
5. **2:10-2:35 - Confirm in prototype mode.** Submit only in mock mode and show the booking confirmation returned by the UI.
6. **2:35-3:00 - Show the management context.** Open the Today or Schedule screen to show the prototype's sample operational data.
7. **3:00-3:10 - Switch language.** Toggle English/Hindi and show that the interface labels change.

**Do not demonstrate the public queue as live data yet.** The frontend board is implemented against the contract, but the backend `GET /api/queue` endpoint is not implemented in the current workspace.

## Slide 5 - Benefits and conclusion (55 seconds)

**On the slide**

- Easier visibility into requests and bookings.
- A more legible schedule for people coordinating machines and operators.
- A familiar Hindi interface for the team's local workflow.

**Say**

"If connected to the completed backend and real operational data, this workflow can reduce repeated manual lookups and make follow-up easier. The current result is a prototype: the next integration step is completing the team-owned API endpoints, then verifying the seed data and end-to-end flows against PostgreSQL. Dharti's aim is simple: help the right machine reach the right field at the right time."

## Presenter notes

- Keep the demo in mock mode; do not claim that a booking or payment was persisted.
- The seed script has not been run against the database.
- The public queue requires Athul's backend endpoint before it can show live queue data.
- If the microphone is blocked, use the text-entry fallback rather than delaying the demo.
