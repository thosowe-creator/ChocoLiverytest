import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {safeUrl,imageUrl,galleryUrls,splitScreenshotLinks,nextGalleryIndex,isExternalAlbum,categoryOf,simulatorOf,millis,updatedAt,matches,sortItems} from './utils.js';

test('stage 1: request functions removed, legacy notice fallback only',()=>{
 const html=readFileSync(new URL('./index.html',import.meta.url),'utf8'), app=readFileSync(new URL('./app.js',import.meta.url),'utf8'),db=readFileSync(new URL('./firebase.js',import.meta.url),'utf8');
 assert.doesNotMatch(html+app,/requestModal|submitRequest|requestStatus|Request Livery|signInAnonymously/);
 assert.match(db,/doc\(db,'settings','site'\)/);
 assert.match(db,/doc\(db,'settings','request'\)/);
 assert.doesNotMatch(db,/collection\(db,['"]requests/);
});
test('stage 2: unsafe URLs, Drive conversion, Cloudinary sizing',()=>{
 for(const x of ['javascript:alert(1)','data:text/html,x','//example.com/x','https://user:pass@example.com',''])assert.equal(safeUrl(x),'');
 assert.equal(safeUrl(' https://example.com/a '),'https://example.com/a');
 assert.equal(imageUrl('https://drive.google.com/file/d/abc123/view'),'https://drive.google.com/thumbnail?id=abc123&sz=w800');
 assert.equal(imageUrl('https://drive.google.com/open?id=abc123',true),'https://drive.google.com/thumbnail?id=abc123&sz=w1920');
 assert.equal(imageUrl('https://res.cloudinary.com/abc/image/upload/v123/plane.png'),'https://res.cloudinary.com/abc/image/upload/w_800,q_auto,f_auto/v123/plane.png');
});
test('stage 2: gallery single and multiple URLs, duplicates and invalid values',()=>{
 const img='https://example.com/a.jpg';
 assert.deepEqual(galleryUrls({image:img}),[img]);
 assert.deepEqual(galleryUrls({image:img,moreLink:'https://example.com/b.jpg, javascript:alert(1)'}),['https://example.com/b.jpg']);
 const transform='https://res.cloudinary.com/demo/image/upload/w_800,q_auto,f_auto/plane.jpg';
 assert.deepEqual(splitScreenshotLinks(transform+',https://example.com/next.jpg'),[transform,'https://example.com/next.jpg']);
 assert.deepEqual(galleryUrls({image:img,moreLink:[transform,'https://example.com/second.jpg']}),[transform,'https://example.com/second.jpg']);
 assert.deepEqual(galleryUrls({image:'https://example.com/other-aircraft.jpg',moreLink:'https://example.com/only-shot.jpg'}),['https://example.com/only-shot.jpg']);
 assert(isExternalAlbum('https://drive.google.com/drive/folders/12345'));
 assert(!isExternalAlbum('https://drive.google.com/file/d/12345/view'));
 assert.equal(nextGalleryIndex(0,3,-1),2);
 assert.equal(nextGalleryIndex(2,3,1),0);
 assert.equal(nextGalleryIndex(0,0,1),0);
 assert.deepEqual(galleryUrls({}),[]);
});
test('stage 2: legacy category and simulator compatibility',()=>{
 assert.equal(simulatorOf({}),'msfs2024');
 assert.equal(simulatorOf({simulator:'msfs2020'}),'msfs2020');
 assert.equal(categoryOf({type:'fenix',addon:'Fenix A320'}),'fenixA320');
 assert.equal(categoryOf({type:'fenix'}),'fenixA321');
 assert.equal(categoryOf({addon:'iFly 737 MAX 8'}),'ifly737max');
 assert.equal(categoryOf({type:'pmdg'}),'pmdg738');
 assert.equal(categoryOf({category:'fenixA321',addon:'Fenix A320'}),'fenixA321');
});
test('stage 3: registration search and timestamp sorting',()=>{
 const x={title:'Eastar Jet HL8764',createdAt:{seconds:100},updatedAt:{seconds:200}},y={title:'Fenix',createdAt:{seconds:150}};
 assert(matches(x,'hl-8764'));assert(matches(x,'eastar 8764'));assert(!matches(x,'tway'));
 assert.equal(millis({toMillis:()=>12345}),12345);
 assert.equal(updatedAt(x),200000);
 assert.deepEqual(sortItems([x,y],'new'),[y,x]);
 assert.deepEqual(sortItems([x,y],'updated'),[x,y]);
 assert.deepEqual(sortItems([y,x],'name'),[x,y]);
});
test('stage 2/3: backend batch move preserves identity, metadata, and denies unauthorized writes',async()=>{
 const src=readFileSync(new URL('./firebase.js',import.meta.url),'utf8').replace(/^import .*;$/gm,'');
 const mock=`
 let admin=true, writes=[], commits=0, docs=new Map();
 const initializeApp=()=>({}), getFirestore=()=>({}), getAuth=()=>({currentUser:{uid:'u'}}),
 getIdTokenResult=async()=>({claims:{admin}}), collection=(_db,name)=>({name}),
 doc=(...args)=>args.length===1?{name:args[0].name,id:'newid'}:{name:args[1],id:args[2]},
 getDoc=async ref=>({exists:()=>docs.has(ref.name+'/'+ref.id),data:()=>docs.get(ref.name+'/'+ref.id)}),
 getDocs=async()=>({docs:[]}),serverTimestamp=()=>999,
 writeBatch=()=>({set:(ref,data)=>writes.push({op:'set',ref,data}),delete:ref=>writes.push({op:'delete',ref}),commit:async()=>{commits++}}),
 setDoc=async(ref,data)=>writes.push({op:'set',ref,data}),deleteDoc=async ref=>writes.push({op:'delete',ref}),
 onAuthStateChanged=()=>()=>{},signInWithEmailAndPassword=async()=>({user:{uid:'u'}}),signOut=async()=>{},setPersistence=async()=>{},browserSessionPersistence={},
 firebaseConfig={},adminMode='strict';
 export const harness={writes,docs,get commits(){return commits},setAdmin:v=>admin=v};
 `;
 const m=await import('data:text/javascript;base64,'+Buffer.from(mock+src).toString('base64'));
 const previous={id:'legacyID',collection:'liveries',title:'Old',createdAt:10,customLegacyField:'keep'};
 assert.equal(await m.saveLivery(previous,{title:'Updated'},false),'legacyID');
 assert.equal(m.harness.writes.length,2);
 assert.deepEqual(m.harness.writes[0].ref,{name:'liveryDrafts',id:'legacyID'});
 assert.equal(m.harness.writes[0].data.createdAt,10);
 assert.equal(m.harness.writes[0].data.customLegacyField,'keep');
 assert.deepEqual(m.harness.writes[1].ref,{name:'liveries',id:'legacyID'});
 assert.equal(m.harness.commits,1);
 m.harness.docs.set('settings/request',{siteNoticeEnabled:true,siteNoticeTitle:{ko:'안내'},requestOpen:true});
 assert.deepEqual(await m.getNotice(),{siteNoticeEnabled:true,siteNoticeTitle:{ko:'안내'}});
 m.harness.docs.set('settings/site',{siteNoticeEnabled:false});
 assert.deepEqual(await m.getNotice(),{siteNoticeEnabled:false});
 m.harness.setAdmin(false);
 await assert.rejects(m.saveLivery(previous,{title:'Denied'},true),/Admin permission required/);
 await assert.rejects(m.removeLivery(previous),/Admin permission required/);
 assert.equal(m.harness.writes.length,2);
});

test('compatibility: existing password account login works without admin marker, private writes blocked',async()=>{
 const src=readFileSync(new URL('./firebase.js',import.meta.url),'utf8').replace(/^import .*;$/gm,'');
 const mock=`
 let writes=[], reads=[], signedOut=false, user={uid:'legacy',isAnonymous:false,providerData:[{providerId:'password'}]};
 const initializeApp=()=>({}),getFirestore=()=>({}),getAuth=()=>({currentUser:user}),
 getIdTokenResult=async()=>({claims:{},signInProvider:'password'}),
 collection=(_db,name)=>({name}),doc=(...args)=>args.length===1?{name:args[0].name,id:'newid'}:{name:args[1],id:args[2]},
 getDoc=async ref=>{reads.push(ref.name+'/'+ref.id);if(ref.id==='site')throw Object.assign(new Error('denied'),{code:'permission-denied'});return {exists:()=>true,data:()=>({siteNoticeEnabled:true,requestOpen:true})}},
 getDocs=async ref=>{reads.push(ref.name);return {docs:[]}},serverTimestamp=()=>999,
 writeBatch=()=>({set:(ref,data)=>writes.push({op:'set',ref,data}),delete:ref=>writes.push({op:'delete',ref}),commit:async()=>{}}),
 setDoc=async(ref,data,options)=>writes.push({op:'set',ref,data,options}),deleteDoc=async ref=>writes.push({op:'delete',ref}),
 onAuthStateChanged=()=>()=>{},signInWithEmailAndPassword=async()=>({user}),signOut=async()=>{signedOut=true},setPersistence=async()=>{},browserSessionPersistence={},
 firebaseConfig={},adminMode='compatibility';
 export const harness={writes,reads,get signedOut(){return signedOut}};
 `;
 const m=await import('data:text/javascript;base64,'+Buffer.from(mock+src).toString('base64'));
 assert.equal((await m.login('admin@example.test','test')).uid,'legacy');
 assert.equal(m.harness.signedOut,false);
 assert.equal(m.supportsDrafts,false);
 await m.listAdmin();assert.deepEqual(m.harness.reads,['liveries']);
 await assert.rejects(m.saveLivery(null,{title:'draft'},false),/Private drafts require strict/);
 assert.equal(m.harness.writes.length,0);
 await m.saveLivery(null,{title:'public'},true);
 assert.equal(m.harness.writes[0].ref.name,'liveries');
 assert.deepEqual(await m.getNotice(),{siteNoticeEnabled:true});
 await m.saveNotice({siteNoticeEnabled:false,requestOpen:false});
 const saved=m.harness.writes.at(-1);
 assert.equal(saved.ref.id,'request');assert.equal(saved.data.requestOpen,undefined);assert.equal(saved.options.merge,true);
 assert.equal(await m.isAdmin({isAnonymous:true}),false);
 assert(!m.harness.reads.includes('liveryDrafts'));assert(!m.harness.reads.includes('admins/legacy'));
});

test('gallery rendering: stale image loads, next/prev, and aircraft switches',async()=>{
 const src=readFileSync(new URL('./app.js',import.meta.url),'utf8');
 const handlers=src.slice(src.indexOf('function resetGallery()'),src.indexOf('function renderNotice()'));
 const {default:vm}=await import('node:vm');
 const nodes={};
 for(const id of ['galleryDialog','galleryImage','galleryLoading','galleryError','galleryOriginal','galleryCount','galleryPrev','galleryNext']){
   nodes[id]={id,open:false,hidden:false,removeAttribute(k){delete this[k]},replaceWith(n){nodes[id]=n},addEventListener(){}};
 }
 const images=[];
 class ImageMock{constructor(){images.push(this);this.hidden=false;this.removeAttribute=k=>delete this[k];this.replaceWith=n=>{nodes.galleryImage=n};}}
 const state={gallery:[],index:0};
 const sandbox={state,$:id=>nodes[id],Image:ImageMock,imageUrl,galleryUrls,isExternalAlbum,nextGalleryIndex,
   openDialog:()=>{nodes.galleryDialog.open=true},toast(){},t:k=>k,window:{open(){}},galleryFrame:0,galleryRendered:null,galleryTitle:''};
 vm.createContext(sandbox);vm.runInContext(handlers,sandbox);
 sandbox.openGallery({title:'Plane A',image:'https://example.test/coverA.jpg',moreLink:'https://example.test/a1.jpg,https://example.test/a2.jpg'});
 assert.equal(nodes.galleryCount.textContent,'1 / 2');
 const a1=images.at(-1);assert.equal(a1.src,'https://example.test/a1.jpg');
 nodes.galleryNext.onclick();const a2=images.at(-1);assert.equal(a2.src,'https://example.test/a2.jpg');
 a1.onload();assert.equal(a2.hidden,true);assert.equal(nodes.galleryLoading.hidden,false);
 a2.onload();assert.equal(a2.hidden,false);assert.equal(nodes.galleryLoading.hidden,true);
 nodes.galleryPrev.onclick();assert.equal(images.at(-1).src,'https://example.test/a1.jpg');
 const prior=images.at(-1);
 sandbox.openGallery({title:'Plane B',image:'https://example.test/coverB.jpg',moreLink:'https://example.test/b1.jpg'});
 const b=images.at(-1);
 assert.equal(nodes.galleryCount.textContent,'1 / 1');assert.equal(b.src,'https://example.test/b1.jpg');
 assert(nodes.galleryPrev.hidden&&nodes.galleryNext.hidden);
 prior.onerror();assert.equal(nodes.galleryError.hidden,true);assert.equal(b.hidden,true);
 b.onload();assert.equal(b.hidden,false);assert.equal(b.alt,'Plane B');
 nodes.galleryNext.onclick();assert.equal(images.at(-1),b);
 sandbox.resetGallery();b.onload();assert.equal(nodes.galleryImage.hidden,true);
});
