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
    if (url.pathname === "/robots.txt" && request.method === "GET") {
      const nl = String.fromCharCode(10);\n      const body = ["User-agent: *","Allow: /","Disallow: /admin","Disallow: /login","Disallow: /register","Sitemap: " + url.origin + "/sitemap.xml"].join(nl) + nl;
      return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
    }
    if (url.pathname === "/sitemap.xml" && request.method === "GET") {
      try {
        const [topics, categories] = await Promise.all([
          env.DB.prepare("SELECT t.id,t.published_at,c.slug FROM topics t JOIN categories c ON c.id=t.category_id WHERE t.status='published' AND c.is_active=1 ORDER BY t.published_at DESC LIMIT 10000").all<{id:string;published_at:string|null;slug:string}>(),
          env.DB.prepare("SELECT slug FROM categories WHERE is_active=1 ORDER BY sort_order ASC").all<{slug:string}>()
        ]);
        const esc = (v:string) => v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
        const entries = new Map<string,string>();
        for (const c of categories.results || []) entries.set("/"+c.slug, "");
        for (const t of topics.results || []) entries.set("/"+t.slug+"/"+t.id, t.published_at || "");
        const urls = Array.from(entries.entries()).map(([path,lastmod]) => "<url><loc>"+esc(url.origin+path)+"</loc>"+(lastmod?"<lastmod>"+esc(new Date(lastmod.replace(" ","T")+"Z").toISOString().slice(0,10))+"</lastmod>":"")+"</url>").join("");
        const xml = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls+'</urlset>';
        return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
      } catch (error) {
        console.error("sitemap generation failed", error);
        return new Response("Sitemap temporarily unavailable", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
      }
    }
    if(url.pathname === "/api/gallery" && request.method === "GET") {
      try {
        const galleryUrl = new URL("https://imagehub-2vhv.vercel.app/api/public-gallery");
        const cursor = url.searchParams.get("cursor");
        if (cursor) galleryUrl.searchParams.set("cursor", cursor);
        const upstream = await fetch(galleryUrl.toString(), {
          headers: { "accept": "application/json" }
        });
        if (!upstream.ok) return json({ ok: false, error: "이미지 허브 목록 조회 실패 (" + upstream.status + ")" }, 502);
        const data: unknown = await upstream.json();
        return new Response(JSON.stringify({ ok: true, data }), {
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=120, s-maxage=300" }
        });
      } catch (error) {
        console.error("image gallery proxy", error);
        return json({ ok: false, error: "이미지 허브에 연결할 수 없습니다." }, 502);
      }
    }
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
