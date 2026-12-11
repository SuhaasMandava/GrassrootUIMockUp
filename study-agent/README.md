# Study Agent

Chat-only study scheduler, built to be moved into Grassroot later.

## Run
1. Put a Gemini API key (or any OpenAI-compatible endpoint) in `.env.local`. See `.env.example`.
2. `npm install`, then `npm run dev`, then open http://localhost:3000

`npm test` runs the planner and agent tests. `npm run typecheck` checks types.

## Moving into Grassroot
- Copy `src/feature` as is.
- Replace `src/adapters/auth.ts`, `db.ts` and `llm.ts` with Grassroot's.
- Copy `app/api/scheduler` and render `<StudyAgent />`.

## Google Calendar
Create a Google Cloud OAuth client (web), enable the Calendar API, add yourself as a test user,
set the redirect URI to `http://localhost:3000/api/scheduler/google/callback`,
and put the id and secret in `.env.local`.

## Not built yet
Daily digest and at-risk notifications, noticing blocks dragged in Google Calendar, Apple Calendar,
learning from past behavior (events are logged for it). Dev storage is a JSON file in `.data/`,
and there is no real login: don't deploy this as is.
