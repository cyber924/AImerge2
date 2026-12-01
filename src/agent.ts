import { currentUser } from "./auth";
import {findRelevantPublicImage} from "./gallery-match";
interface Env { DB:D1Database; GEMINI_API_KEY?:string; GEMINI_MODEL?:string }
const out=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"no-store"}});
const txt=(v:unknown,n=4000)=>typeof v==="string"?v.trim().slice(0,n):"";
const adminEmail="cyber924@naver.com";
async function answer(env:Env,prompt:string){if(!env.GEMINI_API_KEY||!env.GEMINI_MODEL)return "현재 AI 답변 기능이 설정되지 않았습니다. 관리자에게 Gemini 환경변수 설정을 요청해 주세요.";const model=env.GEMINI_MODEL.replace(/^models\//,"");const r=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent",{method:"POST",headers:{"content-type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:.45,maxOutputTokens:4096}})});if(!r.ok)throw Error("Gemini 호출 오류 "+r.status);const d=await r.json() as {candidates?:{content?:{parts?:{text?:string}[]}}[]};return d.candidates?.[0]?.content?.parts?.map(x=>x.text||"").join("").trim()||"답변을 생성하지 못했습니다.";}
export async function agentRoute(req:Request,env:Env):Promise<Response|null>{
 const u=new URL(req.url),p=u.pathname,m=req.method;if(!p.startsWith("/api/agent/"))return null;
 try{
 const user=await currentUser(req,env);const admin=!!user&&user.role==="admin"&&user.email===adminEmail;
 if(p==="/api/agent/conversations"&&m==="GET"){if(!user)return out({ok:true,data:[]});const r=await env.DB.prepare("SELECT id,title,mode,updated_at FROM agent_conversations WHERE user_id=? ORDER BY updated_at DESC LIMIT 50").bind(user.id).all();return out({ok:true,data:r.results});}
 if(p==="/api/agent/conversations"&&m==="POST"){if(!user)return out({ok:false,error:"대화 저장은 로그인 후 이용할 수 있습니다."},401);const id=crypto.randomUUID();await env.DB.prepare("INSERT INTO agent_conversations(id,user_id,title,mode) VALUES(?,?,?,?)").bind(id,user.id,"새 대화",admin?"admin":"public").run();return out({ok:true,id});}
 const messages=p.match(/^\/api\/agent\/conversations\/([a-f0-9-]+)\/messages$/);
 if(messages&&m==="GET"){if(!user)return out({ok:false,error:"로그인이 필요합니다."},401);const c=await env.DB.prepare("SELECT id FROM agent_conversations WHERE id=? AND user_id=?").bind(messages[1],user.id).first();if(!c)return out({ok:false,error:"대화가 없습니다."},404);const r=await env.DB.prepare("SELECT id,role,content,created_at FROM agent_messages WHERE conversation_id=? ORDER BY created_at ASC LIMIT 100").bind(messages[1]).all();return out({ok:true,data:r.results});}
 if(p==="/api/agent/memories"&&m==="GET"){if(!user)return out({ok:false,error:"로그인이 필요합니다."},401);const r=await env.DB.prepare("SELECT id,memory_type,memory_text,created_at FROM agent_memories WHERE user_id=? AND is_active=1 ORDER BY updated_at DESC LIMIT 100").bind(user.id).all();return out({ok:true,data:r.results});}
 if(p==="/api/agent/memories"&&m==="POST"){if(!user)return out({ok:false,error:"로그인이 필요합니다."},401);if(req.headers.get("origin")!==u.origin)return out({ok:false,error:"잘못된 요청입니다."},403);const b=await req.json() as Record<string,unknown>;const memory=txt(b.memory_text,500);if(memory.length<3)return out({ok:false,error:"기억 내용을 입력하세요."},400);const id=crypto.randomUUID();await env.DB.prepare("INSERT INTO agent_memories(id,user_id,memory_type,memory_text) VALUES(?,?,?,?)").bind(id,user.id,["preference","context","instruction"].includes(txt(b.memory_type,20))?txt(b.memory_type,20):"preference",memory).run();return out({ok:true,id});}
 const del=p.match(/^\/api\/agent\/memories\/([a-f0-9-]+)$/);if(del&&m==="DELETE"){if(!user)return out({ok:false,error:"로그인이 필요합니다."},401);if(req.headers.get("origin")!==u.origin)return out({ok:false,error:"잘못된 요청입니다."},403);await env.DB.prepare("UPDATE agent_memories SET is_active=0,updated_at=datetime('now') WHERE id=? AND user_id=?").bind(del[1],user.id).run();return out({ok:true});}
 if(p==="/api/agent/chat"&&m==="POST"){
  if(req.headers.get("origin")!==u.origin||!req.headers.get("content-type")?.startsWith("application/json"))return out({ok:false,error:"잘못된 요청입니다."},403);
  const b=await req.json() as Record<string,unknown>,message=txt(b.message,4000);if(message.length<1)return out({ok:false,error:"질문을 입력하세요."},400);
  let conversationId=txt(b.conversation_id,80);if(user){if(!conversationId){conversationId=crypto.randomUUID();await env.DB.prepare("INSERT INTO agent_conversations(id,user_id,title,mode) VALUES(?,?,?,?)").bind(conversationId,user.id,message.slice(0,48),admin?"admin":"public").run();}else{const c=await env.DB.prepare("SELECT id FROM agent_conversations WHERE id=? AND user_id=?").bind(conversationId,user.id).first();if(!c)return out({ok:false,error:"대화방을 확인할 수 없습니다."},404);}}
  const userMessageId=crypto.randomUUID();if(user)await env.DB.prepare("INSERT INTO agent_messages(id,conversation_id,user_id,role,content) VALUES(?,?,?,'user',?)").bind(userMessageId,conversationId,user.id,message).run();
  const words=message.split(/\s+/).filter(x=>x.length>1).slice(0,8),where=words.length?" AND ("+words.map(()=>"(t.title LIKE ? OR t.summary LIKE ?)").join(" OR ")+")":"";
  const searchArgs=words.flatMap(w=>["%"+w+"%","%"+w+"%"]);
  const found=await env.DB.prepare("SELECT t.id,t.title,t.summary,t.body_md,t.published_at,c.name category FROM topics t JOIN categories c ON c.id=t.category_id WHERE t.status='published'"+where+" ORDER BY t.published_at DESC LIMIT 6").bind(...searchArgs).all();
  let memoryText="";if(user){const mem=await env.DB.prepare("SELECT memory_text FROM agent_memories WHERE user_id=? AND is_active=1 ORDER BY updated_at DESC LIMIT 12").bind(user.id).all();memoryText=(mem.results||[]).map((x:any)=>x.memory_text).join("\n");}
  let reply="";let taskType="chat";
  if(/AIMerge의 주요 기능|AIMerge 주요 기능|주요 기능을 설명|플랫폼 기능을 설명|플랫폼 소개/.test(message)){
   reply="AIMerge는 AI 기반 지식·콘텐츠 플랫폼입니다.\n\n1. **주제별 콘텐츠 탐색** — AI·기술, 경제·트렌드, 시사·이슈, 여행·라이프, 건강·웰니스 등 분야별 콘텐츠를 탐색하고 상세 페이지에서 읽을 수 있습니다.\n2. **AI 브리핑** — 복잡한 이슈를 핵심과 맥락 중심으로 정리한 브리핑 콘텐츠를 제공합니다.\n3. **맞춤형 지식 발견** — 공개 콘텐츠를 검색하고 관심 분야의 인사이트를 찾아볼 수 있습니다.\n4. **데이터 인사이트** — 데이터와 차트를 통해 주요 흐름을 시각적으로 살펴보는 경험을 제공합니다.\n5. **마일로 에이전트** — AIMerge 사용법과 공개 콘텐츠에 관해 질문할 수 있는 통합형 AI 도우미입니다.\n\n**관리자 기능:** 권한이 부여된 관리자는 AI 콘텐츠 초안 생성, 콘텐츠 편집·발행, 운영 현황 확인 등 관리 작업을 수행할 수 있습니다. 방문자는 공개 콘텐츠와 공개 지식 모드만 이용할 수 있습니다.\n\n처음 이용하신다면 주제별 콘텐츠를 둘러보고, 궁금한 내용은 마일로에게 자연어로 질문해 보세요.";
  }
  else if(admin&&/(오늘의 콘텐츠|콘텐츠 2개|주제.*(생성|작성)|AI 브리핑 초안 생성|브리핑 초안 생성)/i.test(message)){
   taskType="content_generation";
   if(!env.GEMINI_API_KEY||!env.GEMINI_MODEL)throw Error("Cloudflare Workers에 GEMINI_API_KEY와 GEMINI_MODEL을 설정해야 콘텐츠를 생성할 수 있습니다. 오류 문구를 콘텐츠로 저장하지 않습니다.");
   const cats=await env.DB.prepare("SELECT id,name,slug FROM categories WHERE is_active=1 AND slug NOT IN ('ai-briefing','chart') ORDER BY sort_order").all<any>();
   const choices=(cats.results||[]).filter((x:any)=>x.name&&x.id);
   if(!choices.length)throw Error("사용 가능한 콘텐츠 카테고리가 없습니다.");
   const category=choices[Math.floor(Math.random()*choices.length)];
   const recent=await env.DB.prepare("SELECT title FROM topics ORDER BY created_at DESC LIMIT 40").all<any>();
   const recentTitles=(recent.results||[]).map((x:any)=>x.title).filter(Boolean);
   const topicRaw=await answer(env,"당신은 AIMerge 전문 편집장의 기획자입니다. 선택된 분야 '"+category.name+"'에서 오늘 발행할 가치가 있는 하나의 구체적이고 전문적인 콘텐츠 주제를 정하세요. 기존 제목과 겹치지 말고, 서로 다른 관점의 관련 기사 2개로 확장 가능한 상위 주제를 선택하세요. 실시간 사실이나 확인되지 않은 최신 수치를 지어내지 마세요. 다음 형식만 출력하세요.\nTOPIC: 주제 한 줄\nANGLE1: 첫 번째 콘텐츠의 차별화된 관점\nANGLE2: 두 번째 콘텐츠의 차별화된 관점\n기존 제목: "+recentTitles.join(" / "));
   if(topicRaw.startsWith("현재 AI 답변 기능이 설정되지 않았습니다."))throw Error(topicRaw);
   const topic=(topicRaw.match(/TOPIC:\s*([^\n]+)/i)?.[1]||"").trim();
   const angle1=(topicRaw.match(/ANGLE1:\s*([^\n]+)/i)?.[1]||"시장·산업 구조와 핵심 배경 분석").trim();
   const angle2=(topicRaw.match(/ANGLE2:\s*([^\n]+)/i)?.[1]||"향후 전망과 기업·소비자에 미치는 영향").trim();
   if(topic.length<5)throw Error("주제 생성 결과를 확인할 수 없어 저장하지 않았습니다.");
   const makeArticle=async(angle:string,index:number)=>{
    const prompt="당신은 AIMerge의 전문 매거진 편집자입니다. 한국어 전문 콘텐츠 한 편을 작성하세요.\n분야: "+category.name+"\n공통 주제: "+topic+"\n이 글의 차별화된 관점: "+angle+"\n다른 글과 제목·논지·사례가 겹치지 않게 하세요. 본문은 공백 포함 1,500~2,000자 정도로 충분히 작성하고, 독창적인 제목, 2~3문장 요약, Markdown 소제목 3개 이상을 포함하세요. 근거 없는 최신 수치·날짜·인용·출처를 만들지 마세요.\n아래 구분 표기를 사용하되, 표기 외의 설명은 쓰지 마세요.\n[제목]\n제목 한 줄\n[요약]\n요약 2~3문장\n[본문]\n본문 전체\n[태그]\n태그1, 태그2, 태그3";
    const raw=await answer(env,prompt);
    if(raw.startsWith("현재 AI 답변 기능이 설정되지 않았습니다."))throw Error(raw);
    const clean=raw.replace(/```(?:markdown|md|text)?/gi,"").replace(/```/g,"").trim();
    const section=(label:string,next:string[])=>{
     const escaped=label.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
     const stop=next.map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|");
     const re=new RegExp("(?:\\["+escaped+"\\]|"+escaped+"\\s*:)\\s*([\\s\\S]*?)(?=\\n\\s*(?:\\["+stop+"\\]|"+stop+"\\s*:)|$)","i");
     return (clean.match(re)?.[1]||"").trim();
    };
    let title=section("제목",["요약","본문","태그"]);
    let summary=section("요약",["본문","태그"]);
    let body=section("본문",["태그"]);
    let tags=section("태그",[]);
    if(!title)title=(clean.match(/^\s*#?\s*(?:제목\s*[:：]\s*)?([^\n#][^\n]{4,})/m)?.[1]||"").trim();
    if(!body){
     const bodyMatch=clean.match(/(?:^|\n)\s*(?:본문|내용)\s*[:：]?\s*\n?([\s\S]+)/i);
     body=(bodyMatch?.[1]||clean).trim();
     body=body.replace(/^\s*(?:제목|요약)\s*[:：][^\n]*\n?/i,"").replace(/^\s*\[[^\]]+\]\s*\n?/,"");
    }
    if(!summary&&body)summary=body.split(/(?<=[.!?다요])\s+/).slice(0,2).join(" ").slice(0,500);
    if(!title)title=topic+" — "+angle;
    if(!tags)tags=category.name+", 전문 분석, 인사이트";
    title=title.replace(/^["'「]|["'」]$/g,"").trim().slice(0,220);
    summary=summary.trim().slice(0,1200);
    body=body.replace(/^\s*\[본문\]\s*/i,"").trim().slice(0,60000);
    const headingCount=(body.match(/^#{1,3}\s+.+$/gm)||[]).length;
    if(title.length<5||summary.length<40||body.length<900||headingCount<2||/현재 AI 답변 기능이 설정되지 않았습니다|오류가 발생했습니다|생성할 수 없습니다/i.test(body)){
     console.error("MILO_ARTICLE_VALIDATION",JSON.stringify({index,titleLength:title.length,summaryLength:summary.length,bodyLength:body.length,headingCount,rawLength:raw.length}));
     throw Error("콘텐츠 "+index+" 생성 결과 검증 실패: 제목 "+title.length+"자, 요약 "+summary.length+"자, 본문 "+body.length+"자, 소제목 "+headingCount+"개입니다. 충분한 분량과 구조를 갖춘 원고만 발행합니다.");
    }
    return {title,summary,body,tags};
   };
   const articles=[await makeArticle(angle1,1),await makeArticle(angle2,2)];
   const norm=(v:string)=>v.toLocaleLowerCase().replace(/\\s|\\p{P}|\\p{S}/gu,"");
   if(norm(articles[0].title)===norm(articles[1].title))throw Error("두 콘텐츠 제목이 중복되어 발행을 중단했습니다.");
   const recentSet=new Set(recentTitles.map((x:string)=>norm(x)));
   if(articles.some(a=>recentSet.has(norm(a.title))))throw Error("최근 발행 콘텐츠와 제목이 중복되어 발행을 중단했습니다. 다시 생성해 주세요.");
   const image1=await findRelevantPublicImage(category.name,topic+" "+articles[0].title);
   const image2=await findRelevantPublicImage(category.name,topic+" "+articles[1].title,image1?[image1]:[]);
   const ids=[crypto.randomUUID(),crypto.randomUUID()];
   await env.DB.batch(articles.map((a,i)=>env.DB.prepare("INSERT INTO topics(id,author_id,category_id,title,slug,summary,body_md,cover_image_url,tags_json,difficulty,content_type,status,published_at) VALUES(?,?,?,?,?,?,?,?,?,?,'standard','published',datetime('now'))").bind(ids[i],user!.id,category.id,a.title,ids[i],a.summary,a.body,i===0?image1:image2,JSON.stringify(a.tags.split(",").map((x:string)=>x.trim()).filter(Boolean)), "advanced")));
   reply="오늘의 콘텐츠 2개를 생성하고 즉시 공개 발행했습니다.\n\n선정 분야: "+category.name+"\n공통 주제: "+topic+"\n\n1. "+articles[0].title+"\n2. "+articles[1].title+"\n\n두 콘텐츠가 공개 웹진에 게시되었습니다. 관리자 콘텐츠 관리에서 언제든 수정하거나 휴지통으로 이동할 수 있습니다.\n\n콘텐츠 ID\n1. "+ids[0]+"\n2. "+ids[1];
  }
  if(!reply&&admin&&/(플랫폼 현황|운영 현황|통계|콘텐츠 현황)/.test(message)){const [a,c,pub,draft,jobs]=await Promise.all([env.DB.prepare("SELECT count(*) n FROM users").first<any>(),env.DB.prepare("SELECT count(*) n FROM topics").first<any>(),env.DB.prepare("SELECT count(*) n FROM topics WHERE status='published'").first<any>(),env.DB.prepare("SELECT count(*) n FROM topics WHERE status='draft'").first<any>(),env.DB.prepare("SELECT count(*) n FROM ai_jobs WHERE status='failed'").first<any>()]);reply="AIMerge 운영 현황입니다.\n\n- 회원: "+a?.n+"명\n- 전체 콘텐츠: "+c?.n+"건\n- 공개 발행: "+pub?.n+"건\n- 임시저장: "+draft?.n+"건\n- 실패한 AI 작업: "+jobs?.n+"건";}
  else if(admin&&/발행\s+[a-f0-9-]{8,}/i.test(message)){const id=message.match(/발행\s+([a-f0-9-]{8,})/i)?.[1]||"";const r=await env.DB.prepare("UPDATE topics SET status='published',published_at=COALESCE(published_at,datetime('now')),updated_at=datetime('now') WHERE id=? AND status IN ('draft','scheduled')").bind(id).run();reply=r.meta.changes?"콘텐츠를 공개 발행했습니다. ID: "+id:"해당 ID의 임시저장 또는 예약 콘텐츠를 찾지 못했습니다.";}
  else if(admin&&/복구\\s+[a-f0-9-]{8,}/i.test(message)){taskType="content_restore";const id=message.match(/복구\\s+([a-f0-9-]{8,})/i)?.[1]||"";const r=await env.DB.prepare("UPDATE topics SET status='draft',updated_at=datetime('now') WHERE id=? AND status='trash'").bind(id).run();reply=r.meta.changes?"휴지통 콘텐츠를 임시저장 상태로 복구했습니다. ID: "+id:"해당 휴지통 콘텐츠를 찾지 못했습니다.";}
  else if(admin&&/수정\\s+[a-f0-9-]{8,}/i.test(message)){taskType="content_update";const id=message.match(/수정\\s+([a-f0-9-]{8,})/i)?.[1]||"";const current=await env.DB.prepare("SELECT title,summary,body_md,status FROM topics WHERE id=? AND status<>'trash'").bind(id).first<any>();if(!current)reply="수정할 콘텐츠를 찾지 못했습니다.";else{const title=message.match(/제목\\s*[:：]\\s*([^\\n]+)/i)?.[1]?.trim()||current.title;const summary=message.match(/요약\\s*[:：]\\s*([^\\n]+)/i)?.[1]?.trim()||current.summary;const body=message.match(/본문\\s*[:：]\\s*([\\s\\S]+)/i)?.[1]?.trim()||current.body_md;if(title===current.title&&summary===current.summary&&body===current.body_md)reply="수정할 내용을 찾지 못했습니다. '수정 "+id+" 제목: 새 제목 요약: 새 요약' 형식으로 요청해 주세요.";else{await env.DB.prepare("UPDATE topics SET title=?,summary=?,body_md=?,updated_at=datetime('now') WHERE id=?").bind(title.slice(0,220),summary.slice(0,1500),body.slice(0,60000),id).run();reply="콘텐츠를 수정했습니다. ID: "+id+"\\n새 제목: "+title;}}}
  else if(admin&&/(이미지 없는 콘텐츠|대표 이미지 연결|이미지 자동 연결)/.test(message)){taskType="image_maintenance";const rows=await env.DB.prepare("SELECT t.id,t.title,c.name category FROM topics t JOIN categories c ON c.id=t.category_id WHERE t.status='published' AND (t.cover_image_url IS NULL OR t.cover_image_url='') ORDER BY t.published_at DESC LIMIT 12").all<any>();let linked=0;const used:string[]=[];for(const row of rows.results||[]){const image=await findRelevantPublicImage(row.category,row.title,used);if(image){await env.DB.prepare("UPDATE topics SET cover_image_url=?,updated_at=datetime('now') WHERE id=? AND (cover_image_url IS NULL OR cover_image_url='')").bind(image,row.id).run();used.push(image);linked++;}}reply="대표 이미지 자동 연결을 완료했습니다.\\n대상: "+(rows.results||[]).length+"건\\n연결 성공: "+linked+"건\\n적합한 이미지가 없거나 연결되지 않은 콘텐츠는 기존 상태를 유지했습니다.";}
  else if(!reply&&admin&&/(기억해|이걸 기억|기억 저장)/.test(message)){const memory=message.replace(/^(마일로야[, ]*)?(기억해|이걸 기억해?|기억 저장)[:： ]*/,"").trim();if(memory.length<3)reply="기억할 내용을 '기억해: 경제 브리핑은 전문적인 문체로 작성'처럼 입력해 주세요.";else{await env.DB.prepare("INSERT INTO agent_memories(id,user_id,memory_type,memory_text) VALUES(?,?,'preference',?)").bind(crypto.randomUUID(),user!.id,memory.slice(0,500)).run();reply="요청하신 내용을 사용자 기억에 저장했습니다. 다음 대화부터 참고하겠습니다.";}}
  else if(admin&&/(휴지통|삭제)\s+[a-f0-9-]{8,}/i.test(message)){const id=message.match(/(?:휴지통|삭제)\s+([a-f0-9-]{8,})/i)?.[1]||"";const r=await env.DB.prepare("UPDATE topics SET status='trash',updated_at=datetime('now') WHERE id=? AND status<>'trash'").bind(id).run();reply=r.meta.changes?"콘텐츠를 휴지통으로 이동했습니다. 영구 삭제하지 않았습니다. ID: "+id:"해당 콘텐츠를 찾지 못했습니다.";}
  else if(!reply&&admin&&/(콘텐츠 목록|최근 콘텐츠|발행 목록)/.test(message)){const r=await env.DB.prepare("SELECT id,title,status,published_at FROM topics ORDER BY updated_at DESC LIMIT 12").all();reply="최근 콘텐츠 목록입니다.\n\n"+(r.results||[]).map((x:any)=>"- "+x.title+" ["+x.status+"] (ID: "+x.id+")").join("\n");}
  else if(!reply&&admin&&/(새 콘텐츠|초안 생성|콘텐츠 생성|원고 작성)/.test(message)){
   taskType="content_generation";
   const title=message.replace(/.*?(?:제목은|주제는|콘텐츠 생성|초안 생성|새 콘텐츠|원고 작성)\\s*/,"").slice(0,180).trim()||"마일로가 제안하는 신규 지식 콘텐츠";
   const generated=await answer(env,"당신은 AIMerge 전문 매거진 편집자입니다. 한국어 전문 콘텐츠를 작성하세요. 제목: "+title+". 요약 2~3문장과 본문 1,500~2,000자, Markdown 소제목 3개 이상을 작성하세요. 근거 없는 최신 사실이나 출처를 만들지 마세요. 형식: SUMMARY: 요약 / BODY: 본문");
   if(generated.startsWith("현재 AI 답변 기능이 설정되지 않았습니다."))throw Error(generated);
   const summary=(generated.match(/SUMMARY:\\s*([\\s\\S]*?)(?=BODY:|$)/i)?.[1]||"").trim().slice(0,1200);
   const body=(generated.split(/BODY:/i)[1]||"").trim();
   const headingCount=(body.match(/^#{1,3}\\s+.+$/gm)||[]).length;
   if(summary.length<40||body.length<900||headingCount<2)throw Error("콘텐츠 품질 검증 실패: 요약 "+summary.length+"자, 본문 "+body.length+"자, 소제목 "+headingCount+"개입니다. 불완전한 원고는 발행하지 않았습니다.");
   const duplicate=await env.DB.prepare("SELECT id FROM topics WHERE lower(trim(title))=lower(trim(?)) AND status<>'trash' LIMIT 1").bind(title).first();
   if(duplicate)throw Error("동일한 제목의 콘텐츠가 이미 있어 발행하지 않았습니다.");
   const cat=await env.DB.prepare("SELECT id,name FROM categories WHERE is_active=1 AND slug NOT IN ('ai-briefing','chart') ORDER BY sort_order LIMIT 1").first<any>();
   if(!cat)throw Error("사용 가능한 카테고리가 없습니다.");
   const image=await findRelevantPublicImage(cat.name,title),id=crypto.randomUUID();
   await env.DB.prepare("INSERT INTO topics(id,author_id,category_id,title,slug,summary,body_md,cover_image_url,content_type,status,published_at) VALUES(?,?,?,?,?,?,?,?, 'standard','published',datetime('now'))").bind(id,user!.id,cat.id,title,id,summary,body,image).run();
   reply="콘텐츠를 생성하고 품질 검증 후 즉시 공개 발행했습니다.\\n\\n제목: "+title+"\\n상태: 공개 발행\\n대표 이미지: "+(image?"관련 이미지 연결 완료":"적합한 공개 이미지 없음")+"\\n콘텐츠 ID: "+id+"\\n\\n공개 웹진에서 확인할 수 있으며, 관리자 콘텐츠 관리에서 수정할 수 있습니다.";
  }
  else if(!reply){
   const context=(found.results||[]).map((x:any)=>"제목: "+x.title+" / 분야: "+x.category+" / 요약: "+x.summary+" / 본문 일부: "+String(x.body_md||"").slice(0,1800)).join("\n\n");
   const history=user?await env.DB.prepare("SELECT role,content FROM agent_messages WHERE conversation_id=? ORDER BY created_at DESC LIMIT 8").bind(conversationId).all<any>():{results:[]};
   const historyText=(history.results||[]).reverse().map((x:any)=>x.role+": "+String(x.content||"").slice(0,900)).join("\n");
   const work=user&&admin?await env.DB.prepare("SELECT task_type,input_summary,result_summary FROM agent_runs WHERE user_id=? ORDER BY created_at DESC LIMIT 5").bind(user.id).all<any>():{results:[]};
   const workText=(work.results||[]).map((x:any)=>x.task_type+": "+x.input_summary+" => "+x.result_summary).join("\n");
   reply=await answer(env,"당신은 AIMerge의 통합 지식 에이전트 마일로입니다. 한국어로 정확하고 친절하게 답하세요. AIMerge에 대한 질문은 아래 플랫폼 지식과 공개 콘텐츠를 우선 근거로 삼고, 근거가 없으면 모른다고 말하세요. 방문자에게 관리자 기능이 있는 것처럼 안내하지 마세요. 관리자라도 콘텐츠 발행·삭제 같은 중대한 작업은 확인 절차가 필요합니다.\n저장된 사용자 선호(참고): "+memoryText+"\n최근 대화 이력:\n"+historyText+"\n관리자 최근 작업 이력:\n"+workText+"\n플랫폼 지식: AIMerge는 AI 기반 지식·브리핑·데이터 인사이트 플랫폼이며 Cloudflare Workers, D1, Gemini를 사용합니다.\n관련 공개 콘텐츠:\n"+(context||"관련 공개 콘텐츠 검색 결과 없음")+"\n\n사용자 질문: "+message);
  }
  if(user){const assistantId=crypto.randomUUID();await env.DB.prepare("INSERT INTO agent_messages(id,conversation_id,user_id,role,content) VALUES(?,?,?,'assistant',?)").bind(assistantId,conversationId,user.id,reply).run();await env.DB.prepare("UPDATE agent_conversations SET updated_at=datetime('now') WHERE id=?").bind(conversationId).run();await env.DB.prepare("INSERT INTO agent_runs(id,user_id,conversation_id,task_type,input_summary,result_summary) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,conversationId,taskType,message.slice(0,500),reply.slice(0,1000)).run();}
  return out({ok:true,reply,conversation_id:conversationId||null,sources:(found.results||[]).map((x:any)=>({id:x.id,title:x.title,category:x.category}))});
 }
 return null;
 }catch(e){console.error("agent API",e);return out({ok:false,error:e instanceof Error?e.message:"마일로 처리 중 오류가 발생했습니다."},500);}
}