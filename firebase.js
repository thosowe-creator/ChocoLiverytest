import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import {getFirestore,collection,getDocs,getDoc,doc,setDoc,deleteDoc,writeBatch,serverTimestamp} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';
import {getAuth,signInWithEmailAndPassword,signOut,onAuthStateChanged,setPersistence,browserSessionPersistence,getIdTokenResult} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import {firebaseConfig} from './firebase-config.js';
const app=initializeApp(firebaseConfig), db=getFirestore(app), auth=getAuth(app);
const PUBLIC='liveries', PRIVATE='liveryDrafts';
const rows=async name=>(await getDocs(collection(db,name))).docs.map(d=>({...d.data(),id:d.id,collection:name}));
export const listPublic=()=>rows(PUBLIC);
export const listAdmin=async()=>{await requireAdmin();return (await Promise.all([rows(PUBLIC),rows(PRIVATE)])).flat();};
export async function isAdmin(user=auth.currentUser){
  if(!user||user.isAnonymous)return false;
  if((await getIdTokenResult(user)).claims.admin===true)return true;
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
export async function removeLivery(item){await requireAdmin();if(![PUBLIC,PRIVATE].includes(item.collection))throw new Error('Invalid collection');await deleteDoc(doc(db,item.collection,item.id));}
const noticeFields=['siteNoticeEnabled','siteNoticeTitle','siteNoticeBody','siteNoticeVersion'];
export async function getNotice(){
  const current=await getDoc(doc(db,'settings','site'));
  if(current.exists())return current.data();
  // Read-only compatibility fallback. No anonymous writes or data deletion.
  const old=await getDoc(doc(db,'settings','request'));
  const data=old.data()||{};
  return Object.fromEntries(noticeFields.filter(k=>k in data).map(k=>[k,data[k]]));
}
export async function saveNotice(payload){await requireAdmin();await setDoc(doc(db,'settings','site'),{...payload,updatedAt:serverTimestamp()},{merge:true});}
