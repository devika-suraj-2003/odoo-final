# CLAUDE.md - Dharti Agri Rentals (Odoo hackathon, 24 hours)

We are building a farm machinery rental management app for Dharti Agri Rentals (8 tractors, 5 seed drills, 2 harvesters, 2 straw reapers, small tools, 10 operators, 1,200 farmers, 40 villages near Indore). The full brief, table list and API rules are in docs/ (briefing PDF). Read it before any big change.

Stack: backend/ = Node + Express + TypeScript + Prisma + PostgreSQL, JWT auth, zod validation, multer uploads to backend/uploads. frontend/ = React + Vite + TS + shadcn (owned by Dhananjay).

Owners: Athul (me) = schema, auth, farmers/fields, booking engine, queue, rain, job record, breakdown reassignment. Gautham = ledger, tools, maintenance, diesel, pay, EMI, dashboard APIs in their own route files (routes/ledger.ts, tools.ts, maintenance.ts, diesel.ts, payroll.ts, finance.ts, dashboard.ts). Devika = prisma/seed.ts, Hindi templates (src/messages/templates.ts).

Rules:
- Schema and API.md are frozen after hour 1. If a change is needed, update both and tell me what changed.
- Every route validates input with zod and returns { error, details } with 400/401/403/404/409.
- Booking clash returns 409 with { error, details: { clash: { token, what, name, start, end, nextFree } } }.
- Money = integer rupees. Field area = acres (Decimal 2 places). Times UTC.
- Business logic lives in src/services/*.ts, routes stay thin. Write a test (vitest + supertest) for the clash check and the rain trigger.
- Every state change that creates a farmer message calls messageService.create(farmerId, event, vars) which renders Devika's Hindi template.
- Manager overrides (queue jump, manual price) must store a reason in AuditLog.
- Keep the app runnable: npm run dev must work after every commit.
- Do not add a Co-Authored-By trailer to commit messages.