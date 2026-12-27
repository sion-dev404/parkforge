// ParkForge 서버: 저장/공유/랭킹/관리자 API (Cloudflare Workers + D1)
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const err = (m, s = 400) => J({ error: m }, s);
const now = () => Date.now();
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const rnd = (n = 24) => hex(crypto.getRandomValues(new Uint8Array(n)));
function safeEq(a, b) {
  a = String(a); b = String(b);
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
const DEFAULT_CFG = {
  announce: { ko: '', en: '', ja: '', zh: '' }, maintenance: false, maintenanceMsg: '',
  spawnMult: 1, startCash: 30000, shareEnabled: true, bannedWords: [], maxSharePerHour: 5
};
async function getCfg(env) {
  const r = await env.DB.prepare("SELECT value FROM config WHERE key='main'").first();
  let c = {};
  try { c = r ? JSON.parse(r.value) : {}; } catch { /* 무시 */ }
  return { ...DEFAULT_CFG, ...c, announce: { ...DEFAULT_CFG.announce, ...(c.announce || {}) } };
}
function hasBad(text, cfg) {
  const t = String(text).toLowerCase();
  return (cfg.bannedWords || []).some((w) => w && t.includes(String(w).toLowerCase()));
}
async function auth(req, env) {
  const h = req.headers.get('authorization') || '';
  const m = /^Bearer ([a-f0-9]{16})\.([a-f0-9]{16,64})$/.exec(h);
  if (!m) return null;
  const p = await env.DB.prepare('SELECT * FROM players WHERE id=?').bind(m[1]).first();
  if (!p || !safeEq(p.secret_hash, await sha(m[2]))) return null;
  return p;
}
async function adminOk(req, env) {
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  const f = await env.DB.prepare('SELECT * FROM fails WHERE ip=?').bind(ip).first();
  if (f && f.n >= 8 && now() - f.ts < 600000) return 'locked';
  const tok = req.headers.get('x-admin-token') || '';
  if (!env.ADMIN_TOKEN || !safeEq(tok, env.ADMIN_TOKEN)) {
    await env.DB.prepare('INSERT INTO fails(ip,n,ts) VALUES(?,1,?) ON CONFLICT(ip) DO UPDATE SET n=CASE WHEN ?-ts>600000 THEN 1 ELSE n+1 END, ts=?').bind(ip, now(), now(), now()).run();
    return false;
  }
  await env.DB.prepare('DELETE FROM fails WHERE ip=?').bind(ip).run();
  return true;
}
async function body(req, max) {
  const t = await req.text();
  if (t.length > max) throw new Error('too_large');
  return JSON.parse(t || '{}');
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try { return await route(req, env, url); } catch (e) {
      if (e.message === 'too_large') return err('too_large', 413);
      return err('server_error', 500);
    }
  }
};

