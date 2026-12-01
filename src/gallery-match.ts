interface GalleryImage { id:string; name:string; category:string; description:string; imageUrl:string; }
const galleryEndpoint="https://imagehub-2vhv.vercel.app/api/public-gallery";
const asText=(v:unknown)=>typeof v==="string"?v:"";
function rowsOf(raw:unknown):{rows:unknown[];cursor:string|null}{
 const root=(raw&&typeof raw==="object"?raw:{}) as Record<string,unknown>;
 const list=Array.isArray(raw)?raw:Array.isArray(root.items)?root.items:Array.isArray(root.images)?root.images:Array.isArray(root.results)?root.results:[];
 const cursor=typeof root.nextCursor==="string"?root.nextCursor:typeof root.next_cursor==="string"?root.next_cursor:null;
 return {rows:list,cursor};
}
function normalize(raw:unknown):GalleryImage[]{
 const {rows}=rowsOf(raw);
 return rows.map((v,i)=>{
  const x=(v&&typeof v==="object"?v:{}) as Record<string,unknown>;
  const tags=Array.isArray(x.tags)?x.tags.map(asText).filter(Boolean):[];
  const cat=x.category as Record<string,unknown>|string|undefined;
  return {
   id:asText(x.id||x.image_id||x._id||x.uuid)||String(i),
   name:asText(x.name||x.title||x.filename)||"공개 이미지",
   category:typeof cat==="string"?cat:asText(cat?.name)||asText(x.category_name)||tags[0]||"",
   description:asText(x.description||x.alt_text)||tags.join(", "),
   imageUrl:asText(x.url||x.image_url||x.src||x.original_url)
  };
 }).filter(x=>/^https:\/\//i.test(x.imageUrl));
}
const tokens=(s:string)=>s.toLowerCase().split(/[^가-힣a-z0-9]+/i).filter(x=>x.length>=2&&!["오늘의","콘텐츠","분석","전망","시장","구조","기반","관련","대한","그리고","에서","으로","위한"].includes(x));
let galleryCache:{at:number;items:GalleryImage[]}|null=null;
let galleryLoading:Promise<GalleryImage[]>|null=null;
async function loadGallery():Promise<GalleryImage[]>{
 if(galleryCache&&Date.now()-galleryCache.at<5*60*1000)return galleryCache.items;
 if(galleryLoading)return galleryLoading;
 galleryLoading=(async()=>{const all:GalleryImage[]=[];let cursor:string|null=null;const seen=new Set<string>();
  for(let page=0;page<15;page++){
   const url=new URL(galleryEndpoint);if(cursor)url.searchParams.set("cursor",cursor);
   const response=await fetch(url.toString(),{headers:{accept:"application/json"}});
   if(!response.ok)break;
   const raw=await response.json() as unknown;const batch=normalize(raw);const ids=new Set(all.map(x=>x.id));
   all.push(...batch.filter(x=>!ids.has(x.id)));
   const next=rowsOf(raw).cursor;if(!next||seen.has(next)||batch.length===0)break;seen.add(next);cursor=next;
  }
  galleryCache={at:Date.now(),items:all};return all;
 })().finally(()=>{galleryLoading=null;});
 return galleryLoading;
}
export async function findRelevantPublicImage(category:string,title:string,exclude:string[]=[]):Promise<string|null>{
 try{
  const all=await loadGallery();
  const available=all.filter(x=>!exclude.includes(x.imageUrl));
  if(!available.length)return null;
  const wanted=tokens(category+" "+title);
  const scored=available.map(image=>{
   const hay=(image.name+" "+image.category+" "+image.description).toLowerCase();
   let score=0;
   if(image.category.toLowerCase()===category.toLowerCase())score+=8;
   else if(category&&hay.includes(category.toLowerCase()))score+=5;
   for(const word of wanted)if(hay.includes(word))score+=word.length>=4?2:1;
   return {image,score};
  }).sort((a,b)=>b.score-a.score);
  return scored[0]?.score>0?scored[0].image.imageUrl:null;
 }catch(error){console.warn("MILO_IMAGE_MATCH_FAILED",error instanceof Error?error.message:"unknown");return null;}
}
