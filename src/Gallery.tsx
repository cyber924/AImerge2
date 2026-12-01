import {useEffect,useMemo,useState} from "react";
import {ArrowUpRight,Search,X,RefreshCw,ChevronDown} from "lucide-react";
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
  const thumbnailUrl=text(x.thumbnail_url||x.thumb_url||x.thumbnail)||imageUrl;
  return {id,name:text(x.name||x.title||x.filename)||"공개 이미지",category,description:text(x.description||x.alt_text)||tags.join(", "),imageUrl,thumbnailUrl};
 }).filter(x=>!!x.imageUrl);
}
export function Gallery(){
 const[items,setItems]=useState<GalleryImage[]>([]),[loading,setLoading]=useState(true),[loadingMore,setLoadingMore]=useState(false),[error,setError]=useState(""),[query,setQuery]=useState(""),[category,setCategory]=useState("전체"),[selected,setSelected]=useState<GalleryImage|null>(null),[nextCursor,setNextCursor]=useState<string|null>(null);
 const load=async(cursor?:string,append=false)=>{
  if(append)setLoadingMore(true);else{setLoading(true);setError("");}
  try{
   const path="/api/gallery"+(cursor?"?cursor="+encodeURIComponent(cursor):"");
   const r=await fetch(path,{cache:"no-store"});
   const d=await r.json() as {ok?:boolean;data?:unknown;error?:string};
   if(!r.ok||!d.ok)throw Error(d.error||"이미지 목록을 불러오지 못했습니다.");
   const payload=(d.data&&typeof d.data==="object"?d.data:{}) as Record<string,unknown>;
   const found=normalize(d.data);
   setItems(old=>append?[...old,...found.filter(x=>!old.some(y=>y.id===x.id))]:found);
   setNextCursor(typeof payload.nextCursor==="string"?payload.nextCursor:null);
  }catch(e){setError(e instanceof Error?e.message:"이미지 목록을 불러오지 못했습니다.");}
  finally{setLoading(false);setLoadingMore(false);}
 };
 useEffect(()=>{void load();},[]);
 const filtered=useMemo(()=>items.filter(x=>(category==="전체"||x.category===category)&&(!query||[x.name,x.category,x.description].join(" ").toLowerCase().includes(query.toLowerCase()))),[items,category,query]);
 const knownCategories=useMemo(()=>["전체",...Array.from(new Set(items.map(x=>x.category).filter(Boolean)))],[items]);
 return <section className="gallery-page">
  <div className="gallery-heading"><div><small>ASSET LIBRARY · IMAGE HUB</small><h1>이미지 갤러리</h1><p>이미지 허브에 등록된 공개 이미지를 콘텐츠 제작에 활용하세요.</p></div><a href="https://image-hub-studio.herestay-4226.chatgpt.site/" target="_blank" rel="noreferrer">IMAGE HUB 열기 <ArrowUpRight size={15}/></a></div>
  <div className="gallery-panel">
   <div className="gallery-toolbar"><label className="gallery-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="이미지 이름, 키워드 검색"/></label><button className="gallery-refresh" onClick={()=>void load()} disabled={loading||loadingMore}><RefreshCw size={14}/> 새로고침</button></div>
   <div className="gallery-categories">{knownCategories.map(c=><button key={c} className={category===c?"active":""} onClick={()=>setCategory(c)}>{c}</button>)}</div>
   <div className="gallery-count">{loading?"공개 이미지 불러오는 중…":error?"":"공개 이미지 "+filtered.length+"개"}</div>
   {error?<div className="gallery-empty">{error}<p>이미지 허브 공개 갤러리 API 연결 상태를 확인해 주세요.</p><button className="gallery-refresh" onClick={()=>void load()}>다시 시도</button></div>:loading?<div className="gallery-loading">공개 이미지 목록을 불러오고 있습니다.</div>:filtered.length?<><div className="gallery-grid">{filtered.map(x=><button className="gallery-tile" key={x.id} onClick={()=>setSelected(x)} title={x.name}><img src={x.thumbnailUrl} alt={x.name} loading="lazy" decoding="async"/><span>{x.name}</span><small>{x.category}</small></button>)}</div>{nextCursor&&<div className="gallery-more"><button onClick={()=>void load(nextCursor,true)} disabled={loadingMore}>{loadingMore?"불러오는 중…":"이미지 더 보기"} <ChevronDown size={14}/></button></div>}</>:<div className="gallery-empty">조건에 맞는 공개 이미지가 없습니다.</div>}
  </div>
  {selected&&<div className="gallery-modal" role="dialog" aria-modal="true" aria-label="이미지 미리보기" onClick={()=>setSelected(null)}><div className="gallery-modal-card" onClick={e=>e.stopPropagation()}><button className="gallery-close" onClick={()=>setSelected(null)} aria-label="닫기"><X size={19}/></button><img src={selected.imageUrl} alt={selected.name}/><div><small>{selected.category}</small><h2>{selected.name}</h2><p>{selected.description}</p><button onClick={()=>navigator.clipboard?.writeText(selected.imageUrl)}>이미지 주소 복사</button></div></div></div>}
 </section>;
}
