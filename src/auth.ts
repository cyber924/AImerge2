/// <reference types="@cloudflare/workers-types" />
export interface AuthEnv { DB:D1Database; ADMIN_SETUP_KEY?:string }
type User={id:string;email:string;display_name:string;role:string;status:string;password_hash:string};
const adminEmail="cyber924@naver.com";
const enc=new TextEncoder();
const hex=(a:ArrayBuffer|Uint8Array)=>Array.from(new Uint8Array(a)).map(x=>x.toString(16).padStart(2,"0")).join("");
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const sha=async(s:string)=>hex(await crypto.subtle.digest("SHA-256",enc.encode(s)));
async function hashPassword(password:string,salt:string){const key=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveBits"]);return hex(await crypto.subtle.deriveBits({name:"PBKDF2",salt:enc.encode(salt),iterations:100000,hash:"SHA-256"},key,256));}
function equal(a:string,b:string){let n=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)n|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return n===0;}
function reply(data:unknown,status=200,cookie?:string){const h=new Headers({"content-type":"application/json; charset=utf-8","cache-control":"no-store"});if(cookie)h.set("set-cookie",cookie);return new Response(JSON.stringify(data),{status,headers:h});}
const safe=(u:User)=>({id:u.id,email:u.email,display_name:u.display_name,role:u.role==="admin"&&u.email===adminEmail?"admin":"user"});
const cookie=(token:string,age:number)=>"__Host-aimerge_session="+token+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age;
function token(req:Request){return req.headers.get("cookie")?.match(/(?:^|;\s*)__Host-aimerge_session=([a-f0-9]{64})(?:;|$)/)?.[1]||"";}
export async function currentUser(req:Request,env:AuthEnv){const t=token(req);if(!t)return null;return env.DB.prepare("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id_hash=? AND s.expires_at>datetime('now') AND u.status='active'").bind(await sha(t)).first<User>();}
async function session(env:AuthEnv,u:User){const t=random();await env.DB.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,datetime('now','+30 days'))").bind(await sha(t),u.id).run();return reply({ok:true,user:safe(u)},200,cookie(t,2592000));}
export async function authRoute(req:Request,env:AuthEnv):Promise<Response>{const path=new URL(req.url).pathname;try{
if(path==="/api/auth/me"&&req.method==="GET"){const u=await currentUser(req,env);return reply({ok:true,user:u?safe(u):null});}
if(req.method!=="POST")return reply({ok:false,error:"허용되지 않은 요청입니다."},405);
if(req.headers.get("origin")!==new URL(req.url).origin)return reply({ok:false,error:"잘못된 요청 출처입니다."},403);
if(path==="/api/auth/logout"){const t=token(req);if(t)await env.DB.prepare("DELETE FROM sessions WHERE id_hash=?").bind(await sha(t)).run();return reply({ok:true},200,cookie("",0));}
if(!["/api/auth/register","/api/auth/login"].includes(path))return reply({ok:false,error:"존재하지 않는 요청입니다."},404);
if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({ok:false,error:"잘못된 요청 형식입니다."},415);
const b=await req.json() as Record<string,unknown>;const email=typeof b.email==="string"?b.email.trim().toLowerCase():"";const password=typeof b.password==="string"?b.password:"";
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||password.length<8||password.length>128)return reply({ok:false,error:"이메일과 비밀번호(8~128자)를 확인하세요."},400);
const existing=await env.DB.prepare("SELECT * FROM users WHERE email=?").bind(email).first<User>();
if(path.endsWith("/register")){
const name=typeof b.name==="string"?b.name.trim():"";if(!name||name.length>50)return reply({ok:false,error:"이름을 1~50자로 입력하세요."},400);
if(existing)return reply({ok:false,error:"이미 등록된 이메일입니다."},409);
let role="user";if(email===adminEmail){if(!env.ADMIN_SETUP_KEY||typeof b.setupKey!=="string"||!equal(await sha(b.setupKey),await sha(env.ADMIN_SETUP_KEY)))return reply({ok:false,error:"관리자 등록에는 Cloudflare 관리자 설정 키가 필요합니다."},403);role="admin";}
const salt=random();const password_hash=salt+":"+await hashPassword(password,salt);const u={id:crypto.randomUUID(),email,display_name:name,role,status:"active",password_hash};
await env.DB.prepare("INSERT INTO users(id,email,password_hash,display_name,role) VALUES(?,?,?,?,?)").bind(u.id,email,password_hash,name,role).run();return session(env,u);
}
const parts=existing?.password_hash.split(":")||[];const computed=await hashPassword(password,parts[0]||"invalid-account");if(!existing||existing.status!=="active"||!equal(computed,parts[1]||""))return reply({ok:false,error:"이메일 또는 비밀번호가 올바르지 않습니다."},401);
return session(env,existing);
}catch(e){console.error("auth failure",e instanceof Error?e.message:"unknown");return reply({ok:false,error:"인증 처리 중 오류가 발생했습니다. DB 연결 상태를 확인하세요."},500);}}
