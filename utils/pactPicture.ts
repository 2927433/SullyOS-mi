const PICTURE_DB='sully-local-pact-picture';

// Deliberately separate from the backed-up assets and the prompt databases.
// Only the current device can resolve this Blob URL, which is revoked on change.
export async function photoFile(value?:Blob|null):Promise<Blob|null>{
    const db=await new Promise<IDBDatabase>((resolve,reject)=>{
        const open=indexedDB.open(PICTURE_DB,1);
        open.onupgradeneeded=()=>open.result.createObjectStore('local');
        open.onsuccess=()=>resolve(open.result);
        open.onerror=()=>reject(open.error);
    });
    try{
        return await new Promise<Blob|null>((resolve,reject)=>{
            const tx=db.transaction('local',value===undefined?'readonly':'readwrite');
            const store=tx.objectStore('local');
            if(value===null)store.delete('picture');
            else if(value)store.put(value,'picture');
            const read=store.get('picture');
            tx.oncomplete=()=>resolve(read.result||null);
            tx.onabort=()=>reject(tx.error);
        });
    }finally{db.close();}
}

export function resetPactPicture():Promise<void>{
    return new Promise((resolve,reject)=>{
        const deletion=indexedDB.deleteDatabase(PICTURE_DB);
        deletion.onsuccess=()=>resolve();
        deletion.onerror=()=>reject(deletion.error);
        deletion.onblocked=()=>reject(new Error('请关闭其他时光契约窗口再重试'));
    });
}
