// In-memory Firestore: counts attaches, delivered docs, and remembers whether a query was seen before (a resumable target).
const W=window as any;
const store:Map<string,any>=W.__store=new Map();
const log:any[]=W.__fs=[]; const seen=new Set<string>(); const live=new Set<any>(); W.__live=live;
const DEL={__del:1};
export class Bytes{static fromUint8Array(a:any){return a} static fromBase64String(a:any){return a}}
export class FieldPath{p:string[];constructor(...p:string[]){this.p=p}}
export const initializeFirestore=()=>({}); export const persistentLocalCache=()=>({}); export const persistentMultipleTabManager=()=>({});
export const disableNetwork=async()=>{log.push({op:'disableNetwork'})}; export const enableNetwork=async()=>{log.push({op:'enableNetwork'})}; export const connectFirestoreEmulator=()=>{};
const P=(a:any,r:any[])=>[...(a&&a.path?[a.path]:[]),...r].join('/');
let auto=0;
export const collection=(a:any,...r:any[])=>({k:'c',path:P(a,r),cs:[]});
export const doc=(a:any,...r:any[])=>{const p=P(a,r)+(a?.k==='c'&&!r.length?'/auto'+(++auto):'');return{k:'d',path:p,id:p.split('/').pop()}};
export const documentId=()=>'__id';
export const where=(f:any,o:string,v:any)=>({t:'w',f,o,v}); export const orderBy=(f:any,d='asc')=>({t:'o',f,d}); export const limit=(n:number)=>({t:'l',n}); export const limitToLast=(n:number)=>({t:'L',n});
export const query=(c:any,...cs:any[])=>({...c,cs:[...c.cs,...cs]});
export const deleteField=()=>DEL; export const serverTimestamp=()=>new Date().toISOString(); export const increment=(n:number)=>({__inc:n}); export const arrayUnion=(...v:any[])=>({__au:v}); export const arrayRemove=(...v:any[])=>({__ar:v});
const get=(o:any,f:any,id:string)=>f==='__id'?id:String(f).split('.').reduce((x,k)=>x?.[k],o);
function run(q:any){ if(q.k==='d')return store.has(q.path)?[[q.path,store.get(q.path)]]:[];
 let r=[...store].filter(([p])=>p.startsWith(q.path+'/')&&!p.slice(q.path.length+1).includes('/'));
 for(const c of q.cs){ const id=(p:string)=>p.split('/').pop()!;
  if(c.t==='w')r=r.filter(([p,d])=>{const v=get(d,c.f,id(p));return c.o==='=='?v===c.v:c.o==='in'?c.v.includes(v):v!==undefined&&(c.o==='>='?v>=c.v:c.o==='>'?v>c.v:c.o==='<='?v<=c.v:v<c.v)});
  if(c.t==='o')r=r.filter(([p,d])=>get(d,c.f,id(p))!==undefined).sort((a,b)=>{const x=get(a[1],c.f,id(a[0])),y=get(b[1],c.f,id(b[0]));return(x<y?-1:x>y?1:0)*(c.d==='desc'?-1:1)});
  if(c.t==='l')r=r.slice(0,c.n); if(c.t==='L')r=r.slice(-c.n);} return r;}
const D=(p:string,d:any)=>({id:p.split('/').pop(),exists:()=>d!==undefined,data:()=>d===undefined?undefined:structuredClone(d),metadata:{fromCache:false,hasPendingWrites:false},ref:{k:'d',path:p}});
const snap=(q:any,cache=false)=>{const m={fromCache:cache,hasPendingWrites:false};if(q.k==='d'){const s:any=D(q.path,store.get(q.path));s.metadata=m;return s}const r=run(q).map(([p,d]:any)=>D(p,d));return{docs:r,size:r.length,empty:!r.length,metadata:m,forEach:(f:any)=>r.forEach(f),docChanges:()=>[]}};
const key=(q:any)=>q.path+'|'+JSON.stringify(q.cs??[]);
const rd=(q:any)=>Math.max(1,q.k==='d'?1:run(q).length);
const wire=()=>new Promise(r=>setTimeout(r,W.__lat??5));
export function onSnapshot(q:any,...a:any[]){const o=typeof a[0]==='function'?{}:a.shift();const cb=a[0];const l:any={q,cb,meta:o.includeMetadataChanges,sig:''};live.add(l);
 const k=key(q);log.push({op:'attach',path:q.path,k,n:rd(q),again:seen.has(k),at:performance.now()});seen.add(k);
 wire().then(()=>{if(!live.has(l))return; if(l.meta)cb(snap(q,true)); l.sig=JSON.stringify(run(q)); setTimeout(()=>{if(live.has(l))cb(snap(q))},l.meta?3:0)});
 return()=>{live.delete(l)}}
