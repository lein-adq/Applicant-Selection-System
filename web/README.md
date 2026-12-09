# web: HR frontend

Next.js 16 (App Router, Cache Components) + TypeScript + Tailwind 4 + shadcn/ui (Base UI) + Recharts + TanStack Query.

```bash
cp .env.example .env.local
npm install
npm run dev        # http://localhost:3000
npm run lint
npm run build
```

## Data

All data goes through the `Api` interface in `src/lib/api/client.ts`:

- `mock.ts`: synthetic demo data kept in `localStorage`. It enforces the same rules as the server (headcount cap, weights add up to 100, only ranked applicants can be selected). Sign in with any seeded HR email, for example `ana.torres@hr.local`, with no password. "Reset demo data" in the sidebar restores the seed.
- `http.ts`: the FastAPI service. Set `NEXT_PUBLIC_API_MODE=http`.

The contract is in [`docs/spec_frontend_api_contract.md`](../docs/spec_frontend_api_contract.md).

## Screens

| Route | What it is for |
| --- | --- |
| `/` | Inbox: every applicant email, with status, score and flags for missing data |
| `/positions` | Positions with selection progress, plus creating a position |
| `/positions/[id]` | Ranking (score breakdown chart, side-by-side comparison, capped selection), all applicants, scoring settings, job profile |
| `/applicants/[id]` | Score snapshot, evaluator justifications, documents, missing-documents draft |
| `/rules` | Learned rules awaiting HR review, plus approved and rejected rules |
| `/activity` | The audit log |
