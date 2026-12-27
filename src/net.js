// 서버 통신 (실패해도 게임은 오프라인으로 계속됨)
const KEY = 'pf_auth';
export const auth = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } },
  set(v) { localStorage.setItem(KEY, JSON.stringify(v)); },
  clear() { localStorage.removeItem(KEY); }
};

async function call(method, path, body, withAuth = true) {
  const headers = { 'content-type': 'application/json' };
  if (withAuth) { const a = auth.get(); if (a) headers.authorization = `Bearer ${a.id}.${a.secret}`; }
  let res;
  try { res = await fetch(path, { method, headers, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) }); }
  catch { throw new Error('offline'); }
  let data = null; try { data = await res.json(); } catch { /* 빈 응답 */ }
  if (!res.ok) throw new Error(data?.error || 'http_' + res.status);
  return data;
}

export const api = {
  config: () => call('GET', '/api/config', undefined, false),
  async ensurePlayer(name) {
    let a = auth.get();
    if (!a) { const r = await call('POST', '/api/player', { name }, false); a = { id: r.id, secret: r.secret, name: r.name }; auth.set(a); }
    else if (name && name !== a.name) { await call('PUT', '/api/me', { name }); a.name = name; auth.set(a); }
    return a;
  },
  saves: () => call('GET', '/api/saves'),
  cloudSave: (slot, data) => call('PUT', `/api/save/${slot}`, JSON.stringify(data)),
  cloudLoad: (slot) => call('GET', `/api/save/${slot}`),
  gallery: (sort, offset = 0) => call('GET', `/api/gallery?sort=${sort}&offset=${offset}`, undefined, false),
  park: (id) => call('GET', `/api/gallery/${id}`, undefined, false),
  share: (title, data, thumb, stats) => call('POST', '/api/share', { title, data: JSON.stringify(data), thumb, stats }),
  like: (id) => call('POST', `/api/gallery/${id}/like`),
  leaderboard: () => call('GET', '/api/leaderboard', undefined, false),
  score: (s) => call('POST', '/api/score', s)
};

export function errKey(e) {
  const m = e?.message || '';
  if (m === 'offline') return 'common.offline';
  if (m === 'banned') return 'err.banned';
  if (m === 'bad_name' || m === 'bad_title') return 'err.bad';
  if (m === 'maintenance') return 'err.maint';
  if (m === 'share_disabled') return 'err.share';
  if (m === 'rate_limit') return 'err.rate';
  if (m === 'too_large') return 'err.big';
  return 'err.generic';
}
