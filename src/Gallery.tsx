import {useEffect,useMemo,useState} from "react";
import {ArrowUpRight,Search,X,RefreshCw,ChevronLeft,ChevronRight} from "lucide-react";
type GalleryImage={id:string;name:string;category:string;description:string;imageUrl:string;thumbnailUrl:string};
const text=(v:unknown)=>typeof v==="string"?v:"";
function normalize(raw:unknown):GalleryImage[]{
 const root=(raw&&typeof raw==="object"?raw:{}) as Record<string,unknown>;
 const list=Array.isArray(raw)?raw:Array.isArray(root.items)?root.items:Array.isArray(root.images)?root.images:Array.isArray(root.results)?root.results:[];
 return list.map((v,i)=>{
  const x=(v&&typeof v==="object"?v:{}) as Record<string,unknown>;
  const tags=Array.isArray(x.tags)?x.tags.map(text).filter(Boolean):[];
  const id=text(x.id||x.image_id||x._id||x.uuid)||String(i);
  const cat=x.category as Record<string,unknown>|string|undefined;
  const category=typeof cat==="string"?cat:text(cat?.name)||text(x.category_name)||tags[0]||"기타";
  const imageUrl=text(x.url||x.image_url||x.src||x.original_url);
  return {id,name:text(x.name||x.title||x.filename)||"공개 이미지",category,description:text(x.description||x.alt_text)||tags.join(", "),imageUrl,thumbnailUrl:text(x.thumbnail_url||x.thumb_url||x.thumbnail)||imageUrl};
 }).filter(x=>!!x.imageUrl);
}
export async function fetchAllGallery():Promise<GalleryImage[]>{
 const all:GalleryImage[]=[];let cursor:string|null=null;const seen=new Set<string>();
 for(let page=0;page<50;page++){
  const path="/api/gallery"+(cursor?"?cursor="+encodeURIComponent(cursor):"");
  const r=await fetch(path,{cache:"no-store"});const d=await r.json() as {ok?:boolean;data?:unknown;error?:string};
  if(!r.ok||!d.ok)throw Error(d.error||"이미지 목록을 불러오지 못했습니다.");
  const payload=(d.data&&typeof d.data==="object"?d.data:{}) as Record<string,unknown>;
  const found=normalize(d.data);const ids=new Set(all.map(x=>x.id));all.push(...found.filter(x=>!ids.has(x.id)));
  const next=typeof payload.nextCursor==="string"?payload.nextCursor:null;
  if(!next||seen.has(next))break;seen.add(next);cursor=next;
 }
 return all;
}
export function Gallery(){
 const[items,setItems]=useState<GalleryImage[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[query,setQuery]=useState(""),[category,setCategory]=useState("전체"),[selected,setSelected]=useState<GalleryImage|null>(null),[page,setPage]=useState(1);
 const load=()=>{setLoading(true);setError("");fetchAllGallery().then(setItems).catch(e=>setError(e instanceof Error?e.message:"이미지 목록을 불러오지 못했습니다.")).finally(()=>setLoading(false));};
 useEffect(()=>{load();},[]);
 const filtered=useMemo(()=>items.filter(x=>(category==="전체"||x.category===category)&&(!query||[x.name,x.category,x.description].join(" ").toLowerCase().includes(query.toLowerCase()))),[items,category,query]);
 const categories=useMemo(()=>["전체",...Array.from(new Set(items.map(x=>x.category).filter(Boolean)))],[items]);
 const pageSize=32,totalPages=Math.max(1,Math.ceil(filtered.length/pageSize)),visible=filtered.slice((page-1)*pageSize,page*pageSize);
 useEffect(()=>setPage(1),[query,category]);
 return <section className="gallery-page">
  <div className="gallery-heading"><div><small>ASSET LIBRARY · IMAGE HUB</small><h1>이미지 갤러리</h1><p>이미지 허브에 등록된 공개 이미지를 콘텐츠 제작에 활용하세요.</p></div><a href="https://image-hub-studio.herestay-4226.chatgpt.site/" target="_blank" rel="noreferrer">IMAGE HUB 열기 <ArrowUpRight size={15}/></a></div>
  <div className="gallery-panel">
   <div className="gallery-toolbar"><label className="gallery-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="이미지 이름, 키워드 검색"/></label><button className="gallery-refresh" onClick={load} disabled={loading}><RefreshCw size={14}/> 새로고침</button></div>
   <div className="gallery-categories">{categories.map(c=><button key={c} className={category===c?"active":""} onClick={()=>setCategory(c)}>{c}</button>)}</div>
   <div className="gallery-count">{loading?"공개 이미지 전체 목록 불러오는 중…":error?"":"공개 이미지 "+filtered.length+"개 · "+page+" / "+totalPages+"페이지"}</div>
   {error?<div className="gallery-empty">{error}<p>이미지 허브 공개 갤러리 API 연결 상태를 확인해 주세요.</p><button className="gallery-refresh" onClick={load}>다시 시도</button></div>:loading?<div className="gallery-loading">공개 이미지 전체 목록을 불러오고 있습니다.</div>:visible.length?<><div className="gallery-grid">{visible.map(x=><button className="gallery-tile" key={x.id} onClick={()=>setSelected(x)} title={x.name}><img src={x.thumbnailUrl} alt={x.name} loading="lazy" decoding="async"/><span>{x.name}</span><small>{x.category}</small></button>)}</div><div className="gallery-pagination"><button disabled={page===1} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={15}/> 이전</button><span>{page} / {totalPages}</span><button disabled={page===totalPages} onClick={()=>setPage(p=>p+1)}>다음 <ChevronRight size={15}/></button></div></>:<div className="gallery-empty">조건에 맞는 공개 이미지가 없습니다.</div>}
  </div>
  {selected&&<div className="gallery-modal" role="dialog" aria-modal="true" aria-label="이미지 미리보기" onClick={()=>setSelected(null)}><div className="gallery-modal-card" onClick={e=>e.stopPropagation()}><button className="gallery-close" onClick={()=>setSelected(null)} aria-label="닫기"><X size={19}/></button><img src={selected.imageUrl} alt={selected.name}/><div><small>{selected.category}</small><h2>{selected.name}</h2><p>{selected.description}</p><button onClick={()=>navigator.clipboard?.writeText(selected.imageUrl)}>이미지 주소 복사</button></div></div></div>}
 </section>;
}
