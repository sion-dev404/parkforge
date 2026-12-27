// 관리자 페이지 (한국어 / English)
const D = {
  title: ['ParkForge 관리자', 'ParkForge Admin'], token: ['관리자 토큰', 'Admin token'], login: ['로그인', 'Log in'], logout: ['로그아웃', 'Log out'],
  bad: ['토큰이 올바르지 않습니다', 'Invalid token'], locked: ['시도가 너무 많습니다. 10분 뒤에 다시 시도하세요', 'Too many attempts. Try again in 10 minutes'],
  dash: ['현황', 'Dashboard'], players: ['플레이어', 'Players'], parks: ['공유 공원', 'Shared parks'], scores: ['순위표', 'Leaderboard'], settings: ['서버 설정', 'Server settings'],
  s_players: ['전체 플레이어', 'Total players'], s_active: ['24시간 활동', 'Active (24h)'], s_new: ['24시간 신규', 'New (24h)'], s_parks: ['공유 공원', 'Shared parks'], s_saves: ['클라우드 저장', 'Cloud saves'], s_banned: ['차단됨', 'Banned'],
  name: ['이름', 'Name'], seen: ['마지막 접속', 'Last seen'], status: ['상태', 'Status'], act: ['관리', 'Actions'], ban: ['차단', 'Ban'], unban: ['차단 해제', 'Unban'], del: ['삭제', 'Delete'],
  confirm: ['정말 삭제할까요? 되돌릴 수 없습니다.', 'Delete? This cannot be undone.'], hide: ['숨김', 'Hide'], show: ['표시', 'Show'], feat: ['추천', 'Feature'], unfeat: ['추천 해제', 'Unfeature'],
  title_c: ['제목', 'Title'], author: ['제작자', 'Author'], likes: ['좋아요', 'Likes'], score: ['점수', 'Score'], guests: ['손님', 'Guests'], rating: ['평점', 'Rating'], days: ['일수', 'Days'],
  announce: ['공지 (언어별)', 'Announcement (per language)'], maint: ['점검 모드 (서버 저장/공유 중단)', 'Maintenance mode (pauses cloud features)'], maintMsg: ['점검 안내 문구', 'Maintenance message'],
  spawn: ['손님 유입 배율 (0~5)', 'Guest spawn multiplier (0–5)'], cash: ['커리어 시작 자금', 'Career starting cash'], share: ['공유 갤러리 허용', 'Allow gallery sharing'], words: ['금지어 (줄바꿈으로 구분)', 'Banned words (one per line)'],
  rate: ['시간당 공유 가능 횟수', 'Shares per hour limit'], save: ['저장', 'Save'], saved: ['저장되었습니다', 'Saved'], err: ['오류가 발생했습니다', 'Something went wrong'], empty: ['데이터가 없습니다', 'No data'], yes: ['예', 'Yes'], no: ['아니오', 'No']
};
let L = localStorage.getItem('pf_admin_lang') || (navigator.language.startsWith('ko') ? 0 : 1);
L = +L;
const t = (k) => D[k][L];
const $ = (s, r = document) => r.querySelector(s);
function h(tag, a = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(a || {})) { if (v === false || v == null) continue; if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(k));
  return el;
}
let token = sessionStorage.getItem('pf_admin') || '';
let tab = 'dash';
async function call(method, path, body) {
  const res = await fetch('/api/admin' + path, { method, headers: { 'content-type': 'application/json', 'x-admin-token': token }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'http_' + res.status);
  return data;
}
const when = (ms) => ms ? new Date(ms).toLocaleString(L ? 'en-US' : 'ko-KR') : '-';

function loginView() {
  const inp = h('input', { type: 'password', placeholder: t('token'), autocomplete: 'off' });
  const msg = h('div', { class: 'msg err' });
  const go = async () => {
    token = inp.value.trim();
    try { await call('GET', '/ping'); sessionStorage.setItem('pf_admin', token); render(); }
    catch (e) { msg.textContent = e.message === 'locked' ? t('locked') : t('bad'); }
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  $('#app').replaceChildren(h('div', { class: 'login' }, h('h1', { style: 'margin:0 0 14px;color:var(--acc);font-size:20px' }, t('title')), inp, h('div', { style: 'margin-top:12px' }, h('button', { class: 'pri', onclick: go }, t('login')), ' ', h('button', { onclick: () => { L = 1 - L; localStorage.setItem('pf_admin_lang', L); loginView(); } }, L ? '한국어' : 'English')), msg));
  setTimeout(() => inp.focus(), 50);
}

async function render() {
  const nav = h('nav', {}, ...[['dash', 'dash'], ['players', 'players'], ['parks', 'parks'], ['scores', 'scores'], ['settings', 'settings']].map(([id, k]) => h('button', { class: tab === id ? 'on' : '', onclick: () => { tab = id; render(); } }, t(k))));
  const head = h('header', {}, h('h1', {}, t('title')), nav, h('button', { onclick: () => { L = 1 - L; localStorage.setItem('pf_admin_lang', L); render(); } }, L ? '한국어' : 'English'), h('button', { onclick: () => { sessionStorage.removeItem('pf_admin'); token = ''; loginView(); } }, t('logout')));
  const main = h('main', {}); $('#app').replaceChildren(head, main);
  try {
    if (tab === 'dash') await viewDash(main);
    else if (tab === 'players') await viewPlayers(main);
    else if (tab === 'parks') await viewParks(main);
    else if (tab === 'scores') await viewScores(main);
    else await viewSettings(main);
  } catch (e) { if (e.message === 'forbidden' || e.message === 'locked') { loginView(); } else main.append(h('div', { class: 'msg err' }, t('err') + ' (' + e.message + ')')); }
}
async function viewDash(m) {
  const s = await call('GET', '/stats');
  m.append(h('div', { class: 'cards' }, ...[['s_players', s.players], ['s_active', s.active24h], ['s_new', s.new24h], ['s_parks', s.parks], ['s_saves', s.saves], ['s_banned', s.banned]].map(([k, v]) => h('div', { class: 'stat' }, h('small', {}, t(k)), h('b', {}, v)))));
}
function table(head, rows) {
  if (!rows.length) return h('div', { class: 'msg' }, t('empty'));
  return h('table', {}, h('thead', {}, h('tr', {}, ...head.map((x) => h('th', {}, x)))), h('tbody', {}, ...rows));
}
async function viewPlayers(m) {
  const r = await call('GET', '/players');
  m.append(table([t('name'), 'ID', t('seen'), t('status'), t('act')], r.players.map((p) => h('tr', {}, h('td', {}, p.name), h('td', {}, p.id), h('td', {}, when(p.last_seen)), h('td', {}, h('span', { class: 'tag' + (p.banned ? ' bad' : '') }, p.banned ? t('s_banned') : 'OK')),
    h('td', {}, h('div', { class: 'row' }, h('button', { onclick: async () => { await call('POST', '/players/' + p.id, { banned: !p.banned }); render(); } }, p.banned ? t('unban') : t('ban')),
      h('button', { class: 'danger', onclick: async () => { if (confirm(t('confirm'))) { await call('DELETE', '/players/' + p.id); render(); } } }, t('del'))))))));
}
async function viewParks(m) {
  const r = await call('GET', '/parks');
  m.append(table(['', t('title_c'), t('author'), t('likes'), t('status'), t('act')], r.parks.map((p) => h('tr', {}, h('td', {}, p.thumb ? h('img', { class: 'th', src: p.thumb, alt: '' }) : ''), h('td', {}, p.title), h('td', {}, p.author), h('td', {}, p.likes),
    h('td', {}, p.hidden ? h('span', { class: 'tag bad' }, t('hide')) : '', ' ', p.featured ? h('span', { class: 'tag' }, t('feat')) : ''),
    h('td', {}, h('div', { class: 'row' },
      h('button', { onclick: async () => { await call('POST', '/parks/' + p.id, { hidden: !p.hidden, featured: p.featured }); render(); } }, p.hidden ? t('show') : t('hide')),
      h('button', { onclick: async () => { await call('POST', '/parks/' + p.id, { hidden: p.hidden, featured: !p.featured }); render(); } }, p.featured ? t('unfeat') : t('feat')),
      h('button', { class: 'danger', onclick: async () => { if (confirm(t('confirm'))) { await call('DELETE', '/parks/' + p.id); render(); } } }, t('del'))))))));
}
async function viewScores(m) {
  const r = await call('GET', '/scores');
  m.append(table(['#', t('name'), t('score'), t('guests'), t('rating'), t('days'), t('act')], r.scores.map((s, i) => h('tr', {}, h('td', {}, i + 1), h('td', {}, s.name), h('td', {}, s.score), h('td', {}, s.guests), h('td', {}, s.rating), h('td', {}, s.days),
    h('td', {}, h('button', { class: 'danger', onclick: async () => { if (confirm(t('confirm'))) { await call('DELETE', '/scores/' + s.player_id); render(); } } }, t('del')))))));
}
async function viewSettings(m) {
  const c = await call('GET', '/config');
  const ann = {}; const langs = [['ko', '한국어'], ['en', 'English'], ['ja', '日本語'], ['zh', '简体中文']];
  const annEls = langs.map(([k, n]) => { ann[k] = h('textarea', { maxlength: 300 }); ann[k].value = c.announce[k] || ''; return h('div', { class: 'field' }, h('label', {}, n), ann[k]); });
  const maint = h('input', { type: 'checkbox' }); maint.checked = c.maintenance;
  const maintMsg = h('input', { type: 'text', maxlength: 200, value: c.maintenanceMsg || '' });
  const spawn = h('input', { type: 'number', min: 0, max: 5, step: 0.1, value: c.spawnMult });
  const cash = h('input', { type: 'number', min: 0, step: 1000, value: c.startCash });
  const share = h('input', { type: 'checkbox' }); share.checked = c.shareEnabled;
  const rate = h('input', { type: 'number', min: 1, max: 100, value: c.maxSharePerHour });
  const words = h('textarea', {}); words.value = (c.bannedWords || []).join('\n');
  const msg = h('div', { class: 'msg' });
  m.append(h('div', { class: 'field' }, h('label', {}, t('announce'))), ...annEls,
    h('div', { class: 'field' }, h('label', {}, h('span', {}, maint, ' ', t('maint')))), h('div', { class: 'field' }, h('label', {}, t('maintMsg')), maintMsg),
    h('div', { class: 'field' }, h('label', {}, t('spawn')), spawn), h('div', { class: 'field' }, h('label', {}, t('cash')), cash),
    h('div', { class: 'field' }, h('label', {}, h('span', {}, share, ' ', t('share')))), h('div', { class: 'field' }, h('label', {}, t('rate')), rate),
    h('div', { class: 'field' }, h('label', {}, t('words')), words),
    h('button', { class: 'pri', onclick: async () => {
      try {
        await call('PUT', '/config', { announce: Object.fromEntries(langs.map(([k]) => [k, ann[k].value])), maintenance: maint.checked, maintenanceMsg: maintMsg.value, spawnMult: +spawn.value, startCash: +cash.value, shareEnabled: share.checked, maxSharePerHour: +rate.value, bannedWords: words.value.split('\n').map((x) => x.trim()).filter(Boolean) });
        msg.className = 'msg'; msg.textContent = t('saved');
      } catch (e) { msg.className = 'msg err'; msg.textContent = t('err'); }
    } }, t('save')), msg);
}

if (token) render().catch(loginView); else loginView();
