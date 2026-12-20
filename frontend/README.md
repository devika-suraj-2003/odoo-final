# Dharti Agri Rentals: frontend

React + Vite + TypeScript + Tailwind v4 + shadcn/ui (new-york). Owner: Dhananjay.

## Run

```bash
npm install
cp .env.example .env      # real API; the backend must be running on port 4000
npm run dev               # http://localhost:5173 (also on your Wi-Fi IP, for the operator phone)
```

Staff logins from the seed (password `demo123`): 9000000001 owner, 9000000002 manager, 9000000003 operator, 9000000004 mechanic.

## Real API or demo data

The app uses the real API at `VITE_API_URL` (if empty: `/api`, which the dev server forwards to port 4000).
Only `VITE_USE_MOCK=true` in `.env` turns on the demo data; the top bar then shows a "Demo data" badge. Restart `npm run dev` after changing `.env`.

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