async function route(req, env, url) {
  const p = url.pathname.replace(/\/+$/, '');
  const m = req.method;
  const cfg = await getCfg(env);

  if (p === '/api/config' && m === 'GET') {
    return J({ announce: cfg.announce, maintenance: cfg.maintenance, maintenanceMsg: cfg.maintenanceMsg, spawnMult: cfg.spawnMult, startCash: cfg.startCash, shareEnabled: cfg.shareEnabled });
  }
  if (p === '/api/player' && m === 'POST') {
    const b = await body(req, 2000);
    const name = clean(b.name, 20) || 'Player';
    if (hasBad(name, cfg)) return err('bad_name');
    const id = rnd(8), secret = rnd(16);
    await env.DB.prepare('INSERT INTO players(id,secret_hash,name,created,last_seen) VALUES(?,?,?,?,?)').bind(id, await sha(secret), name, now(), now()).run();
    return J({ id, secret, name });
  }
  if (p.startsWith('/api/admin')) return admin(req, env, p, m, cfg);

  // 공개 조회
  if (p === '/api/gallery' && m === 'GET') {
    const sort = url.searchParams.get('sort') === 'likes' ? 'likes DESC, id DESC' : 'featured DESC, id DESC';
    const off = Math.max(0, parseInt(url.searchParams.get('offset')) || 0);
    const rs = await env.DB.prepare(`SELECT id,title,author,thumb,likes,featured,created,stats FROM parks WHERE hidden=0 ORDER BY ${sort} LIMIT 24 OFFSET ?`).bind(off).all();
    return J({ parks: rs.results });
  }
  const gm = /^\/api\/gallery\/(\d+)$/.exec(p);
  if (gm && m === 'GET') {
    const r = await env.DB.prepare('SELECT id,title,author,data,likes,stats FROM parks WHERE id=? AND hidden=0').bind(+gm[1]).first();
    return r ? J(r) : err('not_found', 404);
  }
  if (p === '/api/leaderboard' && m === 'GET') {
    const rs = await env.DB.prepare('SELECT name,score,guests,value,rating,days FROM scores ORDER BY score DESC LIMIT 50').all();
    return J({ scores: rs.results });
  }

  // 로그인 필요
  const pl = await auth(req, env);
  if (!pl) return err('unauthorized', 401);
  if (pl.banned) return err('banned', 403);
  await env.DB.prepare('UPDATE players SET last_seen=? WHERE id=?').bind(now(), pl.id).run();
  if (cfg.maintenance) return err('maintenance', 503);

  if (p === '/api/me' && m === 'PUT') {
    const b = await body(req, 2000);
    const name = clean(b.name, 20);
    if (!name || hasBad(name, cfg)) return err('bad_name');
    await env.DB.prepare('UPDATE players SET name=? WHERE id=?').bind(name, pl.id).run();
    await env.DB.prepare('UPDATE scores SET name=? WHERE player_id=?').bind(name, pl.id).run();
    return J({ name });
  }
  const sm = /^\/api\/save\/([0-2])$/.exec(p);
  if (sm) {
    const slot = +sm[1];
    if (m === 'GET') {
      const r = await env.DB.prepare('SELECT data,updated FROM saves WHERE player_id=? AND slot=?').bind(pl.id, slot).first();
      return r ? J(r) : err('not_found', 404);
    }
    if (m === 'PUT') {
      const raw = await req.text();
      if (raw.length > 600000) return err('too_large', 413);
      JSON.parse(raw);
      await env.DB.prepare('INSERT INTO saves(player_id,slot,data,updated) VALUES(?,?,?,?) ON CONFLICT(player_id,slot) DO UPDATE SET data=excluded.data, updated=excluded.updated').bind(pl.id, slot, raw, now()).run();
      return J({ ok: true, updated: now() });
    }
  }
  if (p === '/api/saves' && m === 'GET') {
    const rs = await env.DB.prepare('SELECT slot,updated,length(data) AS size FROM saves WHERE player_id=?').bind(pl.id).all();
    return J({ saves: rs.results });
  }
  if (p === '/api/share' && m === 'POST') {
    if (!cfg.shareEnabled) return err('share_disabled', 403);
    const b = await body(req, 700000);
    const title = clean(b.title, 40);
    if (!title || hasBad(title, cfg)) return err('bad_title');
    if (typeof b.data !== 'string' || b.data.length > 500000) return err('too_large', 413);
    const thumb = typeof b.thumb === 'string' && b.thumb.startsWith('data:image/jpeg;base64,') && b.thumb.length < 80000 ? b.thumb : '';
    const c = await env.DB.prepare('SELECT COUNT(*) n FROM parks WHERE player_id=? AND created>?').bind(pl.id, now() - 3600000).first();
    if (c.n >= cfg.maxSharePerHour) return err('rate_limit', 429);
    const stats = JSON.stringify({ guests: b.stats?.guests | 0, rating: b.stats?.rating | 0, value: b.stats?.value | 0, rides: b.stats?.rides | 0 });
    const r = await env.DB.prepare('INSERT INTO parks(player_id,title,author,data,thumb,created,stats) VALUES(?,?,?,?,?,?,?)').bind(pl.id, title, pl.name, b.data, thumb, now(), stats).run();
    return J({ id: r.meta.last_row_id });
  }
  const lm = /^\/api\/gallery\/(\d+)\/like$/.exec(p);
  if (lm && m === 'POST') {
    const id = +lm[1];
    const ex = await env.DB.prepare('SELECT 1 x FROM likes WHERE park_id=? AND player_id=?').bind(id, pl.id).first();
    if (ex) {
      await env.DB.batch([env.DB.prepare('DELETE FROM likes WHERE park_id=? AND player_id=?').bind(id, pl.id), env.DB.prepare('UPDATE parks SET likes=MAX(0,likes-1) WHERE id=?').bind(id)]);
    } else {
      await env.DB.batch([env.DB.prepare('INSERT INTO likes(park_id,player_id) VALUES(?,?)').bind(id, pl.id), env.DB.prepare('UPDATE parks SET likes=likes+1 WHERE id=?').bind(id)]);
    }
    const r = await env.DB.prepare('SELECT likes FROM parks WHERE id=?').bind(id).first();
    return J({ likes: r?.likes ?? 0, liked: !ex });
  }
  if (p === '/api/score' && m === 'POST') {
    const b = await body(req, 2000);
    const guests = Math.min(5000, Math.max(0, b.guests | 0));
    const value = Math.min(1e9, Math.max(0, b.value | 0));
    const rating = Math.min(100, Math.max(0, b.rating | 0));
    const days = Math.min(5000, Math.max(0, b.days | 0));
    const score = Math.round(guests * 12 + value / 120 + rating * 25 + days * 5);
    const old = await env.DB.prepare('SELECT score,updated FROM scores WHERE player_id=?').bind(pl.id).first();
    if (old && now() - old.updated < 20000) return err('rate_limit', 429);
    if (!old || score > old.score) {
      await env.DB.prepare('INSERT INTO scores(player_id,name,score,guests,value,rating,days,updated) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(player_id) DO UPDATE SET name=excluded.name,score=excluded.score,guests=excluded.guests,value=excluded.value,rating=excluded.rating,days=excluded.days,updated=excluded.updated').bind(pl.id, pl.name, score, guests, value, rating, days, now()).run();
    }
    const rank = await env.DB.prepare('SELECT COUNT(*)+1 r FROM scores WHERE score>?').bind(Math.max(score, old?.score || 0)).first();
    return J({ score: Math.max(score, old?.score || 0), rank: rank.r });
  }
  return err('not_found', 404);
}

