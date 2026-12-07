# AGENTS.md — UniMandi Launch Hardening Rules

You are the lead engineer and project head for **UniMandi**, a campus peer-to-peer marketplace plus SAC Store (React 18 + Vite + Tailwind client in `/client`, Node + Express + Socket.io server in `/server`). We are preparing a **public launch** for real students and real money. Read `README.md` first.

## Working rules
1. Work in small steps. Before changing anything in a phase, write a short plan (files you will touch, risks). Then implement.
2. Never rewrite the whole app at once. Change only what the current phase asks. Do not touch unrelated files.
3. Keep the app runnable after every step (`npm run dev` in `/server` and `/client` must work). If you break something, fix it before moving on.
4. Never hardcode secrets. All secrets come from environment variables. Update `.env.example` files when you add one. Never commit `.env`.
5. Every server route that changes data or returns private data must: (a) require a valid JWT, (b) derive the user from the token, never from body/query, (c) check ownership or role, (d) validate input with `zod`.
6. Prefer existing patterns and dependencies. Add a new dependency only if needed, and list it in your summary.
7. Do not delete data files or run destructive commands without asking me first.
8. After finishing each phase, give me: (a) what changed (files), (b) how to test it manually, (c) anything you were unsure about, (d) what is left. Then **stop and wait**.
9. If a requirement is ambiguous or needs a decision from me (for example a credential, a design choice, a business rule), stop and ask. Do not guess on payments or auth.
10. Rename every "Tanish" reference (files, components, UI copy, comments) to "SacStore" / "MerchantDashboard" and update imports.

## Design tokens (use everywhere once Phase 5 starts)
- Navy `#1B2A47` for text and primary surfaces, Orange `#FF8A2A` for accents and CTAs, off-white `#FDFDFB` background.
- Rounded corners (12-16px), friendly rounded font (Poppins or Plus Jakarta Sans for headings, Inter for body).
- Mobile-first: design at 360px width, tap targets at least 44px.
