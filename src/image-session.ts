// Large uploads and completed geometry stay in IndexedDB, not localStorage.
const DB = 'puzzle-foundry-image-session-v1';
let database: Promise<IDBDatabase> | undefined;
function open() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('session');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { database = undefined; reject(request.error); };
  });
}
export async function readImageSession(): Promise<Record<string, any>> {
  await queue;
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('session', 'readonly'), values: Record<string, any> = {};
    for (const key of ['state', 'cache', 'source']) {
      const request = tx.objectStore('session').get(key); request.onsuccess = () => { values[key] = request.result; };
    }
    tx.oncomplete = () => resolve(values); tx.onerror = () => reject(tx.error);
  });
}
let queue = Promise.resolve();
export function saveImageSession(entries: Record<string, unknown>): Promise<void> {
  const write = async () => {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('session', 'readwrite');
      for (const [key, value] of Object.entries(entries)) tx.objectStore('session').put(value, key);
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
  };
  const next = queue.then(write, write); queue = next.catch(() => {}); return next;
}