async function admin(req, env, p, m, cfg) {
  const ok = await adminOk(req, env);
  if (ok === 'locked') return err('locked', 429);
  if (!ok) return err('forbidden', 403);
  const q = (sql, ...a) => env.DB.prepare(sql).bind(...a);
  if (p === '/api/admin/ping') return J({ ok: true });
  if (p === '/api/admin/stats') {
    const day = now() - 86400000;
    const [a, b, c, d, e, f] = await Promise.all([
      q('SELECT COUNT(*) n FROM players').first(), q('SELECT COUNT(*) n FROM players WHERE last_seen>?', day).first(),
      q('SELECT COUNT(*) n FROM parks').first(), q('SELECT COUNT(*) n FROM saves').first(),
      q('SELECT COUNT(*) n FROM players WHERE banned=1').first(), q('SELECT COUNT(*) n FROM players WHERE created>?', day).first()
    ]);
    return J({ players: a.n, active24h: b.n, parks: c.n, saves: d.n, banned: e.n, new24h: f.n });
  }
  if (p === '/api/admin/players' && m === 'GET') {
    const rs = await q('SELECT id,name,banned,created,last_seen FROM players ORDER BY last_seen DESC LIMIT 200').all();
    return J({ players: rs.results });
  }
  let mm;
  if ((mm = /^\/api\/admin\/players\/([a-f0-9]+)$/.exec(p))) {
    const b = m === 'POST' ? await body(req, 500) : {};
    if (m === 'POST') { await q('UPDATE players SET banned=? WHERE id=?', b.banned ? 1 : 0, mm[1]).run(); return J({ ok: true }); }
    if (m === 'DELETE') {
      await env.DB.batch([q('DELETE FROM players WHERE id=?', mm[1]), q('DELETE FROM saves WHERE player_id=?', mm[1]), q('DELETE FROM scores WHERE player_id=?', mm[1]), q('DELETE FROM parks WHERE player_id=?', mm[1])]);
      return J({ ok: true });
    }
  }
  if (p === '/api/admin/parks' && m === 'GET') {
    const rs = await q('SELECT id,title,author,thumb,likes,hidden,featured,created,length(data) size FROM parks ORDER BY id DESC LIMIT 100').all();
    return J({ parks: rs.results });
  }
  if ((mm = /^\/api\/admin\/parks\/(\d+)$/.exec(p))) {
    if (m === 'DELETE') { await env.DB.batch([q('DELETE FROM parks WHERE id=?', +mm[1]), q('DELETE FROM likes WHERE park_id=?', +mm[1])]); return J({ ok: true }); }
    if (m === 'POST') {
      const b = await body(req, 500);
      await q('UPDATE parks SET hidden=?, featured=? WHERE id=?', b.hidden ? 1 : 0, b.featured ? 1 : 0, +mm[1]).run();
      return J({ ok: true });
    }
  }
  if (p === '/api/admin/scores' && m === 'GET') {
    const rs = await q('SELECT player_id,name,score,guests,value,rating,days FROM scores ORDER BY score DESC LIMIT 100').all();
    return J({ scores: rs.results });
  }
  if ((mm = /^\/api\/admin\/scores\/([a-f0-9]+)$/.exec(p)) && m === 'DELETE') {
    await q('DELETE FROM scores WHERE player_id=?', mm[1]).run(); return J({ ok: true });
  }
  if (p === '/api/admin/config') {
    if (m === 'GET') return J(cfg);
    if (m === 'PUT') {
      const b = await body(req, 20000);
      const n = {
        announce: { ko: clean(b.announce?.ko, 300), en: clean(b.announce?.en, 300), ja: clean(b.announce?.ja, 300), zh: clean(b.announce?.zh, 300) },
        maintenance: !!b.maintenance, maintenanceMsg: clean(b.maintenanceMsg, 200),
        spawnMult: Math.min(5, Math.max(0, Number(b.spawnMult) || 1)),
        startCash: Math.min(10000000, Math.max(0, b.startCash | 0)),
        shareEnabled: !!b.shareEnabled,
        bannedWords: (Array.isArray(b.bannedWords) ? b.bannedWords : []).map((w) => clean(w, 30)).filter(Boolean).slice(0, 200),
        maxSharePerHour: Math.min(100, Math.max(1, b.maxSharePerHour | 0 || 5))
      };
      await q("INSERT INTO config(key,value) VALUES('main',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", JSON.stringify(n)).run();
      return J(n);
    }
  }
  return err('not_found', 404);
}
