const utf8 = new TextEncoder(), decode = new TextDecoder();
let dbPromise;

function openDB() {
  if (!dbPromise) dbPromise = new Promise((resolve,reject) => {
    const req = indexedDB.open('shramvaani-v1', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('settings');
      const records = req.result.createObjectStore('events', {keyPath: 'key'});
      records.createIndex('vault','vault');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function requestResult(request) {
  return new Promise((resolve,reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function setting(key) {
  const db = await openDB();
  return requestResult(db.transaction('settings').objectStore('settings').get(key));
}

async function write(stores, operation) {
  const db = await openDB();
  return new Promise((resolve,reject) => {
    const tx = db.transaction(stores, 'readwrite');
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(tx.error || Error('Could not save on this device.'));
    operation(tx);
  });
}

function b64(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}

function bytes(text) {
  return Uint8Array.from(atob(text.replaceAll('-','+').replaceAll('_','/')), c => c.charCodeAt(0));
}

async function derive(master) {
  const bits = label => crypto.subtle.deriveBits({name: 'HKDF', hash: 'SHA-256',
    salt: utf8.encode('ShramVaani private ledger v1'), info: utf8.encode(label)}, master, 256);
  const [id, auth, secret] = await Promise.all(['vault id','sync access','event encryption'].map(bits));
  const key = await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['encrypt','decrypt']);
  const vault = [...new Uint8Array(id).slice(0,16)].map(x => x.toString(16).padStart(2,'0')).join('');
  return {master, vault, auth: b64(new Uint8Array(auth)), key};
}

export function newCode() {
  return 'SV1-' + b64(crypto.getRandomValues(new Uint8Array(32)));
}

async function fromCode(code) {
  if (!/^SV1-[A-Za-z0-9_-]{43}$/.test(code.trim())) throw Error('Enter the complete recovery code starting with SV1-.');
  const master = await crypto.subtle.importKey('raw', bytes(code.trim().slice(4)), 'HKDF', false, ['deriveBits']);
  return derive(master);
}

export async function activeVault() {
  const master = await setting('unlocked');
  return master ? derive(master) : null;
}

export async function openVault(code, create, syncEnabled) {
  const state = await fromCode(code);
  let meta = await setting('meta:' + state.vault);
  if (!meta && !create) {
    if (!syncEnabled) throw Error('Recovery needs the device that saved this ledger or its original sync server.');
    await exchange(state, {after: 0, create: false, events: []});
  }
  meta ||= {after: 0, create, syncEnabled};
  await write(['settings'], tx => {
    const store = tx.objectStore('settings');
    store.put(state.master, 'unlocked');
    store.put(meta, 'meta:' + state.vault);
  });
  return state;
}

export async function lockVault() {
  await write(['settings'], tx => tx.objectStore('settings').delete('unlocked'));
}

async function seal(state, id, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const additionalData = utf8.encode(state.vault + '/' + id);
  const ct = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData}, state.key, utf8.encode(JSON.stringify(data)));
  const result = new Uint8Array(iv.length + ct.byteLength);
  result.set(iv); result.set(new Uint8Array(ct), iv.length);
  return b64(result);
}

async function unseal(state, id, box) {
  const raw = bytes(box);
  const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv: raw.slice(0,12),
    additionalData: utf8.encode(state.vault + '/' + id)}, state.key, raw.slice(12));
  return JSON.parse(decode.decode(plain));
}

async function envelopes(state) {
  const db = await openDB();
  return requestResult(db.transaction('events').objectStore('events').index('vault').getAll(state.vault));
}

export async function readEvents(state) {
  return Promise.all((await envelopes(state)).map(e => unseal(state, e.id, e.box)));
}

export async function saveEvent(state, event) {
  const box = await seal(state, event.id, event);
  const entry = {vault: state.vault, key: state.vault + '/' + event.id, id: event.id, box, pending: true};
  await write(['events'], tx => {
    const store = tx.objectStore('events');
    const req = store.get(entry.key);
    req.onsuccess = () => {if (!req.result) store.add(entry);};
  });
}

export async function storeDraft(state, data) {
  const box = data ? await seal(state, 'draft', data) : null;
  await write(['settings'], tx => {
    const store = tx.objectStore('settings'), key = 'draft:' + state.vault;
    if (box) store.put(box, key); else store.delete(key);
  });
}

export async function readDraft(state) {
  const box = await setting('draft:' + state.vault);
  return box ? unseal(state,'draft',box) : null;
}

async function exchange(state, body) {
  const res = await fetch('api/vaults/' + state.vault + '/sync', {method:'POST', cache:'no-store',
    headers:{'Content-Type':'application/json','Authorization':'Bearer ' + state.auth}, body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000)});
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw Error(detail.detail || 'Backup server unavailable (' + res.status + ').');
  }
  return res.json();
}

export async function syncVault(state) {
  const key = 'meta:' + state.vault;
  let meta = await setting(key);
  if (!meta?.syncEnabled) return 'Device only';
  while (true) {
    const local = await envelopes(state), pending = local.filter(e => e.pending).slice(0,40);
    const page = await exchange(state, {after: meta.after, create: meta.create,
      events: pending.map(({id,box}) => ({id,box}))});
    // Authenticate remote ciphertext before advancing the durable cursor.
    for (const e of page.events) {
      const payload = await unseal(state, e.id, e.box);
      if (payload.id !== e.id || !['work','payment','edit'].includes(payload.kind)) throw Error('Invalid backup record.');
    }
    meta = {...meta, after: page.after, create:false};
    await write(['events','settings'], tx => {
      const events = tx.objectStore('events');
      for (const e of pending) events.put({...e,pending:false});
      for (const e of page.events) events.put({...e,vault:state.vault,key:state.vault + '/' + e.id,pending:false});
      tx.objectStore('settings').put(meta, key);
    });
    if (!page.more && !(await envelopes(state)).some(e=>e.pending)) return 'Backed up';
  }
}
