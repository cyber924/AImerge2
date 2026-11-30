# AIMerge 2

A clean-room rebuild. No legacy users, content, files, or database records are imported.

## Stack
- React 18 + Vite + TypeScript
- Cloudflare Workers (API + static assets)
- Cloudflare D1 (relational data)
- Optional R2 and KV
- Cron Triggers for scheduled jobs

## Local
`npm install` then `npm run dev`

## Validate
`npm run typecheck` and `npm run build`

## Cloudflare setup
1. Create a new D1 database.
2. Replace the placeholder `database_id` in `wrangler.toml`.
3. Apply `migrations/0001_initial.sql`.
4. Configure secrets in Cloudflare; never commit API keys.
5. Deploy with `npm run deploy`.

This project starts with a new, empty data model and does not connect to the original AIMerge Firebase/Vercel project.
