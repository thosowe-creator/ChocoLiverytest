export function safeUrl(value){
  try{const url=new URL(String(value||'').trim());return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:'';}catch{return '';}
}
export function imageUrl(value,large=false){
  const u=safeUrl(value);if(!u)return '';
  const parsed=new URL(u);
  if(parsed.hostname==='drive.google.com'){
    const id=parsed.pathname.match(/\/d\/([^/]+)/)?.[1]||parsed.searchParams.get('id');
    if(id)return 'https://drive.google.com/thumbnail?id='+encodeURIComponent(id)+'&sz=w'+(large?1920:800);
  }
  if(parsed.hostname==='res.cloudinary.com'&&parsed.pathname.includes('/upload/')){
    const after=parsed.pathname.split('/upload/')[1];
    if(after&&!/^[^/]*[_=]/.test(after))return u.replace('/upload/','/upload/w_'+(large?1920:800)+',q_auto,f_auto/');
  }
  return u;
}
// Split only at a new URL/scheme, not at commas inside Cloudinary transformations.
export function splitScreenshotLinks(value){
  const raw=Array.isArray(value)?value.flatMap(splitScreenshotLinks):String(value??'').split(/(?:,\s*|\r?\n\s*)(?=(?:[a-z][a-z\d+.-]*:|\/\/))/i);
  return raw.map(s=>String(s).trim()).filter(Boolean);
}
export function galleryUrls(item){
  const shots=splitScreenshotLinks(item.moreLink).map(safeUrl).filter(Boolean);
  // Match the original gallery: screenshots only; cover is a fallback, never a new slide.
  const cover=safeUrl(item.image);
  return [...new Set(shots.length?shots:cover?[cover]:[])];
}
export function isExternalAlbum(value){
  const url=safeUrl(value);if(!url)return false;
  const u=new URL(url);
  return (u.hostname==='drive.google.com'&&(/\/folders(?:\/|$)/.test(u.pathname)))||
    ['photos.google.com','photos.app.goo.gl','imgur.com','www.imgur.com'].includes(u.hostname)&&
    (u.hostname!=='imgur.com'&&u.hostname!=='www.imgur.com'||/^\/(?:a|gallery)\//.test(u.pathname));
}
export function nextGalleryIndex(index,length,direction){
  return length>0?((index+direction)%length+length)%length:0;
}
export function categoryOf(item){
  if(['pmdg738','fenixA320','fenixA321','ifly737max'].includes(item.category))return item.category;
  const s=(String(item.addon||'')+' '+String(item.type||'')).toLowerCase();
  if(/ifly/.test(s))return 'ifly737max';
  if(/pmdg|737-800|\b738\b/.test(s))return 'pmdg738';
  if(/a320/.test(s))return 'fenixA320';
  if(/a321|fenix/.test(s))return 'fenixA321';
  return 'unknown';
}
export const simulatorOf=item=>item.simulator==='msfs2020'?'msfs2020':'msfs2024';
export function millis(value){try{const n=value?.toMillis?.()??(value?.seconds!=null?value.seconds*1000:typeof value==='number'?value:Date.parse(value));return Number.isFinite(n)?n:0;}catch{return 0;}}
export const updatedAt=item=>millis(item.updatedAt)||millis(item.createdAt);
export function matches(item,q){const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s-]/g,'');const hay=norm([item.title,item.airline,item.registration,item.addon,item.category,item.simulator].join(' '));return q.trim().split(/\s+/).every(word=>hay.includes(norm(word)));}
export function sortItems(list,sort){return [...list].sort((a,b)=>sort==='name'?String(a.title||'').localeCompare(String(b.title||'')):sort==='updated'?updatedAt(b)-updatedAt(a):millis(b.createdAt)-millis(a.createdAt));}
export function sanitizeRich(html){
  const template=document.createElement('template');template.innerHTML=String(html||'');
  const allowed=new Set(['B','STRONG','I','EM','U','BR','P','DIV','SPAN','UL','OL','LI','FONT']);
  const banned=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','TEMPLATE']);
  const clean=node=>{
    if(node.nodeType===3)return document.createTextNode(node.textContent);
    if(node.nodeType!==1||banned.has(node.tagName))return document.createDocumentFragment();
    const out=allowed.has(node.tagName)?document.createElement(node.tagName==='FONT'?'span':node.tagName.toLowerCase()):document.createDocumentFragment();
    if(out.nodeType===1){
      const color=node.style.color||node.getAttribute('color')||'';
      if(/^(#[\da-f]{3,8}|[a-z]+|rgba?\([\d.,\s%]+\))$/i.test(color))out.style.color=color;
      const legacySize={'1':'10px','2':'12px','3':'16px','4':'18px','5':'24px','6':'28px','7':'32px'}[node.getAttribute('size')];
      const size=node.style.fontSize||legacySize||'';
      if(/^\d{1,2}px$/.test(size)&&parseInt(size)>=10&&parseInt(size)<=32)out.style.fontSize=size;
      if(['bold','600','700'].includes(node.style.fontWeight))out.style.fontWeight='bold';
      if(node.style.fontStyle==='italic')out.style.fontStyle='italic';
      if(node.style.textDecoration==='underline')out.style.textDecoration='underline';
    }
    for(const child of node.childNodes)out.append(clean(child));
    return out;
  };
  const box=document.createElement('div');for(const child of template.content.childNodes)box.append(clean(child));return box.innerHTML;
}
