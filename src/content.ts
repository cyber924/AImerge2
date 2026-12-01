import {currentUser} from "./auth";
import {findRelevantPublicImage} from "./gallery-match";
interface Env {DB:D1Database;GEMINI_API_KEY?:string;GEMINI_MODEL?:string}
const json=(x:unknown,status=200)=>Response.json(x,{status,headers:{"cache-control":"no-store"}});
const str=(x:unknown,n=1000)=>typeof x==="string"?x.trim().slice(0,n):"";
const fields="t.id,t.title,t.summary,t.cover_image_url,t.published_at,t.view_count,t.content_type,t.difficulty,c.name category_name,c.slug category_slug";
const join=" FROM topics t JOIN categories c ON c.id=t.category_id ";
const publicWhere=" WHERE t.status='published' AND c.is_active=1 ";
async function gemini(env:Env,prompt:string){if(!env.GEMINI_API_KEY||!env.GEMINI_MODEL)throw Error("Cloudflare에 GEMINI_API_KEY 및 GEMINI_MODEL을 설정하세요.");const model=env.GEMINI_MODEL.replace(/^models\//,"");if(!/^gemini-[a-z0-9.-]+$/.test(model))throw Error("모델명 오류");const r=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent",{method:"POST",headers:{"content-type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:"application/json",maxOutputTokens:8192}})});if(!r.ok)throw Error("Gemini 호출 실패: "+r.status);const d=await r.json() as {candidates?:{content?:{parts?:{text?:string;thought?:boolean}[]}}[]};return JSON.parse(d.candidates?.[0]?.content?.parts?.filter(x=>!x.thought).map(x=>x.text||"").join("")||"") as Record<string,unknown>;}
export async function contentRoute(req:Request,env:Env):Promise<Response|null>{const u=new URL(req.url),p=u.pathname,m=req.method;try{
if(p==="/api/ads/article-sidebar"&&m==="GET"){
 const now=new Date().toISOString().slice(0,19).replace("T"," ");
 const ad=await env.DB.prepare("SELECT id,name,title,description,image_url,target_url FROM advertisements WHERE placement='article_sidebar' AND status='active' AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>=?) ORDER BY sort_order ASC,created_at DESC LIMIT 1").bind(now,now).first<{id:string;name:string;title:string;description:string;image_url:string|null;target_url:string|null}>();
 if(!ad)return json({ok:true,data:null});
 await env.DB.batch([env.DB.prepare("UPDATE advertisements SET impressions=impressions+1 WHERE id=?").bind(ad.id),env.DB.prepare("INSERT INTO analytics_events(id,event_type,ad_id) VALUES(?,'ad_impression',?)").bind(crypto.randomUUID(),ad.id)]);
 return json({ok:true,data:ad});
}
if(p==="/api/ads/click"&&m==="POST"){
 if(req.headers.get("origin")!==u.origin||!req.headers.get("content-type")?.startsWith("application/json"))return json({ok:false,error:"잘못된 요청입니다."},403);
 const b=await req.json() as Record<string,unknown>,adId=str(b.ad_id,80);
 if(!adId)return json({ok:false,error:"광고 정보가 없습니다."},400);
 await env.DB.batch([env.DB.prepare("UPDATE advertisements SET clicks=clicks+1 WHERE id=? AND status='active'").bind(adId),env.DB.prepare("INSERT INTO analytics_events(id,event_type,ad_id) VALUES(?,'ad_click',?)").bind(crypto.randomUUID(),adId)]);
 return json({ok:true});
}
if(p==="/api/topics"&&m==="GET"){const c=str(u.searchParams.get("category"),80),type=str(u.searchParams.get("type"),20),q=str(u.searchParams.get("q"),100),page=Math.min(10000,Math.max(1,parseInt(u.searchParams.get("page")||"1")||1)),limit=Math.min(50,Math.max(1,parseInt(u.searchParams.get("limit")||"12")||12));const w=publicWhere+(c?" AND c.slug=?":"")+(type?" AND t.content_type=?":"")+(q?" AND (t.title LIKE ? OR t.summary LIKE ?)":"");const args=[...(c?[c]:[]),...(type?[type]:[]),...(q?["%"+q+"%","%"+q+"%"]:[])];const [r,n]=await Promise.all([env.DB.prepare("SELECT "+fields+join+w+" ORDER BY t.published_at DESC,t.id LIMIT ? OFFSET ?").bind(...args,limit,(page-1)*limit).all(),env.DB.prepare("SELECT count(*) n"+join+w).bind(...args).first()]);return json({ok:true,data:r.results,total:n?.n});}
const detail=p.match(/^\/api\/topics\/([a-zA-Z0-9-]+)$/);if(detail&&m==="GET"){await env.DB.batch([env.DB.prepare("UPDATE topics SET view_count=view_count+1 WHERE id=? AND status='published'").bind(detail[1]),env.DB.prepare("INSERT INTO analytics_events(id,event_type,topic_id,referrer) SELECT ?,'page_view',id,? FROM topics WHERE id=? AND status='published'").bind(crypto.randomUUID(),str(req.headers.get("referer"),500),detail[1])]);const row=await env.DB.prepare("SELECT "+fields+",t.body_md,t.tags_json"+join+publicWhere+" AND t.id=?").bind(detail[1]).first();if(!row)return json({ok:false,error:"콘텐츠가 없습니다."},404);return json({ok:true,data:row});}
// Public engagement: comments, likes and ratings
const interaction=p.match(/^\/api\/topics\/([a-zA-Z0-9-]+)\/(comments|like|rating|interactions)$/);
if(interaction){
 const topicId=interaction[1],kind=interaction[2];
 const topic=await env.DB.prepare("SELECT id FROM topics WHERE id=? AND status='published'").bind(topicId).first();
 if(!topic)return json({ok:false,error:"콘텐츠가 없습니다."},404);
 if(kind==="interactions"&&m==="GET"){
  const viewer=await currentUser(req,env);
  const [comments,likes,rating,myLike]=await Promise.all([
   env.DB.prepare("SELECT c.id,c.body,c.created_at,u.display_name FROM comments c JOIN users u ON u.id=c.user_id WHERE c.topic_id=? AND c.status='visible' ORDER BY c.created_at DESC LIMIT 50").bind(topicId).all(),
   env.DB.prepare("SELECT count(*) n FROM likes WHERE topic_id=?").bind(topicId).first<{n:number}>(),
   env.DB.prepare("SELECT avg(score) average,count(*) n FROM ratings WHERE topic_id=?").bind(topicId).first<{average:number|null;n:number}>(),
   viewer?env.DB.prepare("SELECT topic_id FROM likes WHERE topic_id=? AND user_id=?").bind(topicId,viewer.id).first():Promise.resolve(null)
  ]);
  return json({ok:true,comments:comments.results,likes:likes?.n||0,liked:!!myLike,rating:rating?.average||0,ratingCount:rating?.n||0});
 }
 const user=await currentUser(req,env);
 if(!user)return json({ok:false,error:"로그인 후 이용할 수 있습니다."},401);
 if(m!=="POST"||req.headers.get("origin")!==u.origin||!req.headers.get("content-type")?.startsWith("application/json"))return json({ok:false,error:"잘못된 요청입니다."},403);
 const b=await req.json() as Record<string,unknown>;
 if(kind==="comments"){
  const body=str(b.body,2000);if(body.length<2)return json({ok:false,error:"댓글을 2자 이상 입력하세요."},400);
  const id=crypto.randomUUID();
  await env.DB.batch([
   env.DB.prepare("INSERT INTO comments(id,topic_id,user_id,body) VALUES(?,?,?,?)").bind(id,topicId,user.id,body),
   env.DB.prepare("UPDATE topics SET comment_count=comment_count+1 WHERE id=?").bind(topicId)
  ]);
  return json({ok:true,id});
 }
 if(kind==="like"){
  const old=await env.DB.prepare("SELECT topic_id FROM likes WHERE topic_id=? AND user_id=?").bind(topicId,user.id).first();
  if(old){await env.DB.prepare("DELETE FROM likes WHERE topic_id=? AND user_id=?").bind(topicId,user.id).run();return json({ok:true,liked:false});}
  await env.DB.prepare("INSERT INTO likes(topic_id,user_id) VALUES(?,?)").bind(topicId,user.id).run();
  return json({ok:true,liked:true});
 }
 if(kind==="rating"){
  const score=Math.floor(Number(b.score));if(score<1||score>5)return json({ok:false,error:"평점은 1~5점으로 입력하세요."},400);
  await env.DB.prepare("INSERT INTO ratings(topic_id,user_id,score) VALUES(?,?,?) ON CONFLICT(topic_id,user_id) DO UPDATE SET score=excluded.score,created_at=datetime('now')").bind(topicId,user.id,score).run();
  return json({ok:true});
 }
}

if(!p.startsWith("/api/admin/"))return null;
const user=await currentUser(req,env);if(!user||user.role!=="admin"||user.email!=="cyber924@naver.com")return json({ok:false,error:"관리자 권한이 필요합니다."},403);
if(m!=="GET"&&(req.headers.get("origin")!==u.origin||!req.headers.get("content-type")?.startsWith("application/json")))return json({ok:false,error:"잘못된 요청입니다."},403);
if(p==="/api/admin/overview"&&m==="GET"){const a=await Promise.all(["SELECT count(*) n FROM users","SELECT count(*) n FROM topics","SELECT count(*) n FROM topics WHERE status='published'","SELECT count(*) n FROM topics WHERE status='draft'","SELECT count(*) n FROM topics WHERE status='trash'","SELECT coalesce(sum(view_count),0) n FROM topics","SELECT count(*) n FROM analytics_events WHERE event_type='page_view' AND created_at>=datetime('now','-30 days')","SELECT count(*) n FROM advertisements WHERE status='active'","SELECT coalesce(sum(impressions),0) n FROM advertisements","SELECT coalesce(sum(clicks),0) n FROM advertisements","SELECT count(*) n FROM topics WHERE status='scheduled'"].map(q=>env.DB.prepare(q).first()));return json({ok:true,users:a[0]?.n,topics:a[1]?.n,published:a[2]?.n,drafts:a[3]?.n,trash:a[4]?.n,totalViews:a[5]?.n,views30d:a[6]?.n,activeAds:a[7]?.n,adImpressions:a[8]?.n,adClicks:a[9]?.n,scheduled:a[10]?.n,aiConfigured:!!(env.GEMINI_API_KEY&&env.GEMINI_MODEL)});}
if(p==="/api/admin/ads"&&m==="GET"){
 const r=await env.DB.prepare("SELECT * FROM advertisements ORDER BY sort_order ASC,created_at DESC").all();
 return json({ok:true,data:r.results});
}
if(p==="/api/admin/ads"&&m==="POST"){
 const b=await req.json() as Record<string,unknown>;
 const id=str(b.id,80)||crypto.randomUUID(),name=str(b.name,120),title=str(b.title,180),description=str(b.description,500),image=str(b.image_url,2000),target=str(b.target_url,2000),status=str(b.status,20),placement=str(b.placement,40)||"article_sidebar",sort=Math.max(0,Math.min(999,Number(b.sort_order)||0));
 if(!name||!title||!["draft","active","paused","archived"].includes(status)||placement!=="article_sidebar")return json({ok:false,error:"광고명, 제목, 상태를 확인하세요."},400);
 if(image&&!/^https:\/\//i.test(image))return json({ok:false,error:"이미지 주소는 HTTPS URL이어야 합니다."},400);
 if(target&&!/^https:\/\//i.test(target))return json({ok:false,error:"연결 주소는 HTTPS URL이어야 합니다."},400);
 const starts=str(b.starts_at,40)||null,ends=str(b.ends_at,40)||null;
 if(starts&&ends&&starts>=ends)return json({ok:false,error:"종료일은 시작일 이후여야 합니다."},400);
 await env.DB.prepare("INSERT INTO advertisements(id,name,title,description,image_url,target_url,placement,status,starts_at,ends_at,sort_order,updated_at) VALUES(?,?,?,?,?,?,'article_sidebar',?,?,?, ?,datetime('now')) ON CONFLICT(id) DO UPDATE SET name=excluded.name,title=excluded.title,description=excluded.description,image_url=excluded.image_url,target_url=excluded.target_url,status=excluded.status,starts_at=excluded.starts_at,ends_at=excluded.ends_at,sort_order=excluded.sort_order,updated_at=datetime('now')").bind(id,name,title,description,image||null,target||null,status,starts,ends,sort).run();
 return json({ok:true,id});
}
const adDelete=p.match(/^\/api\/admin\/ads\/([a-zA-Z0-9-]+)$/);
if(adDelete&&m==="DELETE"){await env.DB.prepare("DELETE FROM advertisements WHERE id=?").bind(adDelete[1]).run();await env.DB.prepare("DELETE FROM analytics_events WHERE ad_id=?").bind(adDelete[1]).run();return json({ok:true});}
if(p==="/api/admin/analytics"&&m==="GET"){
 const [daily,top,adStats,totals]=await Promise.all([
  env.DB.prepare("SELECT substr(created_at,1,10) day,count(*) views FROM analytics_events WHERE event_type='page_view' AND created_at>=datetime('now','-13 days') GROUP BY day ORDER BY day").all(),
  env.DB.prepare("SELECT t.id,t.title,t.view_count,c.name category_name,c.slug category_slug FROM topics t JOIN categories c ON c.id=t.category_id WHERE t.status='published' ORDER BY t.view_count DESC LIMIT 8").all(),
  env.DB.prepare("SELECT id,name,title,impressions,clicks,CASE WHEN impressions>0 THEN round(clicks*100.0/impressions,2) ELSE 0 END ctr FROM advertisements ORDER BY impressions DESC LIMIT 8").all(),
  env.DB.prepare("SELECT count(*) views FROM analytics_events WHERE event_type='page_view' AND created_at>=datetime('now','-30 days')").first()
 ]);
 return json({ok:true,daily:daily.results,top:top.results,ads:adStats.results,views30d:totals?.views||0});
}
if(p==="/api/admin/scheduled"&&m==="GET"){
 const r=await env.DB.prepare("SELECT "+fields+",t.scheduled_at,t.status,t.category_id,t.body_md,t.tags_json"+join+" WHERE t.status='scheduled' ORDER BY t.scheduled_at ASC LIMIT 100").all();
 return json({ok:true,data:r.results});
}
if(p==="/api/admin/topics"&&m==="GET"){const page=Math.max(1,parseInt(u.searchParams.get("page")||"1")||1),q=str(u.searchParams.get("q"),100),status=str(u.searchParams.get("status"),20);const w=" WHERE 1=1"+(status?" AND t.status=?":"")+(q?" AND t.title LIKE ?":"");const args=[...(status?[status]:[]),...(q?["%"+q+"%"]:[])];const [r,n]=await Promise.all([env.DB.prepare("SELECT "+fields+",t.status,t.category_id,t.body_md,t.tags_json,t.scheduled_at"+join+w+" ORDER BY t.updated_at DESC,t.id LIMIT 30 OFFSET ?").bind(...args,(page-1)*30).all(),env.DB.prepare("SELECT count(*) n"+join+w).bind(...args).first()]);return json({ok:true,data:r.results,total:n?.n});}
if(p==="/api/admin/topics"&&m==="POST"){const b=await req.json() as Record<string,unknown>;const title=str(b.title,220),body=str(b.body_md,60000),summary=str(b.summary,1500),cat=str(b.category_id,80),type=str(b.content_type,20),difficulty=str(b.difficulty,20),status=str(b.status,20),id=str(b.id,80)||crypto.randomUUID(),image=str(b.cover_image_url,2000),tags=JSON.stringify(str(b.tags,500).split(",").map(x=>x.trim()).filter(Boolean).slice(0,15));if(!title||!body||!["standard","pro","briefing"].includes(type)||!["beginner","advanced","expert"].includes(difficulty)||!["draft","published","scheduled"].includes(status))return json({ok:false,error:"제목, 본문, 유형과 발행 상태를 확인하세요."},400);if(image&&!/^https:\/\//i.test(image))return json({ok:false,error:"HTTPS 이미지 주소를 입력하세요."},400);if(!await env.DB.prepare("SELECT id FROM categories WHERE id=? AND is_active=1").bind(cat).first())return json({ok:false,error:"카테고리를 선택하세요."},400);let scheduled:string|null=null;if(status==="scheduled"){const date=new Date(str(b.scheduled_at,50));if(!Number.isFinite(date.getTime())||date.getTime()<=Date.now())return json({ok:false,error:"미래의 예약 시간을 지정하세요."},400);scheduled=date.toISOString().slice(0,19).replace("T"," ");}if(b.id){const r=await env.DB.prepare("UPDATE topics SET title=?,summary=?,body_md=?,category_id=?,content_type=?,difficulty=?,status=?,cover_image_url=?,tags_json=?,scheduled_at=?,published_at=CASE WHEN ?='published' THEN COALESCE(published_at,datetime('now')) ELSE NULL END,updated_at=datetime('now') WHERE id=?").bind(title,summary,body,cat,type,difficulty,status,image||null,tags,scheduled,status,id).run();if(!r.meta.changes)return json({ok:false,error:"수정 대상 없음"},404);}else await env.DB.prepare("INSERT INTO topics(id,author_id,category_id,title,slug,summary,body_md,cover_image_url,tags_json,difficulty,content_type,status,scheduled_at,published_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,CASE WHEN ?='published' THEN datetime('now') ELSE NULL END)").bind(id,user.id,cat,title,id,summary,body,image||null,tags,difficulty,type,status,scheduled,status).run();return json({ok:true,id});}
if(p==="/api/admin/bulk"&&m==="POST"){const b=await req.json() as {ids?:unknown;action?:string};const ids=Array.isArray(b.ids)?[...new Set(b.ids.filter((x):x is string=>typeof x==="string"&&/^[a-zA-Z0-9-]{1,80}$/.test(x)))].slice(0,90):[];const permanent=b.action==="delete_permanently";const status=b.action==="restore"?"draft":b.action==="publish"?"published":b.action==="trash"?"trash":null;if(!ids.length||(!status&&!permanent))return json({ok:false,error:"항목과 작업을 선택하세요."},400);const placeholders=ids.map(()=>"?").join(",");if(permanent){const trashRows=await env.DB.prepare("SELECT id FROM topics WHERE status='trash' AND id IN ("+placeholders+")").bind(...ids).all<{id:string}>();const trashIds=trashRows.results.map(x=>x.id);if(!trashIds.length)return json({ok:false,error:"휴지통에서 삭제할 콘텐츠를 찾지 못했습니다."},404);const trashMarks=trashIds.map(()=>"?").join(",");await env.DB.batch([env.DB.prepare("DELETE FROM activity_events WHERE entity_type='topic' AND entity_id IN ("+trashMarks+")").bind(...trashIds),env.DB.prepare("DELETE FROM topics WHERE status='trash' AND id IN ("+trashMarks+")").bind(...trashIds)]);return json({ok:true,deleted:trashIds.length});}await env.DB.prepare("UPDATE topics SET status=?,scheduled_at=NULL,published_at=CASE WHEN ?='published' THEN COALESCE(published_at,datetime('now')) ELSE NULL END,updated_at=datetime('now') WHERE id IN ("+placeholders+")").bind(status,status,...ids).run();return json({ok:true});}
if(p==="/api/admin/ai/titles"&&m==="POST"){const b=await req.json() as Record<string,unknown>;const count=Math.floor(Math.min(2,Math.max(1,Number(b.count)||2)));const recent=await env.DB.prepare("SELECT title FROM topics ORDER BY created_at DESC LIMIT 60").all();const a=await gemini(env,"한국어 지식 매거진 주제 "+count+"개. 분야:"+str(b.category)+" 키워드:"+str(b.keyword)+" 유형:"+str(b.type)+" 난이도:"+str(b.difficulty)+" 기존 제목 중복 금지:"+JSON.stringify(recent.results)+" JSON {titles:[{title,summary}]} 반환. 확인되지 않은 최신 정보 금지.");const titles=Array.isArray(a.titles)?a.titles.slice(0,count).map(x=>({title:str(x?.title,220),summary:str(x?.summary,1000)})).filter(x=>x.title):[];if(!titles.length)throw Error("주제 생성 결과 없음");return json({ok:true,data:titles});}
if(p==="/api/admin/ai/body"&&m==="POST"){
 const b=await req.json() as Record<string,unknown>,title=str(b.title,220),category=str(b.category,80),type=str(b.type,20),difficulty=str(b.difficulty,20);
 if(!title||!category)return json({ok:false,error:"주제와 분야를 입력하세요."},400);
 const input=JSON.stringify({title,category,type,difficulty,version:2,model:env.GEMINI_MODEL});
 const validate=(data:Record<string,unknown>)=>{
  const summary=str(data.summary,1500),body=str(data.body_md,60000),headingCount=(body.match(/^#{1,3}\\s+.+$/gm)||[]).length;
  if(summary.length<40)throw Error("요약 품질 검증 실패: 최소 40자 이상의 요약이 필요합니다.");
  if(body.length<900)throw Error("본문 품질 검증 실패: "+body.length+"자입니다. 최소 900자 이상의 전문 원고를 생성해야 합니다.");
  if(headingCount<2)throw Error("본문 품질 검증 실패: Markdown 소제목이 2개 이상 필요합니다.");
  if(/현재 AI 답변 기능이 설정되지 않았습니다|오류가 발생했습니다|내용을 생성할 수 없습니다|\\{\\s*\\"summary\\"/i.test(body))throw Error("오류 안내문 또는 JSON 조각이 본문에 포함되어 발행할 수 없습니다.");
  return {summary,body_md:body,tags:Array.isArray(data.tags)?data.tags.map(x=>str(x,60)).filter(Boolean).join(", "):str(data.tags,500),cover_image_url:str(data.cover_image_url,2000)};
 };
 const cached=await env.DB.prepare("SELECT result_json FROM ai_jobs WHERE job_type='body' AND input_json=? AND status='succeeded' ORDER BY created_at DESC LIMIT 1").bind(input).first<{result_json:string}>();
 if(cached){try{const data=validate(JSON.parse(cached.result_json) as Record<string,unknown>);if(!data.cover_image_url)data.cover_image_url=await findRelevantPublicImage(category,title)||"";return json({ok:true,data,cached:true});}catch{/* discard old low-quality cache and regenerate */}}
 const id=crypto.randomUUID();
 await env.DB.prepare("INSERT INTO ai_jobs(id,requested_by,job_type,status,input_json,model,attempts,started_at) VALUES(?,?,'body','running',?,?,1,datetime('now'))").bind(id,user.id,input,env.GEMINI_MODEL||null).run();
 try{
  const a=await gemini(env,"당신은 AIMerge 전문 매거진의 편집자입니다. 한국어 전문 콘텐츠를 작성하세요. 제목:"+title+" 분야:"+category+" 유형:"+type+" 난이도:"+difficulty+". 요약은 2~3문장, 본문은 공백 포함 1,500~2,000자, Markdown 소제목 3개 이상을 작성하세요. 도입-핵심 분석-실무적 시사점-결론의 흐름을 갖추세요. 사실과 해석을 구분하고 확인하지 않은 출처·날짜·수치·인용을 만들지 마세요. JSON {summary:string,body_md:string,tags:string[]}만 반환하세요.");
  const data=validate(a);
  const duplicate=await env.DB.prepare("SELECT id FROM topics WHERE lower(trim(title))=lower(trim(?)) AND status<>'trash' LIMIT 1").bind(title).first();
  if(duplicate)throw Error("중복 콘텐츠 검증 실패: 동일한 제목이 이미 등록되어 있습니다.");
  data.cover_image_url=await findRelevantPublicImage(category,title)||"";
  await env.DB.prepare("UPDATE ai_jobs SET status='succeeded',result_json=?,completed_at=datetime('now') WHERE id=?").bind(JSON.stringify(data),id).run();
  return json({ok:true,data});
 }catch(e){await env.DB.prepare("UPDATE ai_jobs SET status='failed',error_message=?,completed_at=datetime('now') WHERE id=?").bind(e instanceof Error?e.message:"오류",id).run();throw e;}
}
if(p==="/api/admin/users"&&m==="GET"){const r=await env.DB.prepare("SELECT id,email,display_name,role,status,points,level,created_at FROM users ORDER BY created_at DESC LIMIT 100").all();return json({ok:true,data:r.results});}

return json({ok:false,error:"없는 API"},404);
}catch(e){console.error("content API",e);return json({ok:false,error:e instanceof Error&&p.startsWith("/api/admin/ai/")?e.message:"처리 중 오류가 발생했습니다."},500);}}
export async function publishDue(env:Env){await env.DB.prepare("UPDATE topics SET status='published',published_at=datetime('now'),updated_at=datetime('now') WHERE status='scheduled' AND scheduled_at<=datetime('now')").run();}
