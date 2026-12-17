// Read Firestore over REST as the signed-in player who called us, using their
// Firebase ID token. The security rules apply exactly as they do in the app:
// the server can only see what that player could see.

function value(v) {
  if (v == null) return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('mapValue' in v) return fields(v.mapValue.fields);
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(value);
  return undefined;
}
function fields(f = {}) {
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, value(v)]));
}
const docOf = (d) => ({ id: d.name.split('/').pop(), ...fields(d.fields) });

export class AuthError extends Error {}

export function createFirestoreReader({ projectId, base = null, fetchImpl = fetch }) {
  const root = base ?? `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
  const call = async (token, url, init = {}) => {
    const res = await fetchImpl(url, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers } });
    if (res.status === 404) return null;
    if (res.status === 401 || res.status === 403) throw new AuthError(`firestore ${res.status}`);
    if (!res.ok) throw new Error(`firestore ${res.status}`);
    return res.json();
  };
  return {
    async get(token, path) {
      const d = await call(token, `${root}/${path}`);
      return d ? docOf(d) : null;
    },
    async list(token, path) {
      const d = await call(token, `${root}/${path}?pageSize=50`);
      return (d?.documents ?? []).map(docOf);
    },
    /** Documents in `parent/coll` where `field` equals a string. */
    async where(token, parent, coll, field, equals) {
      const rows = await call(token, `${root}/${parent}:runQuery`, {
        method: 'POST',
        body: JSON.stringify({ structuredQuery: { from: [{ collectionId: coll }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: equals } } } } }),
      });
      return (rows ?? []).filter(r => r.document).map(r => docOf(r.document));
    },
  };
}

/** The uid inside an ID token. Only trusted after Firestore has accepted the same token. */
export function uidFromToken(token) {
  try {
    const payload = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString());
    return typeof payload.user_id === 'string' ? payload.user_id : typeof payload.sub === 'string' ? payload.sub : null;
  } catch { return null; }
}
