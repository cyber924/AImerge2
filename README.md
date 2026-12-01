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
3. Apply migrations in order: `0001_initial.sql`, `0002_milo_agent.sql`, then `0003_ads_and_analytics.sql`.
4. The third migration adds the admin-managed article sidebar ads and page/ad analytics tables; it does not modify or import existing content.
5. Configure secrets in Cloudflare; never commit API keys.
6. Deploy with `npm run deploy`.

This project starts with a new, empty data model and does not connect to the original AIMerge Firebase/Vercel project.
