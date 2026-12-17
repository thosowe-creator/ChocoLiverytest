import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import {getFirestore,collection,getDocs,getDoc,doc,setDoc,deleteDoc,writeBatch,serverTimestamp} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';
import {getAuth,signInWithEmailAndPassword,signOut,onAuthStateChanged,setPersistence,browserSessionPersistence,getIdTokenResult} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import {firebaseConfig,adminMode} from './firebase-config.js';
const app=initializeApp(firebaseConfig), db=getFirestore(app), auth=getAuth(app);
const PUBLIC='liveries', PRIVATE='liveryDrafts';
const rows=async name=>(await getDocs(collection(db,name))).docs.map(d=>({...d.data(),id:d.id,collection:name}));
export const listPublic=()=>rows(PUBLIC);
export const supportsDrafts=adminMode==='strict';
export const listAdmin=async()=>{
  await requireAdmin();
  return supportsDrafts?(await Promise.all([rows(PUBLIC),rows(PRIVATE)])).flat():rows(PUBLIC);
};
export async function isAdmin(user=auth.currentUser){
  // This is only an interface gate; Firestore rules always authorize actual writes.
  if(!user||user.isAnonymous)return false;
  if(!supportsDrafts&&user.providerData?.some(p=>p.providerId==='password'))return true;
  const token=await getIdTokenResult(user);
  if(!supportsDrafts)return token.signInProvider==='password';
  if(token.claims.admin===true)return true;
  return (await getDoc(doc(db,'admins',user.uid))).data()?.enabled===true;
}
async function requireAdmin(){if(!await isAdmin())throw new Error('Admin permission required');}
export const watchAuth=fn=>onAuthStateChanged(auth,fn);
export async function login(email,pw){
  await setPersistence(auth,browserSessionPersistence);
  const {user}=await signInWithEmailAndPassword(auth,email,pw);
  try{await requireAdmin();return user;}catch(e){await signOut(auth);throw e;}
}
export const logout=()=>signOut(auth);
export async function saveLivery(previous,payload,published){
  await requireAdmin();
  if(!supportsDrafts&&(!published||previous?.collection===PRIVATE))throw new Error('Private drafts require strict admin mode and Firestore rules');
  const dest=published?PUBLIC:PRIVATE;
  const target=previous?doc(db,dest,previous.id):doc(collection(db,dest));
  const batch=writeBatch(db);
  // Preserve legacy fields when moving between public and private collections.
  const {id,collection:source,...old}=previous||{};
  const data={...old,...payload,updatedAt:serverTimestamp()};
  if(!previous||!data.createdAt)data.createdAt=serverTimestamp();
  batch.set(target,data);
  if(previous&&source!==dest)batch.delete(doc(db,source,id));
  await batch.commit();
  return target.id;
}
export async function removeLivery(item){await requireAdmin();if(!(supportsDrafts?[PUBLIC,PRIVATE]:[PUBLIC]).includes(item.collection))throw new Error('Invalid collection');await deleteDoc(doc(db,item.collection,item.id));}
const noticeFields=['siteNoticeEnabled','siteNoticeTitle','siteNoticeBody','siteNoticeVersion'];
function isPermissionDenied(error){return error?.code==='permission-denied'||error?.code==='firestore/permission-denied';}
async function readNoticeDocument(){
  // Existing security rules may deny reads of settings/site. Preserve old notice behavior.
  try{
    const current=await getDoc(doc(db,'settings','site'));
    if(current.exists())return {source:'site',data:current.data()};
  }catch(error){if(!isPermissionDenied(error))throw error;}
  const old=await getDoc(doc(db,'settings','request'));
  const data=old.data()||{};
  return {source:'request',data:Object.fromEntries(noticeFields.filter(k=>k in data).map(k=>[k,data[k]]))};
}
export async function getNotice(){return (await readNoticeDocument()).data;}
export async function saveNotice(payload){
  await requireAdmin();
  const source=supportsDrafts?'site':(await readNoticeDocument()).source;
  // Only notice fields are written; existing request settings remain unchanged.
  const safePayload=Object.fromEntries(noticeFields.filter(k=>k in payload).map(k=>[k,payload[k]]));
  await setDoc(doc(db,'settings',source),{...safePayload,updatedAt:serverTimestamp()},{merge:true});
}
