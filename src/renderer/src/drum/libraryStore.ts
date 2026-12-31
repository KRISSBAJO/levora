// Packs have a database of their own: a new store in the first one would wait for every other open tab to close.
const databases={'levora-drum-library':['kits','samples','audio'],'levora-packs':['packs'],'levora-keys':['parts','sounds'],'levora-takes':['takes']}
const opened=new Map<string,Promise<IDBDatabase>>()
function openLibrary(store:string){
  const [file,stores]=Object.entries(databases).find(([,names])=>names.includes(store))!
  let database=opened.get(file)
  if(!database)opened.set(file,database=new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open(file,1)
    request.onupgradeneeded=()=>{
      for(const name of stores)request.result.createObjectStore(name)
    }
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  }))
  return database
}

// Persist metadata separately so listing a library never decodes or loads WAVs.
export function libraryStore<T>(name:string){
  const memory=new Map<string,T>()
  async function run<R>(mode:IDBTransactionMode,action:(store:IDBObjectStore)=>IDBRequest<R>){
    const db=await openLibrary(name)
    return new Promise<R>((resolve,reject)=>{
      const tx=db.transaction(name,mode)
      const request=action(tx.objectStore(name))
      tx.oncomplete=()=>resolve(request.result)
      tx.onabort=()=>reject(tx.error)
    })
  }
  if(typeof indexedDB==='undefined')return {
    all:async()=>[...memory.values()],get:async(id:string)=>memory.get(id),
    set:async(id:string,value:T)=>{memory.set(id,value)},delete:async(id:string)=>{memory.delete(id)}
  }
  return {
    all:()=>run<T[]>('readonly',s=>s.getAll()),
    get:(id:string)=>run<T|undefined>('readonly',s=>s.get(id)),
    set:(id:string,value:T)=>run('readwrite',s=>s.put(value,id)),
    delete:(id:string)=>run('readwrite',s=>s.delete(id))
  }
}
