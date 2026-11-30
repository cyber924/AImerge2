/// <reference types="@cloudflare/workers-types" />

import { authRoute, currentUser } from './auth';
interface Env {
  ADMIN_SETUP_KEY?: string;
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
    if(url.pathname.startsWith("/api/admin/")) { const u=await currentUser(request,env); if(!u||u.role!=="admin"||u.email!=="cyber924@naver.com") return json({ok:false,error:"관리자 권한이 필요합니다."},403); if(url.pathname==="/api/admin/overview"&&request.method==="GET"){const [users,topics]=await Promise.all([env.DB.prepare("SELECT count(*) AS n FROM users").first(),env.DB.prepare("SELECT count(*) AS n FROM topics").first()]);return json({ok:true,users:users?.n,topics:topics?.n});} return json({ok:false,error:"not_found"},404); }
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
    if (url.pathname === "/api/topics" && request.method === "GET") {
      try {
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 12), 1), 50);
        const category = url.searchParams.get("category");
        const query = category
          ? "SELECT t.id,t.title,t.slug,t.summary,t.cover_image_url,t.published_at,t.view_count,c.name AS category_name,c.slug AS category_slug FROM topics t JOIN categories c ON c.id=t.category_id WHERE t.status='published' AND c.is_active=1 AND c.slug=? ORDER BY t.published_at DESC LIMIT ?"
          : "SELECT t.id,t.title,t.slug,t.summary,t.cover_image_url,t.published_at,t.view_count,c.name AS category_name,c.slug AS category_slug FROM topics t JOIN categories c ON c.id=t.category_id WHERE t.status='published' AND c.is_active=1 ORDER BY t.published_at DESC LIMIT ?";
        const statement = env.DB.prepare(query);
        const { results } = category ? await statement.bind(category, limit).all() : await statement.bind(limit).all();
        return json({ ok: true, data: results });
      } catch {
        return json({ ok: false, error: "database_not_ready" }, 503);
      }
    }
    if (url.pathname.startsWith("/api/")) return json({ ok: false, error: "not_found" }, 404);
    return env.ASSETS.fetch(request);
  },
  async scheduled(_controller: ScheduledController, _env: Env, _ctx: ExecutionContext): Promise<void> {
    // Scheduled publishing and AI queue processing will be introduced in a later milestone.
  }
} satisfies ExportedHandler<Env>;
