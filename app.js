import {dictionary} from './i18n.js';
import {safeUrl,imageUrl,galleryUrls,splitScreenshotLinks,isExternalAlbum,nextGalleryIndex,categoryOf,simulatorOf,millis,updatedAt,matches,sortItems,sanitizeRich} from './utils.js';
import {cloudinary} from './firebase-config.js';
const $=id=>document.getElementById(id), $$=s=>[...document.querySelectorAll(s)];
const storage={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
const session={get(k){try{return sessionStorage.getItem(k)}catch{return null}},set(k,v){try{sessionStorage.setItem(k,v)}catch{}}};
const state={lang:storage.get('chocoLang')==='ko'?'ko':'en',sim:'msfs2024',category:'all',public:[],admin:[],status:'loading',tab:'liveries',adminOK:false,shared:new URL(location.href).searchParams.get('livery'),notice:null,editing:null,uploads:0,saving:false,guideType:'manual',guideDrafts:{},gallery:[],index:0,selected:null,adminStatus:'',settingsStatus:'',settingsReady:false};
const t=k=>dictionary[state.lang][k]||k;
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=String(text);return n;};
const button=(text,cls,fn)=>{const b=el('button',cls,text);b.type='button';b.addEventListener('click',fn);return b;};
let api,backendPromise,loadSeq=0,adminSeq=0,settingsSeq=0,authSeq=0,toastTimer,deleteTarget,galleryFrame=0,galleryRendered=null,galleryTitle="";
function toast(message,error=false){const e=$('toast');(Array.from(document.querySelectorAll('dialog[open]')).at(-1)||document.body).append(e);e.textContent=message;e.className=error?'error':'';e.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.hidden=true,4500);}
const errText=e=>t('error')+(e?.message?' — '+e.message:'');
function updateScroll(){document.body.classList.toggle('modal-open',!!document.querySelector('dialog[open]'));}
function openDialog(id){const d=$(id);if(!d.open)d.showModal();updateScroll();}
function canClose(id){return !(id==='editDialog'&&(state.uploads||state.saving)||id==='deleteDialog'&&$('confirmDelete').disabled||id==='loginDialog'&&$('loginBtn').disabled);}
function closeDialog(id,force=false){if(!force&&!canClose(id)){toast(t('busy'),true);return;}$(id).close();updateScroll();}
$$('dialog').forEach(d=>{
 d.addEventListener('cancel',e=>{e.preventDefault();closeDialog(d.id);});
 d.addEventListener('close',()=>{if(d.id==='galleryDialog'&&!d.open)resetGallery();if(d.contains($('toast')))document.body.append($('toast'));updateScroll();if(d.id==='noticeDialog'&&state.notice){
  const v=String(state.notice.siteNoticeVersion||0);session.set('siteNoticeSeenVersion',v);
  if($('noticeDismiss').checked)storage.set('siteNoticeDismissedVersion',v);
 }});
 d.addEventListener('click',e=>{if(e.target!==d||d.id==='adminDialog'||d.id==='galleryDialog')return;const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDialog(d.id);});
});
$$('[data-close]').forEach(b=>b.addEventListener('click',()=>closeDialog(b.closest('dialog').id)));
function translate(){
 document.documentElement.lang=state.lang;$$('[data-t]').forEach(e=>e.textContent=t(e.dataset.t));$$('[data-ph]').forEach(e=>e.placeholder=t(e.dataset.ph));
 for(const lang of ['ko','en']){$('lang-'+lang).classList.toggle('active',state.lang===lang);$('lang-'+lang).setAttribute('aria-pressed',String(state.lang===lang));}
 $$('[data-close]').forEach(b=>b.setAttribute('aria-label',t('close')));
 render();renderAdmin();renderNotice();renderDownload();renderGallery();
 if($('editDialog').open)$('editTitle').textContent=t(state.editing?'edit':'add');
 updateEditButton();$('adminStatus').textContent=state.adminStatus?t(state.adminStatus):'';$('settingsStatus').textContent=state.settingsStatus?t(state.settingsStatus):'';
}
for(const lang of ['ko','en'])$('lang-'+lang).onclick=()=>{state.lang=lang;storage.set('chocoLang',lang);translate();};
const dateStr=n=>n?new Intl.DateTimeFormat(state.lang==='ko'?'ko-KR':'en-GB',{year:'numeric',month:'short',day:'numeric'}).format(n):'';
function cardImage(item){const img=el('img');img.alt=String(item.title||'');img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';const src=imageUrl(item.image);if(src)img.src=src;img.addEventListener('error',()=>{img.removeAttribute('src');img.classList.add('broken');},{once:true});return img;}
function makeCard(item){
 const card=el('article','livery-card');card.dataset.id=item.id;
 const cover=button('','cover',()=>openGallery(item));cover.append(cardImage(item),el('span','',t('gallery')));
 const meta=el('div','card-meta'),addon=el('span','addon-'+categoryOf(item),item.addon||categoryOf(item)),version=el('span','version',item.version||'v1.0');
 meta.append(addon,version);
 const title=el('h3','card-title',item.title||item.id), now=Date.now(),created=millis(item.createdAt),updated=millis(item.updatedAt);
 if(created&&created<=now&&now-created<7*86400000)title.append(el('span','badge',t('new')));
 else if(updated&&updated>created&&updated<=now&&now-updated<7*86400000)title.append(el('span','badge',t('update')));
 const date=el('p','card-date',updatedAt(item)?t('date')+' · '+dateStr(updatedAt(item)):'');
 const actions=el('div','card-buttons');actions.append(button(t('download')+' ↓','secondary',()=>openDownload(item)),button(t('share'),'secondary',()=>share(item)));
 card.append(cover,meta,title,date,actions);return card;
}
function clearShared(){
 state.shared=null;const url=new URL(location.href);url.searchParams.delete('livery');history.replaceState(null,'',url);render();
}
function render(){
 $$('[data-sim]').forEach(b=>{const active=b.dataset.sim===state.sim;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
 $$('[data-category]').forEach(b=>{const active=b.dataset.category===state.category;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
 const grid=$('liveryGrid'),status=$('listStatus'),banner=$('sharedBanner');grid.replaceChildren();banner.replaceChildren();banner.hidden=!state.shared;
 $('retry').hidden=state.status!=='failed';
 if(state.shared){banner.append(el('span','',t('shared')),button(t('showAll'),'secondary',clearShared));}
 if(state.status!=='ready'){status.hidden=false;status.textContent=t(state.status);return;}
 const q=$('search').value;
 const list=state.shared?state.public.filter(x=>x.id===state.shared):sortItems(state.public.filter(x=>simulatorOf(x)===state.sim&&(state.category==='all'||categoryOf(x)===state.category)&&matches(x,q)),$('sort').value);
 status.hidden=list.length>0;status.textContent=t(state.shared?'notFound':'empty');
 for(const item of list)grid.append(makeCard(item));
}
$$('[data-sim]').forEach(b=>b.onclick=()=>{state.sim=b.dataset.sim;clearShared();});
$$('[data-category]').forEach(b=>b.onclick=()=>{state.category=b.dataset.category;clearShared();});
$('search').addEventListener('input',clearShared);$('sort').addEventListener('change',render);
window.addEventListener('popstate',()=>{state.shared=new URL(location.href).searchParams.get('livery');render();});
async function share(item){const url=new URL(location.href);url.searchParams.set('livery',item.id);try{await navigator.clipboard.writeText(url.href);toast(t('copied'));}catch{window.prompt(t('copyFailed'),url.href);}}
async function getApi(){if(api)return api;if(!backendPromise)backendPromise=import('./firebase.js').then(m=>{api=m;api.watchAuth(handleAuth);return api;}).catch(e=>{backendPromise=null;throw e;});return backendPromise;}
async function loadPublic(){const seq=++loadSeq;state.status='loading';render();try{const db=await getApi(),list=await db.listPublic();if(seq!==loadSeq)return;state.public=list;state.status='ready';}catch(e){if(seq!==loadSeq)return;console.error(e);state.status='failed';}render();}
$('retry').onclick=loadPublic;
function renderDownload(){const item=state.selected;if(!item)return;$('downloadName').textContent=item.title||'';$('installBody').innerHTML=sanitizeRich(item.installGuide?.[state.lang]||t(item.installType==='oc3'?'oc3':'manual'));$('downloadChanges').hidden=!item.changelog;$('downloadChangesText').textContent=item.changelog||'';}
function openDownload(item){const url=safeUrl(item.link);if(!url){toast(t('linkUnavailable'),true);return;}state.selected=item;$('downloadLink').href=url;renderDownload();openDialog('downloadDialog');}
$('downloadLink').onclick=()=>setTimeout(()=>closeDialog('downloadDialog'),0);
function resetGallery(){
 galleryFrame++;galleryRendered=null;galleryTitle='';state.gallery=[];state.index=0;
 const image=$('galleryImage');image.hidden=true;image.removeAttribute('src');
 $('galleryError').hidden=true;$('galleryLoading').hidden=true;
}
function renderGallery(){
 if(!$('galleryDialog').open||!state.gallery.length)return;
 const url=state.gallery[state.index],src=imageUrl(url,true);
 $('galleryCount').textContent=(state.index+1)+' / '+state.gallery.length;
 $('galleryOriginal').href=url;
 $('galleryPrev').hidden=$('galleryNext').hidden=state.gallery.length<2;
 if(galleryRendered===url)return;
 galleryRendered=url;const frame=++galleryFrame;
 const old=$('galleryImage'),image=new Image();
 image.id='galleryImage';image.alt=galleryTitle;
 image.referrerPolicy='no-referrer';image.decoding='async';image.hidden=true;
 // Replace immediately so a previous aircraft's image or load event cannot persist.
 old.replaceWith(image);$('galleryError').hidden=true;$('galleryLoading').hidden=false;
 const current=()=>frame===galleryFrame&&$('galleryDialog').open&&$('galleryImage')===image;
 image.onload=()=>{if(!current())return;$('galleryLoading').hidden=true;image.hidden=false;};
 image.onerror=()=>{if(!current())return;$('galleryLoading').hidden=true;$('galleryError').hidden=false;};
 if(src)image.src=src;else image.onerror();
}
function openGallery(item){
 const urls=galleryUrls(item);
 if(!urls.length){toast(t('imageError'),true);return;}
 if(urls.length===1&&isExternalAlbum(urls[0])){window.open(urls[0],'_blank','noopener,noreferrer');return;}
 resetGallery();state.gallery=urls;galleryTitle=String(item.title||'');
 openDialog('galleryDialog');renderGallery();
}
function stepGallery(dir){
 if(!$('galleryDialog').open||state.gallery.length<2)return;
 state.index=nextGalleryIndex(state.index,state.gallery.length,dir);renderGallery();
}
$('galleryPrev').onclick=()=>stepGallery(-1);
$('galleryNext').onclick=()=>stepGallery(1);
$('galleryDialog').addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();stepGallery(e.key==='ArrowLeft'?-1:1);}});
function renderNotice(){if(!state.notice)return;const n=state.notice;$('noticeTitle').textContent=n.siteNoticeTitle?.[state.lang]||t('notice');$('noticeBody').innerHTML=sanitizeRich(n.siteNoticeBody?.[state.lang]||'');}
async function initNotice(){try{const db=await getApi();state.notice=await db.getNotice();const n=state.notice,v=String(n.siteNoticeVersion||0);if(n.siteNoticeEnabled&&storage.get('siteNoticeDismissedVersion')!==v&&session.get('siteNoticeSeenVersion')!==v&&(n.siteNoticeTitle?.[state.lang]||n.siteNoticeBody?.[state.lang])&&!document.querySelector('dialog[open]')){renderNotice();$('noticeDismiss').checked=false;openDialog('noticeDialog');}}catch(e){console.warn('Notice unavailable',e);}}
async function handleAuth(user){const seq=++authSeq;try{const yes=user?await api.isAdmin(user):false;if(seq!==authSeq)return;state.adminOK=yes;}catch(e){if(seq!==authSeq)return;state.adminOK=false;}if(!state.adminOK){for(const id of ['deleteDialog','editDialog','adminDialog'])if($(id).open)closeDialog(id,true);state.admin=[];}}
$('adminAccess').onclick=async()=>{try{await getApi();if(state.adminOK)openAdmin();else{$('loginError').textContent='';openDialog('loginDialog');}}catch(e){toast(t('backendFailed'),true);}};
$('loginForm').onsubmit=async e=>{e.preventDefault();const btn=$('loginBtn');if(btn.disabled)return;btn.disabled=true;$('loginError').textContent='';try{const db=await getApi();await db.login($('adminEmail').value.trim(),$('adminPassword').value);authSeq++;state.adminOK=true;$('adminPassword').value='';closeDialog('loginDialog',true);openAdmin();}catch(e){$('loginError').textContent=errText(e);}finally{btn.disabled=false;}};
$('logout').onclick=async()=>{try{await api.logout();state.adminOK=false;closeDialog('adminDialog',true);}catch(e){toast(errText(e),true);}};
function openAdmin(){openDialog('adminDialog');selectTab('liveries');}
function selectTab(tab){state.tab=tab;$$('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));$('adminLiveries').hidden=tab!=='liveries';$('adminSettings').hidden=tab!=='settings';if(tab==='liveries')loadAdmin();else loadSettings();}
$$('[data-tab]').forEach(b=>b.onclick=()=>selectTab(b.dataset.tab));
async function loadAdmin(){const seq=++adminSeq;state.adminStatus='loading';$('adminStatus').textContent=t('loading');$('adminRetry').hidden=true;$('newLivery').disabled=true;try{const list=await api.listAdmin();if(seq!==adminSeq)return;state.admin=list;state.adminStatus=list.length?'':'empty';$('newLivery').disabled=false;}catch(e){if(seq!==adminSeq)return;state.admin=[];state.adminStatus='failed';$('adminRetry').hidden=false;}$('adminStatus').textContent=state.adminStatus?t(state.adminStatus):'';renderAdmin();}
$('adminRetry').onclick=loadAdmin;
function renderAdmin(){const target=$('adminList');target.replaceChildren();for(const item of sortItems(state.admin.filter(x=>matches(x,$('adminSearch').value)),'updated')){
 const row=el('div','admin-row'),info=el('div','info'),title=el('strong','',item.title||item.id),desc=el('small','',[item.addon,item.version,simulatorOf(item),item.collection==='liveryDrafts'?t('private'):t('public')].filter(Boolean).join(' · '));info.append(title,desc);
 const actions=el('div','actions');actions.append(button(t('edit'),'secondary',()=>openEdit(item)),button(t('delete'),'secondary',()=>openDelete(item)));row.append(cardImage(item),info,actions);target.append(row);
}}
$('adminSearch').oninput=renderAdmin;
function updateEditButton(){const b=$('saveLivery');b.disabled=!!(state.uploads||state.saving);b.textContent=t(state.saving?'saving':'save');}
function readGuides(){return {ko:sanitizeRich($('guideKo').innerHTML),en:sanitizeRich($('guideEn').innerHTML)};}
function writeGuides(g){$('guideKo').innerHTML=sanitizeRich(g.ko);$('guideEn').innerHTML=sanitizeRich(g.en);}
function defaultGuides(type){return {ko:dictionary.ko[type],en:dictionary.en[type]};}
function setGuideType(type){state.guideDrafts[state.guideType]=readGuides();state.guideType=type;writeGuides(state.guideDrafts[type]||defaultGuides(type));}
$('upInstallType').onchange=e=>setGuideType(e.target.value);
function openEdit(item=null){
 if(!state.adminOK||state.uploads||state.saving)return;state.editing=item;
 $('editForm').reset();$('editTitle').textContent=t(item?'edit':'add');
 const fields={upTitle:item?.title,upAddon:item?.addon,upVersion:item?.version||'v1.0',upAirline:item?.airline,upReg:item?.registration,upLink:item?.link,upImage:item?.image,upMoreLink:item?.moreLink,upChanges:item?.changelog};
 for(const [id,value] of Object.entries(fields))$(id).value=value||'';
 $('upSim').value=simulatorOf(item||{});
 const categorySelect=$('upCategory');categorySelect.querySelector('[data-legacy]')?.remove();
 const inferred=item?categoryOf(item):'pmdg738';
 if(inferred==='unknown'){const option=el('option','',item.category||t('unknownCategory'));option.value='unknown';option.dataset.legacy='true';categorySelect.append(option);}
 categorySelect.value=inferred;
 $('upPublished').checked=item?.collection!=='liveryDrafts';$('upPublished').disabled=!api.supportsDrafts;$('draftModeHint').hidden=!!api.supportsDrafts;state.guideType=item?.installType==='oc3'?'oc3':'manual';$('upInstallType').value=state.guideType;
 state.guideDrafts={manual:defaultGuides('manual'),oc3:defaultGuides('oc3')};state.guideDrafts[state.guideType]={...state.guideDrafts[state.guideType],...(item?.installGuide||{})};writeGuides(state.guideDrafts[state.guideType]);
 for(const id of ['editError','mainImgStatus','screenshotsStatus'])$(id).textContent='';updateEditButton();openDialog('editDialog');
}
$('newLivery').onclick=()=>openEdit();
$('editForm').onsubmit=async e=>{e.preventDefault();if(state.uploads||state.saving||!state.adminOK)return;
 const v=id=>$(id).value.trim(),category=v('upCategory'),type=category.startsWith('pmdg')?'pmdg':category.startsWith('ifly')?'ifly':'fenix',links=splitScreenshotLinks(v('upMoreLink'));
 const payload={title:v('upTitle'),addon:v('upAddon'),category:category==='unknown'?(state.editing?.category||'unknown'):category,type:category==='unknown'?(state.editing?.type||'unknown'):type,version:v('upVersion')||'v1.0',airline:v('upAirline'),registration:v('upReg').toUpperCase(),link:v('upLink'),image:v('upImage'),moreLink:links.join(','),simulator:v('upSim'),installType:v('upInstallType'),installGuide:readGuides(),changelog:v('upChanges')};
 if(!payload.title||!payload.addon||![payload.link,payload.image,...links].every(safeUrl)){$('editError').textContent=t('invalid');return;}
 const previous=state.editing;state.saving=true;updateEditButton();$('editError').textContent='';
 try{await api.saveLivery(previous,payload,$('upPublished').checked);state.editing=null;closeDialog('editDialog',true);toast(t('saved'));await Promise.all([loadPublic(),loadAdmin()]);}catch(e){$('editError').textContent=errText(e);/* Preserve edit ID and form values on failure. */}finally{state.saving=false;updateEditButton();}
};
async function uploadFile(file){if(!file.type.startsWith('image/')||file.size>cloudinary.maxBytes)throw new Error('Invalid image or size > 10 MB');const form=new FormData();form.append('file',file);form.append('upload_preset',cloudinary.uploadPreset);const response=await fetch('https://api.cloudinary.com/v1_1/'+cloudinary.cloudName+'/image/upload',{method:'POST',body:form});const data=await response.json();if(!response.ok||!safeUrl(data.secure_url))throw new Error(data.error?.message||'Cloudinary upload failed');return data.secure_url;}
async function handleUploads(input,multi){if(!state.adminOK||state.saving||!input.files.length)return;const files=[...input.files],status=$(multi?'screenshotsStatus':'mainImgStatus');input.disabled=true;state.uploads++;updateEditButton();status.textContent=t('uploading');try{const results=await Promise.allSettled(files.map(uploadFile)),urls=results.filter(r=>r.status==='fulfilled').map(r=>r.value);if(urls.length){const target=$(multi?'upMoreLink':'upImage');target.value=multi?[target.value.trim(),...urls].filter(Boolean).join(','):urls[0];}status.textContent=t('uploadResult')+' '+urls.length+' / '+files.length+(urls.length<files.length?' · '+t('uploadFailed')+' '+(files.length-urls.length):'');}finally{state.uploads--;input.disabled=false;input.value='';updateEditButton();}}
$('fileMain').onchange=e=>handleUploads(e.target,false);$('fileScreenshots').onchange=e=>handleUploads(e.target,true);
function openDelete(item){deleteTarget=item;$('deleteError').textContent='';openDialog('deleteDialog');}
$('confirmDelete').onclick=async()=>{const btn=$('confirmDelete');if(!deleteTarget||btn.disabled||!state.adminOK)return;btn.disabled=true;try{await api.removeLivery(deleteTarget);deleteTarget=null;closeDialog('deleteDialog',true);toast(t('deleted'));await Promise.all([loadPublic(),loadAdmin()]);}catch(e){$('deleteError').textContent=errText(e);}finally{btn.disabled=false;}};
async function loadSettings(){const seq=++settingsSeq;state.settingsReady=false;state.settingsStatus='settingsLoading';$('settingsStatus').textContent=t(state.settingsStatus);$('saveNotice').disabled=true;try{const n=await api.getNotice();if(seq!==settingsSeq)return;$('noticeEnabled').checked=!!n.siteNoticeEnabled;for(const [suffix,lang] of [['Ko','ko'],['En','en']]){$('noticeTitle'+suffix).value=n.siteNoticeTitle?.[lang]||'';$('notice'+suffix).innerHTML=sanitizeRich(n.siteNoticeBody?.[lang]||'');}state.settingsReady=true;state.settingsStatus='';$('saveNotice').disabled=false;}catch(e){if(seq!==settingsSeq)return;state.settingsStatus='settingsFailed';}$('settingsStatus').textContent=t(state.settingsStatus);}
$('noticeForm').onsubmit=async e=>{e.preventDefault();const btn=$('saveNotice');if(!state.settingsReady||btn.disabled||!state.adminOK)return;btn.disabled=true;try{const n={siteNoticeEnabled:$('noticeEnabled').checked,siteNoticeTitle:{ko:$('noticeTitleKo').value.trim(),en:$('noticeTitleEn').value.trim()},siteNoticeBody:{ko:sanitizeRich($('noticeKo').innerHTML),en:sanitizeRich($('noticeEn').innerHTML)},siteNoticeVersion:Date.now()};await api.saveNotice(n);state.notice=n;state.settingsStatus='published';$('settingsStatus').textContent=t('published');toast(t('published'));}catch(e){toast(errText(e),true);}finally{btn.disabled=false;}};
// Rich-text controls preserve the editor selection even when a toolbar receives focus.
function setupEditor(editor){const bar=el('div','editor-tools');editor.before(bar);let range=null;
 const remember=()=>{const s=getSelection();if(s?.rangeCount&&editor.contains(s.anchorNode)&&editor.contains(s.focusNode))range=s.getRangeAt(0).cloneRange();};
 editor.addEventListener('keyup',remember);editor.addEventListener('mouseup',remember);editor.addEventListener('blur',remember);
 const restore=()=>{editor.focus();if(range&&editor.contains(range.commonAncestorContainer)){const s=getSelection();s.removeAllRanges();s.addRange(range);}};
 for(const [name,cmd] of [['B','bold'],['I','italic'],['U','underline']]){const b=button(name,'',()=>{restore();document.execCommand(cmd);remember();});b.onmousedown=e=>e.preventDefault();bar.append(b);}
 const select=el('select');select.setAttribute('aria-label','Font size');for(const [v,label] of [['','Size'],['2','12'],['3','16'],['4','18'],['5','24']]){const o=el('option','',label);o.value=v;select.append(o);}select.onchange=()=>{if(!select.value)return;restore();document.execCommand('fontSize',false,select.value);remember();select.value='';};bar.append(select);
 const color=el('select');color.setAttribute('aria-label','Color');for(const [v,label] of [['','Color'],['#111827','Black'],['#6b7280','Gray'],['#a16207','Brown'],['#e11d48','Fenix'],['#0284c7','PMDG']]){const o=el('option','',label);o.value=v;color.append(o);}color.onchange=()=>{if(!color.value)return;restore();document.execCommand('foreColor',false,color.value);remember();color.value='';};bar.append(color);
 editor.addEventListener('paste',e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));remember();});
 editor.addEventListener('drop',e=>e.preventDefault());
}
$$('.editor').forEach(setupEditor);
translate();loadPublic();initNotice();
