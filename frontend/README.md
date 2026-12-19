# Dharti Agri Rentals: frontend

React + Vite + TypeScript + Tailwind v4 + shadcn/ui (new-york). Owner: Dhananjay.

## Run

```bash
npm install
cp .env.example .env      # VITE_USE_MOCK=true until Athul's API is up
npm run dev               # http://localhost:5173 (also on your Wi-Fi IP, for the operator phone)
```

Demo logins (mock mode, password `demo123`): use the four role buttons on the login page.

## Switch to the real API (hour 3)

Set `VITE_USE_MOCK=false` in `.env`. `src/api/api.ts` then calls `VITE_API_URL` (default `http://localhost:4000/api`).
Ask Devika to seed the same four demo phone numbers as `src/api/mock/data.ts`, or change the numbers there.

## Where things live

| Path | What |
| --- | --- |
| `src/api/api.ts` | Every backend call. Screens never call fetch/axios directly. |
| `src/api/mock/` | Mock data for hours 0 to 3 |
| `src/types.ts` | Types matching the shared table list. Update to match `schema.prisma` at hour 1. |
| `src/i18n/en.json`, `hi.json` | UI labels. Use `const { t } = useT()` and `t('nav.today')`. Devika fills in Hindi. |
| `src/auth/` | Login state, JWT in localStorage, `RequireRole` route guard |
| `src/layout/` | `AppShell` (sidebar + top bar), `PhoneShell` (operator, 420px), `nav.ts` (menu per role) |
| `src/components/ui/` | shadcn components |
| `src/components/` | `PageHeader`, `StatCard`, `StatusBadge`, `QueryState` (loading / error / empty) |
| `src/pages/` | One folder per module. `App.tsx` lists every route; placeholders get replaced one by one. |

## Adding shadcn components

`components.json` is set up, so on a machine with internet: `npx shadcn@latest add calendar popover checkbox` etc.

## Rules

- All labels through `t()`. All forms with zod, error under the field, Save disabled while saving.
- Lists use `QueryState` so every screen has skeletons, an error banner and an empty state.
- Money in whole rupees, shown with `formatRupees()`. Area in acres; convert with `bighaToAcres()`.
