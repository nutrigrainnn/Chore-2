// In-memory database with the same interface as firebase-db.js.
// Used by the tests and by demo mode (one device, optionally saved to localStorage).

const clone = (v) => (v === undefined ? undefined : structuredClone(v));

function setDotted(obj, dotted, value) {
  const keys = dotted.split('.');
  let o = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    if (typeof o[keys[i]] !== 'object' || o[keys[i]] === null) o[keys[i]] = {};
    o = o[keys[i]];
  }
  o[keys.at(-1)] = value;
}

function getField(obj, dotted) {
  return dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function matches(data, filters) {
  return filters.every(([field, op, val]) => {
    const v = getField(data, field);
    switch (op) {
      case '==': return v === val;
      case '!=': return v !== val;
      case 'in': return val.includes(v);
      case '<=': return v <= val;
      case '>=': return v >= val;
      case '<': return v < val;
      case '>': return v > val;
      case 'array-contains': return Array.isArray(v) && v.includes(val);
      default: throw new Error(`Unsupported op ${op}`);
    }
  });
}

function parentOf(path) { return path.split('/').slice(0, -1).join('/'); }

let idCounter = 0;
function randomId() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 20; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s + (idCounter++).toString(36);
}

/**
 * A shared store. Call `store.as(uid)` to get a db handle for one player, so
 * tests can play as several people on one "server".
 */
export function createMemoryStore({ persistKey = null, storage = null } = {}) {
  const docs = new Map();
  const watchers = new Set();

  if (persistKey && storage) {
    try {
      const saved = JSON.parse(storage.getItem(persistKey) ?? 'null');
      if (saved) for (const [k, v] of Object.entries(saved)) docs.set(k, v);
    } catch { /* ignore corrupt demo data */ }
  }

  function persist() {
    if (persistKey && storage) storage.setItem(persistKey, JSON.stringify(Object.fromEntries(docs)));
  }

  function notify() {
    persist();
    for (const w of watchers) w();
  }

  function applyUpdate(path, partial) {
    const cur = docs.get(path);
    if (!cur) throw Object.assign(new Error(`No document to update: ${path}`), { code: 'not-found' });
    const next = clone(cur);
    for (const [k, v] of Object.entries(partial)) setDotted(next, k, clone(v));
    docs.set(path, next);
  }

  function queryRows(coll, filters) {
    const rows = [];
    for (const [path, data] of docs) {
      if (parentOf(path) === coll && matches(data, filters)) rows.push({ id: path.split('/').at(-1), ...clone(data) });
    }
    return rows;
  }

  function as(uid) {
    return {
      kind: 'memory',
      get uid() { return uid; },
      async signIn() { return uid; },
      newId: randomId,
      async get(path) { return clone(docs.get(path)) ?? null; },
      async set(path, data) { docs.set(path, clone(data)); notify(); },
      async update(path, partial) { applyUpdate(path, partial); notify(); },
      async delete(path) { docs.delete(path); notify(); },
      async add(coll, data) { const id = randomId(); docs.set(`${coll}/${id}`, clone(data)); notify(); return id; },
      async query(coll, filters = []) { return queryRows(coll, filters); },
      watchDoc(path, cb) {
        let last;
        const w = () => { const d = JSON.stringify(docs.get(path) ?? null); if (d !== last) { last = d; cb(clone(docs.get(path)) ?? null); } };
        watchers.add(w); w();
        return () => watchers.delete(w);
      },
      watchQuery(coll, filters, cb) {
        let last;
        const w = () => { const rows = queryRows(coll, filters); const d = JSON.stringify(rows); if (d !== last) { last = d; cb(rows); } };
        watchers.add(w); w();
        return () => watchers.delete(w);
      },
      async transaction(fn) {
        // Single-threaded, so a transaction is just "read, then write all at once".
        const writes = [];
        const tx = {
          get: async (path) => clone(docs.get(path)) ?? null,
          set: (path, data) => writes.push(['set', path, data]),
          update: (path, data) => writes.push(['update', path, data]),
          delete: (path) => writes.push(['delete', path]),
        };
        const result = await fn(tx);
        for (const [op, path, data] of writes) {
          if (op === 'set') docs.set(path, clone(data));
          else if (op === 'update') applyUpdate(path, data);
          else docs.delete(path);
        }
        if (writes.length) notify();
        return result;
      },
    };
  }

  return { as, docs, reset() { docs.clear(); notify(); } };
}
