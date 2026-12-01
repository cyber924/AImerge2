/// <reference types="@cloudflare/workers-types" />

import { authRoute } from './auth';
import {contentRoute,publishDue} from './content';
import {agentRoute} from './agent';
interface Env {
  ADMIN_SETUP_KEY?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  DB: D1Database;
  ASSETS: Fetcher;
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if(url.pathname.startsWith("/api/auth/")) return authRoute(request,env);
    const agent=await agentRoute(request,env); if(agent)return agent;
    const result=await contentRoute(request,env); if(result)return result;
    if (url.pathname === "/api/health") {
      return json({ ok: true, service: "aimerge2-api", version: "0.1.0", timestamp: new Date().toISOString() });
    }
    if (url.pathname === "/api/categories" && request.method === "GET") {
      try {
        const { results } = await env.DB.prepare(
          "SELECT id,name,slug,description,icon,sort_order FROM categories WHERE is_active=1 ORDER BY sort_order ASC"
        ).all();
        return json({ ok: true, data: results });
      } catch {
        return json({ ok: false, error: "database_not_ready", message: "Apply migrations/0001_initial.sql to the new D1 database." }, 503);
      }
    }
    if (url.pathname.startsWith("/api/")) return json({ ok: false, error: "not_found" }, 404);
    return env.ASSETS.fetch(request);
  },
  async scheduled(_controller: ScheduledController, _env: Env, _ctx: ExecutionContext): Promise<void> {
    await publishDue(_env);
  }
} satisfies ExportedHandler<Env>;