const getq=async(q:any)=>{log.push({op:'get',path:q.path,k:key(q),n:rd(q),again:false,at:performance.now()});await wire();return snap(q)};
export const getDoc=getq,getDocs=getq,getDocFromServer=getq,getDocsFromServer=getq; export const getDocsFromCache=async(q:any)=>W.__cold?{docs:[],size:0,empty:true,metadata:{fromCache:true}}:snap(q,true); export const getDocFromCache=async(q:any)=>{if(!store.has(q.path))throw new Error('no');return snap(q,true)};
function notify(){for(const l of [...live]){const s=JSON.stringify(run(l.q));if(s!==l.sig){log.push({op:'change',path:l.q.path,n:1});l.sig=s;l.cb(snap(l.q))}}}
W.__touch=(p:string,d:any)=>{store.set(p,{...store.get(p),...d});notify()};
function put(base:any,f:string[],v:any){let o=base;for(const k of f.slice(0,-1))o=o[k]={...(o[k]??{})};const k=f[f.length-1]!;if(v===DEL)delete o[k];else if(v?.__inc!==undefined)o[k]=(o[k]??0)+v.__inc;else if(v?.__au)o[k]=[...(o[k]??[]),...v.__au];else o[k]=v}
const setD=(r:any,d:any,o?:any)=>{const b=o?.merge?structuredClone(store.get(r.path)??{}):{};for(const[k,v]of Object.entries(d))put(b,[k],(o?.merge&&v&&typeof v==='object'&&!Array.isArray(v)&&!(v as any).__inc&&v!==DEL)?{...(b as any)[k],...(v as any)}:v);store.set(r.path,b)};
const upD=(r:any,d:any,...rest:any[])=>{const b=structuredClone(store.get(r.path)??{});if(rest.length){const a=[d,...rest];for(let i=0;i<a.length;i+=2)put(b,a[i].p??String(a[i]).split('.'),a[i+1])}else for(const[k,v]of Object.entries(d))put(b,k.split('.'),v);store.set(r.path,b)};
export const setDoc=async(r:any,d:any,o?:any)=>{log.push({op:'write',path:r.path});setD(r,d,o);notify()}; export const updateDoc=async(r:any,...a:any[])=>{log.push({op:'write',path:r.path});(upD as any)(r,...a);notify()}; export const deleteDoc=async(r:any)=>{store.delete(r.path);notify()};
export const writeBatch=()=>{const f:any[]=[];return{set:(r:any,d:any,o?:any)=>{f.push(()=>{log.push({op:'write',path:r.path});setD(r,d,o)})},update:(r:any,...a:any[])=>{f.push(()=>{log.push({op:'write',path:r.path});(upD as any)(r,...a)})},delete:(r:any)=>{f.push(()=>store.delete(r.path))},commit:async()=>{f.forEach(x=>x());notify()}}};
export const runTransaction=async(_:any,f:any)=>f({get:getq,set:setD,update:upD,delete:(r:any)=>store.delete(r.path)});
// ---- invented fixture, sized like the real board
const N=+(new URLSearchParams(location.search).get('n')??98), now=Date.now(), iso=(ms:number)=>new Date(ms).toISOString(), ymd=(ms:number)=>new Date(ms+9*36e5).toISOString().slice(0,10);
const T='Sample line of card text about an errand, a form or a reading, with one detail and a time. ';
const mk=(i:number,st:string,ago:number)=>({id:'c'+i,title:`Sample card ${i}: bring the blue folder`,for:i%4===3?'nexo':'you',status:st,type:['TASK','INFO','TASK','ASSIGNMENT','ANSWER'][i%5],prio:['high','normal','low'][i%3],due:i%2?ymd(now+(i%30-3)*864e5):`${ymd(now+(i%12)*864e5)}T1${i%10}:00:00+09:00`,entryCount:3,place:'Sample Hall',last:{by:i%6===0?'eduardo':'nexo',text:T.repeat(1+i%4),ts:iso(now-ago)},keyFacts:[{label:'Room',value:'101'},{label:'Deadline',value:'12:00'}],...(i%7===0?{items:[{id:'a',text:'One thing',done:false},{id:'b',text:'Another',done:true}]}:{}),...(st==='done'?{doneAt:iso(now-ago)}:{})});
const u='users/u1/';
for(let i=0;i<N;i++){store.set(u+'cards/c'+i,mk(i,'open',i<15?i*36e5:(3+i%20)*864e5));}
for(let i=N;i<N+400;i++){store.set(u+'cards/c'+i,mk(i,'done',i<N+35?(i-N)*4e6:(3+i%90)*864e5));}
for(let i=0;i<N+40;i++)for(let j=0;j<4;j++)store.set(`${u}cards/c${i}/entries/${1000+j}`,{by:j%2?'eduardo':'nexo',text:T.repeat(2),ts:iso(now-1e8+j*1e6)});
for(let i=0;i<103;i++)store.set(u+'drafts/d'+i,{id:'d'+i,status:i?'sent':'drafted',to:['a@example.com'],subject:'Sample '+i,text:T.repeat(8),linkedNote:'c'+i,ts:iso(now-i*864e5),sentAt:iso(now-i*864e5)});
for(let i=0;i<39;i++)store.set(u+'sleep/'+ymd(now-(i+1)*864e5),{night:ymd(now-(i+1)*864e5),bed:iso(now-i*864e5-8*36e5),wake:iso(now-i*864e5),rating:3,factors:{},note:''});
store.set(u+'meta/sync',{lastCycleAt:iso(now)});store.set(u+'meta/nexo',{phase:'idle',health:{state:'ok'}});store.set(u+'meta/today',{value:null});store.set(u+'meta/wake',{});store.set(u+'meta/household',{id:'h1'});
store.set('households/h1',{members:['u1'],owner:'u1'});
