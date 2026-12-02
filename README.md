# ORBITAL
Vanilla HTML/CSS/JS + Supabase (Auth, Postgres+RLS, Realtime, Storage). No build step.

## Setup
1. Create a project at supabase.com.
2. SQL Editor → paste and run `schema.sql` (tables, RLS, storage buckets/policies, realtime publication).
3. Authentication → Providers → Email. For quick testing, disable "Confirm email".
4. Project Settings → API → copy the Project URL and the **anon/publishable** key into `supabase.js`. Never use the service-role key.
5. Run locally: `npx serve .` (or `python3 -m http.server 8000`) and open the printed URL.
6. Create two accounts (use a private window for the second), search `@username`, and chat.

## Deploy
`git init && git add . && git commit -m "ORBITAL" && git push` to GitHub, then Vercel → Add New Project → import the repo (Framework: Other, no build command). Add your Vercel URL under Supabase → Authentication → URL Configuration.

## Notes / limitations
- Messages load the latest 50 (no "load older" button yet). Not end-to-end encrypted.
- Background images live in a public bucket under unguessable UUID names so recipients can load them; avatars bucket is ready but has no upload UI yet.
- Message edit/delete and persistent reactions on messages are enforced in RLS but have no UI yet; orbital reactions are broadcast-only.
- Your chosen bubble style is stored in the browser and saved onto each message you send.
