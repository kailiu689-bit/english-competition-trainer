import type { State } from './model';

const db = new Promise<IDBDatabase>((resolve,reject)=>{
  const request = indexedDB.open('english-competition-trainer',1);
  request.onupgradeneeded = ()=>request.result.createObjectStore('local');
  request.onsuccess = ()=>resolve(request.result);
  request.onerror = ()=>reject(request.error);
});
export async function load(): Promise<State> {
  const store = (await db).transaction('local').objectStore('local');
  return new Promise((resolve,reject)=>{
    const request = store.get('state');
    request.onsuccess = ()=>resolve(request.result ?? {history:[],mistakes:{}});
    request.onerror = ()=>reject(request.error);
  });
}
export async function save(state: State) {
  const snapshot = structuredClone(state);
  const transaction = (await db).transaction('local','readwrite');
  return new Promise<void>((resolve,reject)=>{
    transaction.oncomplete = ()=>resolve();
    transaction.onabort = transaction.onerror = ()=>reject(transaction.error);
    transaction.objectStore('local').put(snapshot,'state');
  });
}
const hex = (a:Uint8Array)=>Array.from(a,n=>n.toString(16).padStart(2,'0')).join('');
async function key(password:string,salt:string) {
  const encoder = new TextEncoder();
  const source = await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode(salt),iterations:120000,hash:'SHA-256'},source,256)));
}
export async function newPin(password:string) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return {salt,hash:await key(password,salt)};
}
export async function unlock(pin:NonNullable<State['pin']>,password:string) {
  return await key(password,pin.salt) === pin.hash;
}
export function reserveTab() {
  if(!navigator.locks)return Promise.resolve(false);
  return new Promise<boolean>(resolve=>{
    void navigator.locks.request('english-competition-trainer-writer',{ifAvailable:true},lock=>{
      resolve(!!lock);
      if(lock)return new Promise<void>(release=>window.addEventListener('pagehide',()=>release(),{once:true}));
    }).catch(()=>resolve(false));
  });
}
export function exportBackup(state: State, exportedAt:number) {
  const link = document.createElement('a');
  const { history,mistakes,dailyMinutes } = state;
  link.href = URL.createObjectURL(new Blob([JSON.stringify({app:'english-competition-trainer',version:2,exportedAt,history,mistakes,dailyMinutes})],{type:'application/json'}));
  link.download = 'english-training-backup.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),3000);
}
