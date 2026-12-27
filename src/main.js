import './style.css';
import { Game } from './game.js';
import { CAT, CATEGORIES, STAFF, COASTER_STATION_COST, COASTER_NODE_COST, HU } from './data.js';
import { t, applyI18n, setLang, getLang, LANGS } from './i18n.js';
import { api, auth, errKey } from './net.js';

const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(k));
  return el;
}
const fmt = (n) => (n === Infinity ? '∞' : Math.round(n).toLocaleString());
const KIND_COLOR = { ride: '#2e86ab', shop: '#e4572e', scenery: '#3fa34d', tool: '#8a8f87', staff: '#8e5cc0', park: '#c58a12' };

// ---------- 효과음 ----------
let audio = null;
const prefs = Object.assign({ sound: true, shadows: true, quality: 'high', maxGuests: 1500, fullscreen: true }, JSON.parse(localStorage.getItem('pf_prefs') || '{}'));
function sfx(kind) {
  if (!prefs.sound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain(); o.connect(g); g.connect(audio.destination);
    const f = { build: [420, 640], del: [300, 150], bad: [180, 140], tick: [520, 540], ok: [500, 760] }[kind] || [400, 400];
    const now = audio.currentTime; o.type = kind === 'bad' ? 'square' : 'triangle';
    o.frequency.setValueAtTime(f[0], now); o.frequency.linearRampToValueAtTime(f[1], now + 0.1);
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.07, now + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    o.start(now); o.stop(now + 0.18);
  } catch { /* 오디오 불가 */ }
}
function toast(msg) {
  const el = h('div', { class: 'toast' }, msg); $('#toasts').append(el);
  while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
  setTimeout(() => el.remove(), 3600);
}

// ---------- 게임 / 상태 ----------
const state = { tab: 'tools', drawer: false, cfg: null, inGame: false, player: auth.get(), paused: false };
let game, ui = {}, selectedObj = null;

function boot() {
  const cv = $('#cv');
  game = new Game(cv, {
    hud: updateHud, pov: (on) => { ui.povbar.classList.toggle('hide', !on); ui.povbar.textContent = t('pov.exit'); }, toast, sfx, select: onSelect, tool: onTool, cs: onCs, play: onPlay, prompt: onPrompt,
    togglePause: () => setSpeed(game.speed === 0 ? (state.lastSpeed || 1) : 0),
    dayEnd: () => { autosave(); submitScoreSilent(); }
  });
  game.opt = { shadows: prefs.shadows, quality: prefs.quality, autoRes: prefs.autoRes !== false }; game.maxGuests = prefs.maxGuests; game.applyOptions();
  buildHud();
  game.start();
  loadConfig();
  showMainMenu();
  setInterval(autosave, 30000);
  window.__game = game;
}

async function loadConfig() {
  try { state.cfg = await api.config(); game.spawnMult = state.cfg.spawnMult ?? 1; } catch { state.cfg = null; }
  if (!$('#menu-ann')) return;
  renderAnn();
}
function renderAnn() {
  const box = $('#menu-ann'); if (!box) return; box.replaceChildren();
  const c = state.cfg; if (!c) return;
  if (c.maintenance) box.append(h('div', { class: 'ann maint' }, h('b', {}, t('maint.title')), c.maintenanceMsg ? ' — ' + c.maintenanceMsg : ''));
  const a = c.announce?.[getLang()] || c.announce?.en || '';
  if (a) box.append(h('div', { class: 'ann' }, h('b', {}, t('ann.title') + ': '), a));
}

// ---------- HUD ----------
function buildHud() {
  const ui0 = $('#ui'); ui0.replaceChildren();
  ui.top = h('div', { id: 'top' });
  ui.chips = {};
  const mk = (id, key) => { const b = h('b', {}, '-'); const c = h('div', { class: 'chip' + (id === 'name' ? ' name' : '') }, h('small', { 'data-k': key }, key ? t(key) : ''), b); ui.chips[id] = { c, b, s: c.firstChild }; return c; };
  ui.top.append(mk('name', ''), mk('cash', 'top.cash'), mk('guests', 'top.guests'), mk('rating', 'top.rating'), mk('time', 'top.day'), ui.warn = h('button', { class: 'btn danger hide', onclick: () => { game.autoConnect(); updateHud(); } }), h('div', { class: 'spacer' }));
  ui.speed = h('div', { class: 'seg' }, ...[[0, '||'], [1, '1x'], [2, '2x'], [4, '4x']].map(([v, l]) => h('button', { 'data-v': v, onclick: () => setSpeed(v), title: v === 0 ? t('top.pause') : '' }, l)));
  ui.playBtn = h('button', { class: 'btn pri', onclick: togglePlay }, t('play.enter'));
  ui.fsBtn = h('button', { class: 'btn', onclick: toggleFullscreen }, document.fullscreenElement ? t('fs.exit') : t('fs.enter'));
  ui.top.append(ui.speed, ui.playBtn, ui.fsBtn, h('button', { class: 'btn', onclick: () => showPauseMenu() }, '☰'));
  ui.bottom = h('div', { id: 'bottom' }, ui.hint = h('div', { id: 'hint', class: 'hide' }), ui.tabs = h('div', { id: 'tabs' }), ui.items = h('div', { id: 'items' }));
  ui.side = h('div', { class: 'side hide' });
  ui.goals = h('div', { id: 'goals', class: 'hide' });
  ui.cs = h('div', { id: 'cs', class: 'hide' });
  ui.confirm = h('div', { id: 'confirm', class: 'hide' }, ui.confirmOk = h('button', { class: 'btn pri', onclick: () => game.act(false) }, ''),
    ui.confirmRot = h('button', { class: 'btn', onclick: () => { game.rot = (game.rot + 1) % 4; } }, t('confirm.rotate')), h('button', { class: 'btn', onclick: () => game.setTool({ type: 'select' }) }, t('confirm.cancel')));
  ui.camBtns = h('div', { id: 'camBtns' }, ...[['◀', () => game.rotateCam(Math.PI / 4)], ['▶', () => game.rotateCam(-Math.PI / 4)], ['▲', () => game.tiltCam(0.12)], ['▼', () => game.tiltCam(-0.12)], ['+', () => game.zoomCam(0.8)], ['−', () => game.zoomCam(1.25)]].map(([l, f]) => h('button', { class: 'btn', onclick: f }, l)));
  ui.play = h('div', { id: 'play', class: 'hide' }, ui.bars = h('div', { class: 'pbars' }), ui.act = h('button', { class: 'btn pri pact hide', onclick: () => game.playerInteract() }, ''),
    ui.joyEl = h('div', { class: 'joy' }, ui.knob = h('div', { class: 'knob' })), ui.runBtn = h('button', { class: 'btn prun' }, t('play.run')), h('button', { class: 'btn pexit', onclick: togglePlay }, t('play.exit')), h('div', { class: 'phint' }, t('play.hint')));
  setupJoy(ui.joyEl, ui.knob);
  ui.runBtn.addEventListener('pointerdown', (e) => { game.joy.run = true; ui.runBtn.setPointerCapture(e.pointerId); });
  ui.runBtn.addEventListener('pointerup', () => { game.joy.run = false; }); ui.runBtn.addEventListener('pointercancel', () => { game.joy.run = false; });
  ui.rotate = h('div', { id: 'rotate', onclick: () => ui.rotate.classList.add('dismissed') }, t('hint.rotate'));
  ui.povbar = h('button', { id: 'povbar', class: 'btn hide', onclick: () => game.setPov(null) }, t('pov.exit'));
  ui0.append(ui.povbar, ui.top, ui.bottom, ui.side, ui.goals, ui.cs, ui.confirm, ui.camBtns, ui.play, ui.rotate);
  buildTabs();
}
function buildTabs() {
  const tabs = [['tools', 'cat.tools'], ['rides', 'cat.rides'], ['water', 'cat.water'], ['shops', 'cat.shops'], ['scenery', 'cat.scenery'], ['staff', 'tool.staff'], ['park', 'stat.value']];
  ui.tabs.replaceChildren(...tabs.map(([id, k]) => h('button', { class: state.tab === id ? 'on' : '', onclick: () => { state.drawer = !(isPhone() && state.tab === id && state.drawer); state.tab = id; buildTabs(); }, 'data-id': id }, id === 'park' ? t('top.ticket') + ' · ' + t('stat.value').split(' ')[0] : t(k))));
  buildItems(); applyDrawer();
}
function applyDrawer() { if (ui.bottom) ui.bottom.classList.toggle('closed', isPhone() && !state.drawer); }
function costLabel(c) { return game.mode === 'sandbox' ? '' : fmt(c); }
function itemBtn(label, sub, color, on, onclick, na) {
  return h('button', { class: 'item' + (on ? ' on' : '') + (na ? ' na' : ''), style: { '--c': color }, onclick }, h('b', {}, label), h('small', {}, sub));
}
function buildItems() {
  const box = ui.items; box.replaceChildren();
  const tool = game.tool;
  if (state.tab === 'tools') {
    const tools = [['select', 'tool.select'], ['path', 'tool.path'], ['bulldoze', 'tool.bulldoze'], ['raise', 'tool.raise'], ['lower', 'tool.lower']];
    for (const [id, k] of tools) box.append(itemBtn(t(k), id === 'path' ? t('build.cost') + ' 12' : '', KIND_COLOR.tool, tool?.type === id, () => game.setTool({ type: id })));
    box.append(itemBtn(t('tool.autopath'), t('build.cost') + ' 12 / ' + t('path.tile'), KIND_COLOR.tool, false, () => { game.autoConnect(); buildItems(); }));
    if (tool?.type === 'path') {
      const cols = ['', '#f7ead2', '#edf1f7', '#ff9e80', '#cc9457', '#b8ebe6'];
      const sw = [1, 2, 3, 4, 5].map((s) => h('button', { class: 'btn' + (game.pathStyle === s ? ' pri' : ''), style: { display: 'flex', gap: '6px', alignItems: 'center', padding: '6px 10px' }, onclick: () => { game.pathStyle = s; buildItems(); } }, h('span', { style: { width: '14px', height: '14px', background: cols[s], border: '1px solid #8a8f87', borderRadius: '3px', display: 'inline-block' } }), t('path.s' + s)));
      const wl = h('b', {}, game.pathWidth);
      box.append(h('div', { class: 'card' }, h('div', { class: 'row', style: { flexWrap: 'wrap' } }, ...sw), h('div', { class: 'row' }, h('span', {}, t('path.width')), wl, h('input', { type: 'range', min: 1, max: 5, value: game.pathWidth, oninput: (e) => { game.pathWidth = +e.target.value; wl.textContent = game.pathWidth; } }))));
    }
    if (tool?.type === 'raise' || tool?.type === 'lower') {
      box.append(h('div', { class: 'card' }, h('div', { class: 'row' }, h('span', {}, '◻'), h('input', { type: 'range', min: 1, max: 3, value: game.brush, oninput: (e) => { game.brush = +e.target.value; } }), h('span', {}, '◼'))));
    }
  } else if (state.tab === 'staff') {
    for (const k of ['jan', 'mech']) {
      const s = STAFF[k]; const n = game.staff[k];
      box.append(h('div', { class: 'card' }, h('b', {}, t(k === 'jan' ? 'n.janitor' : 'n.mechanic')), h('small', { style: { color: 'var(--sub)', maxWidth: '230px' } }, t(`staff.${k}.desc`)),
        h('div', { class: 'row' }, h('span', {}, `${t('staff.count')}: ${n}`), h('span', {}, `${t('staff.wage')} ${fmt(s.wage)}`)),
        h('div', { class: 'row' }, h('button', { class: 'btn pri', onclick: () => { if (!game.spend(s.cost)) { toast(t('build.nomoney')); sfx('bad'); return; } game.staff[k]++; game.syncStaff(); sfx('build'); buildItems(); } }, `${t('staff.hire')} ${costLabel(s.cost)}`),
          h('button', { class: 'btn', disabled: n <= 0, onclick: () => { game.staff[k]--; game.syncStaff(); buildItems(); } }, t('staff.fire')))));
    }
  } else if (state.tab === 'park') {
    const st = game.stats;
    box.append(h('div', { class: 'card' }, h('div', { class: 'row' }, h('b', {}, t('top.ticket')), h('b', { id: 'tick-v' }, fmt(game.ticket))),
      h('input', { type: 'range', min: 0, max: 2000, step: 5, value: game.ticket, oninput: (e) => { game.ticket = +e.target.value; $('#tick-v').textContent = fmt(game.ticket); } })));
    box.append(h('div', { class: 'card' }, h('b', {}, t('price.bulk')),
      h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '6px' } }, ...[['×1.5', () => game.bulkPrice('mul', 1.5)], ['×2', () => game.bulkPrice('mul', 2)], ['×5', () => game.bulkPrice('mul', 5)], [t('price.max'), () => game.bulkPrice('max')], [t('price.reset'), () => game.bulkPrice('reset')]].map(([l, f]) => h('button', { class: 'btn', style: { padding: '6px 10px' }, onclick: () => { f(); sfx('ok'); buildItems(); } }, l))),
      h('div', { class: 'row' }, h('span', {}, t('price.illusion')), h('button', { class: 'btn' + (game.bargainAll ? ' pri' : ''), onclick: () => { game.bargainAll = !game.bargainAll; buildItems(); } }, game.bargainAll ? t('set.on') : t('set.off'))),
      h('small', { style: { color: 'var(--sub)', maxWidth: '240px' } }, t('price.illusion.desc'))));
    box.append(h('div', { class: 'card' }, ...[['stat.happy', Math.round(st.happy) + '%'], ['stat.litter', Math.round(st.clean) + '%'], ['stat.flight', Math.round(st.bestFlight || 0) + ' m'], ['stat.mood', Math.round(st.mood) + '%'], ['stat.value', fmt(game.parkValue())]].map(([k, v]) => h('div', { class: 'row' }, h('span', {}, t(k)), h('b', {}, v)))));
  } else {
    const cat = CATEGORIES.find((c) => c.id === state.tab);
    for (const id of cat.items) {
      const isC = id === 'coaster'; const c = CAT[id];
      const cost = isC ? COASTER_STATION_COST : c.cost;
      const on = tool && ((tool.type === 'place' && tool.id === id) || (tool.type === 'coaster' && isC));
      box.append(itemBtn(t('n.' + id), costLabel(cost) + (isC ? '+' : ''), KIND_COLOR[isC ? 'ride' : c.k], on, () => { game.rot = 0; game.setTool(isC ? { type: 'coaster' } : { type: 'place', id }); }, game.mode !== 'sandbox' && cost > game.cash));
    }
    if (tool?.type === 'place' && CAT[tool.id].hgt) {
      const lab = h('b', {}, game.placeH + ' m'); const cl = h('small', {}, costLabel(game.costOf(tool.id)));
      box.append(h('div', { class: 'card' }, h('div', { class: 'row' }, h('span', {}, t('build.height')), lab),
        h('input', { type: 'range', min: 10, max: 1000, step: 10, value: game.placeH, oninput: (e) => { game.placeH = +e.target.value; lab.textContent = game.placeH + ' m'; cl.textContent = costLabel(game.costOf(tool.id)); } }), cl));
    }
  }
  updateHint();
}
function onTool() {
  if (!game || !ui.items) return;
  if (isPhone()) { const tl = game.tool; const keep = tl && (['path', 'raise', 'lower', 'coaster'].includes(tl.type) || (tl.type === 'place' && CAT[tl.id].hgt)); if (!keep) state.drawer = false; }
  buildItems(); applyDrawer(); updateConfirm();
}
function updateHint() {
  if (!game || !ui.hint) return;
  const tl = game.tool; let msg = '';
  if (tl?.type === 'place') msg = IS_TOUCH ? t('build.place.touch') : `${t('build.place')} · ${t('build.rotate')}`;
  else if (tl?.type === 'path') msg = t('build.hint.path');
  else if (tl?.type === 'raise' || tl?.type === 'lower') msg = t('build.hint.terrain');
  else if (tl?.type === 'bulldoze') msg = t('build.hint.bulldoze');
  ui.hint.textContent = msg; ui.hint.classList.toggle('hide', !msg);
}
function setSpeed(v) {
  if (v > 0) state.lastSpeed = v; game.speed = v; updateSpeedUi();
}
function updateSpeedUi() { ui.speed.querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.v === game.speed)); }
function updateHud() {
  if (!ui.chips) return;
  const c = ui.chips;
  c.name.b.textContent = game.parkName + (game.mode === 'sandbox' ? ` · ${t('top.sandbox')}` : '');
  c.cash.b.textContent = game.mode === 'sandbox' ? fmt(game.stats.income) : fmt(game.cash); c.cash.c.classList.toggle('warn', game.mode !== 'sandbox' && game.cash < 0);
  c.guests.b.textContent = game.guests.length;
  c.rating.b.textContent = Math.round(game.stats.rating);
  const hr = game.hourNow ?? 8; const hh = Math.floor(hr), mm = Math.floor((hr - hh) * 60 / 10) * 10;
  c.time.s.textContent = t('top.day') + ' ' + game.day; c.time.b.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  c.cash.s.textContent = game.mode === 'sandbox' ? t('top.income') : t('top.cash'); c.guests.s.textContent = t('top.guests'); c.rating.s.textContent = t('top.rating');
  updateSpeedUi();
  { const n = game.unconnected(); ui.warn.classList.toggle('hide', !n); if (n) ui.warn.textContent = t('warn.unconnected', { n }); }
  if (game.mode === 'career') {
    ui.goals.classList.remove('hide'); ui.goals.replaceChildren(h('h4', {}, t('goal.title')), ...game.goals().map((g) => h('div', { class: 'g' + (game.goalDone[g.id] ? ' done' : '') }, h('span', {}, t('goal.' + g.id)), h('span', {}, g.prog))));
  } else ui.goals.classList.add('hide');
  if (state.tab === 'park' && !document.activeElement?.matches?.('input')) buildItems();
  if (selectedObj) renderInfo(selectedObj, true);
  if (game.playMode) renderPlayBars();
}

// ---------- 선택 정보 패널 ----------
function onSelect(o) { if (!ui.side) return; selectedObj = o; if (!o || (game.ed && game.ed.o !== o)) game.edSelect(null); if (!o) ui.side.classList.add('hide'); else renderInfo(o); }
function bar(v, max = 10, warn = false) { return h('div', { class: 'bar' + (warn ? ' warn' : '') }, h('i', { style: { width: Math.min(100, v / max * 100) + '%' } })); }
function renderInfo(o, soft) {
  if (!game.objs.has(o.id)) { ui.side.classList.add('hide'); selectedObj = null; return; }
  if (soft && o.type === 'coaster' && ui.side.dataset.oid === String(o.id) && !ui.side.classList.contains('hide')) { const q = $('#info-dyn'); if (q) { fillDyn(q, o); return; } }
  ui.side.dataset.oid = String(o.id);
  if (soft && ui.side.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') {
    const q = $('#info-dyn'); if (q) fillDyn(q, o); return;
  }
  ui.side.classList.remove('hide'); ui.side.replaceChildren();
  const name = o.type === 'coaster' ? `${t('n.coaster')} ${o.name}` : t('n.' + o.type);
  ui.side.append(h('h3', {}, name, h('button', { class: 'x', onclick: () => { game.selected = null; onSelect(null); } }, '×')));
  const dyn = h('div', { id: 'info-dyn' }); ui.side.append(dyn); fillDyn(dyn, o);
  if (o.type === 'coaster') ui.side.append(coasterTools(o));
  if (o.kind === 'ride' || o.kind === 'shop') {
    const max = Math.max(game.priceCap(o), o.price);
    ui.side.append(h('div', { class: 'field' }, h('label', {}, `${t('info.price')}: `, h('b', { id: 'pv' }, fmt(o.price))), h('input', { type: 'range', min: 0, max, step: max > 200 ? 10 : 1, value: o.price, oninput: (e) => { o.price = +e.target.value; $('#pv').textContent = fmt(o.price); } })));
  }
  if (o.hgt) ui.side.append(h('div', { class: 'field' }, h('label', {}, t('info.height') + ': ', h('b', { id: 'hv' }, o.hgt + ' m')),
    h('input', { type: 'range', min: 10, max: 1000, step: 10, value: o.hgt, oninput: (e) => { $('#hv').textContent = e.target.value + ' m'; }, onchange: (e) => { game.setHeight(o, +e.target.value); renderInfo(o); } })));
  if (o.launch) {
    const L = o.launch, isC = CAT[o.type].launcher === 'cannon', rng = h('b', {});
    const upd = () => { rng.textContent = Math.round(game.aimRange(o)) + ' m'; };
    const slider = (key, min, max, val, on) => { const lab = h('b', {}, val); return h('div', { style: { marginTop: '6px' } }, h('div', { class: 'kv' }, h('span', {}, t(key)), lab), h('input', { type: 'range', min, max, value: val, oninput: (e) => { on(+e.target.value); lab.textContent = e.target.value; upd(); } })); };
    ui.side.append(h('div', { class: 'field' }, h('label', {}, t('aim.title')),
      h('div', { class: 'btns' }, h('button', { class: 'btn' + (L.mode === 'sweep' ? ' pri' : ''), onclick: () => { L.mode = 'sweep'; renderInfo(o); } }, t('aim.sweep')), h('button', { class: 'btn' + (L.mode === 'aim' ? ' pri' : ''), onclick: () => { L.mode = 'aim'; renderInfo(o); } }, t('aim.manual'))),
      ...(L.mode === 'aim' ? [slider('aim.yaw', 0, 359, Math.round(L.yaw), (v) => { L.yaw = v; })] : []),
      slider('aim.power', 5, 100, Math.round(L.power), (v) => { L.power = v; }),
      ...(isC ? [slider('aim.pitch', 15, 80, Math.round(L.pitch), (v) => { L.pitch = v; })] : []),
      h('div', { class: 'kv' }, h('span', {}, t('aim.range')), rng)));
    upd();
  }
  const btns = h('div', { class: 'btns' });
  if (o.kind === 'ride') btns.append(h('button', { class: 'btn', onclick: () => { o.open = !o.open; renderInfo(o); } }, t('info.toggle')));
  if (o.type !== 'gate') btns.append(h('button', { class: 'btn danger', onclick: () => { game.removeObject(o); sfx('del'); toast(t('build.sold')); } }, t('info.sell')));
  ui.side.append(btns);
}
function fillDyn(el, o) {
  el.replaceChildren();
  const kv = (k, v) => h('div', { class: 'kv' }, h('span', {}, k), h('span', {}, v));
  if (!o.access.length && (o.kind === 'ride' || o.kind === 'shop')) el.append(h('div', { class: 'note' }, t('info.noaccess')));
  if (o.kind === 'ride') {
    const stat = o.broken ? t('info.broken') : !o.open ? t('info.closed') : o.state === 'run' ? t('info.running') : t('info.idle');
    el.append(kv(t('info.status'), stat));
    el.append(kv(t('info.excitement'), o.exc.toFixed(1)), bar(o.exc), kv(t('info.intensity'), o.int.toFixed(1)), bar(o.int, 10, o.int > 7), kv(t('info.nausea'), o.nau.toFixed(1)), bar(o.nau, 10, o.nau > 6));
    el.append(kv(t('info.queue'), `${o.queue.length}`), kv(t('info.riders'), fmt(o.riders)), kv(t('info.income'), fmt(o.revenue)), kv(t('info.reliability'), Math.round(o.rel) + '%'), bar(o.rel, 100, o.rel < 40));
    if (o.type === 'coaster') {
      const s = o.an.stats;
      el.append(kv(t('info.coaster.len'), Math.round(s.len) + ' ' + t('info.unit.m')), kv(t('info.coaster.speed'), Math.round(s.maxV * 3.6) + ' ' + t('info.unit.kmh')), kv(t('info.coaster.height'), s.height.toFixed(1) + ' ' + t('info.unit.m')), kv(t('info.coaster.g'), s.maxG.toFixed(1)), kv(t('info.coaster.drops'), s.drops));
      if (s.stalls > o.an.n * 0.08) el.append(h('div', { class: 'note' }, t('info.coaster.stall')));
      if (s.maxG > 4.5) el.append(h('div', { class: 'note' }, t('info.coaster.gwarn')));
    }
  } else if (o.kind === 'shop') {
    el.append(kv(t('info.riders'), fmt(o.visits)), kv(t('info.income'), fmt(o.revenue)));
  }
  if (o.hgt) el.append(kv(t('info.height'), o.hgt + ' m'));
  if (o.bargain) el.append(h('div', { class: 'note ok' }, t('info.bargain')));
  if (CAT[o.type]?.up) el.append(kv(t('info.upkeep'), fmt(CAT[o.type].up + (o.hgt || 0) * 0.15)));
}


// ---------- 코스터 도구: 프로필 그래프, 탑승 시점, 노드 편집 ----------
function profileChart(o) {
  const an = o.an, W = 236, H = 84, cv = h('canvas', { width: W * 2, height: H * 2, style: { width: W + 'px', height: H + 'px', display: 'block', background: '#f4f6f4', borderRadius: '6px' } });
  const c = cv.getContext('2d'); c.scale(2, 2);
  const n = an.n, X = (i) => (i / n) * (W - 8) + 4;
  let maxY = 1, minY = 1e9; for (let i = 0; i < n; i++) { maxY = Math.max(maxY, an.pts[i].y); minY = Math.min(minY, an.pts[i].y); }
  const Yh = (y) => H - 6 - ((y - minY) / Math.max(1, maxY - minY)) * (H - 16);
  c.fillStyle = '#cfe0d0'; c.beginPath(); c.moveTo(X(0), H - 4); for (let i = 0; i < n; i += 2) c.lineTo(X(i), Yh(an.pts[i].y)); c.lineTo(X(n - 1), H - 4); c.closePath(); c.fill();
  const mv = Math.max(...an.v), line = (arr, f, col) => { c.strokeStyle = col; c.lineWidth = 1.4; c.beginPath(); for (let i = 0; i < n; i += 2) { const y = f(arr[i]); if (i === 0) c.moveTo(X(i), y); else c.lineTo(X(i), y); } c.stroke(); };
  line(an.v, (v) => H - 6 - (v / mv) * (H - 16), '#2f7fd0');
  const gy = (g) => H - 6 - ((Math.max(-2, Math.min(5, g)) + 2) / 7) * (H - 16);
  c.setLineDash([3, 3]); c.strokeStyle = '#9aa'; c.beginPath(); c.moveTo(4, gy(1)); c.lineTo(W - 4, gy(1)); c.stroke(); c.setLineDash([]);
  line(an.gArr, gy, '#d94a4a');
  return h('div', { class: 'field' }, h('label', {}, t('prof.title')), cv,
    h('div', { class: 'legend' }, h('span', { style: { color: '#6a9a70' } }, t('prof.height')), h('span', { style: { color: '#2f7fd0' } }, t('prof.speed')), h('span', { style: { color: '#d94a4a' } }, t('prof.g'))));
}
function coasterTools(o) {
  const box = h('div', { class: 'cstools' });
  box.append(profileChart(o));
  box.append(h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => { game.setPov(o); toast(t('pov.hint')); } }, t('pov.btn'))));
  const ed = game.ed && game.ed.o === o ? game.ed : null;
  if (!ed) { box.append(h('div', { class: 'btns' }, h('button', { class: 'btn pri', onclick: () => { game.edSelect(o, 1); renderInfo(o); } }, t('ed.open')))); return box; }
  const redo = () => renderInfo(o);
  const run = (op) => () => { if (game.edNode(o, game.ed.idx, op)) sfx('tick'); redo(); };
  const nd = o.nodes[ed.idx];
  const btn = (label, fn, cls = '') => h('button', { class: 'btn ' + cls, onclick: fn }, label);
  const hm = (k) => (k > 0 ? '+' : '') + (k * HU).toFixed(1) + 'm';
  box.append(h('div', { class: 'field edit' },
    h('label', {}, t('ed.title')),
    h('div', { class: 'kv' }, h('span', {}, t('ed.node', { i: ed.idx + 1, n: o.nodes.length })), h('span', {}, (nd[2] * HU).toFixed(1) + ' m')),
    h('div', { class: 'btns' }, btn('◀', () => { game.edSelect(o, (ed.idx + o.nodes.length - 1) % o.nodes.length); redo(); }), btn('▶', () => { game.edSelect(o, (ed.idx + 1) % o.nodes.length); redo(); })),
    h('div', { class: 'sub' }, t('ed.height')),
    h('div', { class: 'btns' }, ...[-4, -1, 1, 4].map((k) => btn(hm(k), run({ dh: k })))),
    h('div', { class: 'sub' }, t('ed.move')),
    h('div', { class: 'btns' }, btn(t('ed.w'), run({ dx: -1 })), btn(t('ed.n'), run({ dz: -1 })), btn(t('ed.s'), run({ dz: 1 })), btn(t('ed.e'), run({ dx: 1 }))),
    h('div', { class: 'btns' }, btn(t('ed.ins') + ' (' + (COASTER_NODE_COST) + ')', run({ ins: true })), btn(t('ed.del'), run({ del: true }), 'danger'), btn(t('ed.close'), () => { game.edSelect(null); redo(); })),
    h('div', { class: 'note' }, t('ed.hint'))));
  return box;
}

// ---------- 코스터 설계 패널 ----------
function onCs(cs) {
  if (!ui.cs) return;
  if (!cs) { ui.cs.classList.add('hide'); return; }
  ui.cs.classList.remove('hide'); ui.cs.replaceChildren(
    h('h4', {}, t('cs.title')),
    h('p', {}, cs.nodes.length === 0 ? t('cs.hint1') : t('cs.hint2')),
    h('div', { class: 'row' },
      h('span', {}, `${t('cs.height')}: `, h('b', {}, (cs.h * HU).toFixed(1) + ' ' + t('info.unit.m'))),
      h('button', { class: 'btn', onclick: () => game.csSetH(-5) }, '−5'), h('button', { class: 'btn', onclick: () => game.csSetH(-1) }, '−'), h('button', { class: 'btn', onclick: () => game.csSetH(1) }, '+'), h('button', { class: 'btn', onclick: () => game.csSetH(5) }, '+5'),
      h('span', {}, `${t('cs.points')}: ${cs.nodes.length}`), h('span', {}, `${t('cs.cost')}: ${costLabel(game.csCost()) || '0'}`)),
    h('div', { class: 'row', style: { marginTop: '8px' } },
      h('button', { class: 'btn', onclick: () => game.csUndo() }, t('cs.undo')),
      h('button', { class: 'btn pri', onclick: () => game.csFinish() }, t('cs.finish')),
      h('button', { class: 'btn danger', onclick: () => game.setTool({ type: 'select' }) }, t('cs.cancel'))));
}

// ---------- 모달 ----------
function modal(title, content, opts = {}) {
  closeModal();
  const m = h('div', { class: 'modal' + (opts.wide ? ' wide' : '') }, h('h2', {}, title, opts.nox ? null : h('button', { class: 'x', onclick: () => closeModal() }, '×')), content);
  const v = h('div', { class: 'veil' + (opts.menu ? ' menu' : ''), onpointerdown: (e) => { if (e.target === v && !opts.nox) closeModal(); } }, m);
  $('#modal-root').append(v); return m;
}
function closeModal() { $('#modal-root').replaceChildren(); }
function field(label, input) { return h('div', { class: 'field' }, h('label', {}, label), input); }

function showMainMenu() {
  game.setSpeedBackup = game.speed; game.speed = 0; updateSpeedUi();
  const hasAuto = !!localStorage.getItem('pf_auto');
  const card = h('div', { class: 'modal menu-card' },
    h('p', { class: 'logo' }, 'ParkForge'), h('p', { class: 'sub' }, t('app.sub')), h('div', { id: 'menu-ann' }),
    h('div', { class: 'col' },
      hasAuto ? h('button', { class: 'btn pri', onclick: () => { loadLocal('pf_auto'); closeModal(); startPlay(); } }, t('menu.continue')) : null,
      h('button', { class: 'btn' + (hasAuto ? '' : ' pri'), onclick: () => newGameDialog('career') }, t('menu.career'), h('small', {}, t('menu.career.desc'))),
      h('button', { class: 'btn', onclick: () => newGameDialog('sandbox') }, t('menu.sandbox'), h('small', {}, t('menu.sandbox.desc'))),
      h('button', { class: 'btn', onclick: () => { game.newGame({ mode: 'sandbox', name: t('wp.name'), spawnMult: state.cfg?.spawnMult ?? 1 }); game.buildWaterpark(); closeModal(); startPlay(); state.tab = 'water'; buildTabs(); } }, t('menu.waterpark'), h('small', {}, t('menu.waterpark.desc'))),
      h('button', { class: 'btn', onclick: () => { game.newGame({ mode: 'sandbox', name: t('crazy.name'), spawnMult: state.cfg?.spawnMult ?? 1 }); game.buildCrazyPark(); closeModal(); startPlay(); state.tab = 'rides'; buildTabs(); } }, t('menu.crazy'), h('small', {}, t('menu.crazy.desc'))),
      h('div', { class: 'two' }, h('button', { class: 'btn', onclick: showGallery }, t('menu.gallery')), h('button', { class: 'btn', onclick: showLeaderboard }, t('menu.leaderboard'))),
      h('div', { class: 'two' }, h('button', { class: 'btn', onclick: showSettings }, t('menu.settings')), h('button', { class: 'btn', onclick: showHelp }, t('menu.help')))));
  const v = h('div', { class: 'veil menu' }, card); closeModal(); $('#modal-root').append(v); renderAnn();
}
function startPlay() { state.inGame = true; setSpeed(1); game.setTool({ type: 'select' }); buildTabs(); updateHud(); onSelect(null); }
function newGameDialog(mode) {
  const inp = h('input', { type: 'text', maxlength: 24, value: t('park.default') });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') document.querySelector('.modal .btn.pri')?.click(); });
  const m = modal(t('newgame.name'), h('div', {}, field('', inp), h('div', { class: 'btns' }, h('button', { class: 'btn pri', onclick: () => {
    game.newGame({ mode, name: inp.value.trim() || t('park.default'), startCash: state.cfg?.startCash ?? 30000, spawnMult: state.cfg?.spawnMult ?? 1 });
    closeModal(); startPlay(); state.tab = 'tools'; buildTabs();
    const a = state.cfg?.announce?.[getLang()]; if (a) toast(a);
  } }, t('newgame.start')), h('button', { class: 'btn', onclick: () => showMainMenu() }, t('common.cancel')))), { menu: true, nox: true });
  setTimeout(() => inp.select(), 50);
}
function showPauseMenu() {
  const prev = game.speed; game.speed = 0; updateSpeedUi();
  const back = () => { closeModal(); setSpeed(prev || 1); };
  const m = modal(game.parkName, h('div', { class: 'menu-card' }, h('div', { class: 'col' },
    h('button', { class: 'btn pri', onclick: back }, t('menu.resume')),
    h('button', { class: 'btn', onclick: () => showSaveLoad(back) }, t('menu.save')),
    h('button', { class: 'btn', onclick: showGallery }, t('menu.gallery')),
    h('button', { class: 'btn', onclick: showLeaderboard }, t('menu.leaderboard')),
    h('button', { class: 'btn', onclick: () => showSettings(() => showPauseMenu()) }, t('menu.settings')),
    h('button', { class: 'btn', onclick: showHelp }, t('menu.help')),
    h('button', { class: 'btn danger', onclick: () => { autosave(); showMainMenu(); } }, t('menu.quit')))), { nox: true });
}
function showHelp() {
  modal(t('help.title'), h('ul', { class: 'help' }, ...[1, 2, 3, 4, 5, 6].map((i) => h('li', {}, t('help.l' + i)))));
}
function showSettings(after) {
  const lang = h('select', { onchange: (e) => { setLang(e.target.value); buildHud(); updateHud(); (after || showMainMenu)(); } }, ...LANGS.map(([c, n]) => h('option', { value: c, selected: c === getLang() }, n)));
  const nick = h('input', { type: 'text', maxlength: 20, value: auth.get()?.name || localStorage.getItem('pf_nick') || '' });
  const sound = h('select', { onchange: (e) => { prefs.sound = e.target.value === '1'; savePrefs(); } }, h('option', { value: 1, selected: prefs.sound }, t('set.on')), h('option', { value: 0, selected: !prefs.sound }, t('set.off')));
  const sh = h('select', { onchange: (e) => { prefs.shadows = e.target.value === '1'; savePrefs(); game.opt.shadows = prefs.shadows; game.applyOptions(); } }, h('option', { value: 1, selected: prefs.shadows }, t('set.on')), h('option', { value: 0, selected: !prefs.shadows }, t('set.off')));
  const q = h('select', { onchange: (e) => { prefs.quality = e.target.value; savePrefs(); game.opt.quality = prefs.quality; game.applyOptions(); } }, h('option', { value: 'ultra', selected: prefs.quality === 'ultra' }, t('set.q.ultra')), h('option', { value: 'high', selected: prefs.quality === 'high' }, t('set.q.high')), h('option', { value: 'mid', selected: prefs.quality === 'mid' }, t('set.q.mid')), h('option', { value: 'low', selected: prefs.quality === 'low' }, t('set.q.low')));
  const mg = h('select', { onchange: (e) => { prefs.maxGuests = +e.target.value; savePrefs(); game.maxGuests = prefs.maxGuests; } }, ...[700, 1500, 3000, 6000].map((v) => h('option', { value: v, selected: v === prefs.maxGuests }, v.toLocaleString())));
  const fsSel = h('select', { onchange: (e) => { prefs.fullscreen = e.target.value === '1'; savePrefs(); } }, h('option', { value: 1, selected: prefs.fullscreen !== false }, t('set.on')), h('option', { value: 0, selected: prefs.fullscreen === false }, t('set.off')));
  const msg = h('div', { class: 'note ok' });
  const save = h('button', { class: 'btn pri', onclick: async () => {
    const n = nick.value.trim(); localStorage.setItem('pf_nick', n); if (!n) return;
    try { await api.ensurePlayer(n); msg.textContent = t('toast.saved'); } catch (e) { msg.textContent = t(errKey(e)); }
  } }, t('set.save'));
  modal(t('menu.settings'), h('div', {}, field(t('set.language'), lang), field(t('set.nickname'), h('div', { style: { display: 'flex', gap: '8px' } }, nick, save)), msg, field(t('set.sound'), sound), field(t('set.shadows'), sh), field(t('set.quality'), q), field(t('set.autores'), h('select', { onchange: (e) => { prefs.autoRes = e.target.value === '1'; savePrefs(); game.opt.autoRes = prefs.autoRes; } }, h('option', { value: 1, selected: prefs.autoRes !== false }, t('set.on')), h('option', { value: 0, selected: prefs.autoRes === false }, t('set.off')))), field(t('set.maxguests'), mg), field(t('set.fullscreen'), fsSel), deferredInstall ? field('', h('button', { class: 'btn', onclick: async () => { deferredInstall.prompt(); try { await deferredInstall.userChoice; } catch { /* 무시 */ } deferredInstall = null; closeModal(); } }, t('install.app'))) : null));
}
function savePrefs() { localStorage.setItem('pf_prefs', JSON.stringify(prefs)); }

// ---------- 저장 / 불러오기 ----------
function autosave() { if (!state.inGame) return; try { localStorage.setItem('pf_auto', JSON.stringify(game.serialize())); } catch { /* 용량 */ } }
function loadLocal(key) { try { const d = JSON.parse(localStorage.getItem(key)); if (d) { game.load(d); return true; } } catch { toast(t('err.generic')); } return false; }
function showSaveLoad(back) {
  const body = h('div', { class: 'slots' });
  const msg = h('div', { class: 'note ok' });
  for (let s = 0; s < 3; s++) {
    const local = localStorage.getItem('pf_slot_' + s); let meta = '';
    try { const d = JSON.parse(local); meta = d ? `${d.name} · ${t('top.day')} ${d.day}` : t('common.empty'); } catch { meta = t('common.empty'); }
    body.append(h('div', { class: 'slot' }, h('div', { class: 't' }, `${t('save.slot')} ${s + 1}`, h('span', {}, meta)),
      h('div', { class: 'btns' },
        h('button', { class: 'btn', onclick: () => { localStorage.setItem('pf_slot_' + s, JSON.stringify(game.serialize())); toast(t('toast.saved')); showSaveLoad(back); } }, t('save.local')),
        h('button', { class: 'btn', disabled: !local, onclick: () => { loadLocal('pf_slot_' + s); closeModal(); onSelect(null); updateHud(); buildTabs(); setSpeed(1); toast(t('toast.loaded')); } }, t('common.load')),
        h('button', { class: 'btn', onclick: async () => { try { await ensureAuth(); await api.cloudSave(s, game.serialize()); msg.textContent = t('toast.saved'); } catch (e) { msg.textContent = t(errKey(e)); } } }, t('save.cloud')),
        h('button', { class: 'btn', onclick: async () => { try { await ensureAuth(); const r = await api.cloudLoad(s); game.load(JSON.parse(r.data)); closeModal(); onSelect(null); updateHud(); buildTabs(); setSpeed(1); toast(t('toast.loaded')); } catch (e) { msg.textContent = e.message === 'not_found' ? t('common.empty') : t(errKey(e)); } } }, t('save.cloudload')))));
  }
  const title = h('input', { type: 'text', maxlength: 40, value: game.parkName });
  const file = h('input', { type: 'file', accept: '.json,application/json', class: 'hide', onchange: async (e) => { const f = e.target.files[0]; if (!f) return; try { game.load(JSON.parse(await f.text())); closeModal(); onSelect(null); updateHud(); buildTabs(); setSpeed(1); toast(t('toast.loaded')); } catch { toast(t('err.generic')); } } });
  body.append(
    h('div', { class: 'slot' }, h('div', { class: 't' }, t('save.share')), field(t('save.title'), title), h('div', { class: 'btns' },
      h('button', { class: 'btn pri', onclick: async () => { try { await ensureAuth(); const th = game.capture(); await api.share(title.value.trim() || game.parkName, game.serialize(), th, { guests: game.guests.length, rating: Math.round(game.stats.rating), value: game.parkValue(), rides: [...game.objs.values()].filter((o) => o.kind === 'ride').length }); msg.textContent = t('toast.shared'); toast(t('toast.shared')); } catch (e) { msg.textContent = t(errKey(e)); } } }, t('save.share')),
      h('button', { class: 'btn', disabled: game.mode !== 'career', onclick: async () => { try { await ensureAuth(); await submitScore(true); } catch (e) { msg.textContent = t(errKey(e)); } } }, t('save.submit')),
      h('button', { class: 'btn', onclick: () => { const blob = new Blob([JSON.stringify(game.serialize())], { type: 'application/json' }); const a = h('a', { href: URL.createObjectURL(blob), download: `${game.parkName || 'park'}.json` }); a.click(); } }, t('save.export')),
      h('button', { class: 'btn', onclick: () => file.click() }, t('save.import')), file)), msg);
  const m = modal(t('menu.save'), body);
}
async function ensureAuth() {
  let a = auth.get();
  if (!a) { const n = localStorage.getItem('pf_nick') || ('Player' + Math.floor(Math.random() * 9000 + 1000)); a = await api.ensurePlayer(n); }
  return a;
}
async function submitScore(loud) {
  const r = await api.score({ guests: game.stats.totalGuests, value: game.parkValue(), rating: Math.round(game.stats.rating), days: game.day });
  if (loud) toast(`${t('toast.score')}: ${r.rank}`);
}
async function submitScoreSilent() { if (game.mode !== 'career' || !auth.get() || game.day % 3) return; try { await submitScore(false); } catch { /* 무시 */ } }

// ---------- 갤러리 / 순위표 ----------
async function showGallery() {
  let sort = 'new';
  const list = h('div', { class: 'grid' }); const wrap = h('div', {});
  const tabs = h('div', { class: 'tabs2' });
  const load = async () => {
    tabs.replaceChildren(...[['new', 'gal.sort.new'], ['likes', 'gal.sort.likes']].map(([k, l]) => h('button', { class: 'btn' + (sort === k ? ' pri' : ''), onclick: () => { sort = k; load(); } }, t(l))));
    list.replaceChildren(h('div', { class: 'empty' }, t('common.loading')));
    try {
      const r = await api.gallery(sort); list.replaceChildren();
      if (!r.parks.length) list.append(h('div', { class: 'empty' }, t('gal.empty')));
      for (const p of r.parks) {
        let st = {}; try { st = JSON.parse(p.stats || '{}'); } catch { /* 무시 */ }
        const likeBtn = h('button', { class: 'btn', onclick: async () => { try { await ensureAuth(); const x = await api.like(p.id); likeBtn.textContent = `♥ ${x.likes}`; if (x.liked) sfx('ok'); } catch (e) { toast(t(errKey(e))); } } }, `♥ ${p.likes}`);
        list.append(h('div', { class: 'pcard' }, p.thumb ? h('img', { class: 'th', src: p.thumb, alt: '' }) : h('div', { class: 'th' }),
          h('div', { class: 'bd' }, h('b', {}, p.featured ? '★ ' + p.title : p.title), h('small', {}, `${t('gal.by')} ${p.author}`), h('small', {}, `${t('top.guests')} ${st.guests ?? 0} · ${t('top.rating')} ${st.rating ?? 0}`)),
          h('div', { class: 'ft' }, h('button', { class: 'btn pri', onclick: async () => { try { const r2 = await api.park(p.id); const d = JSON.parse(r2.data); d.mode = 'sandbox'; game.load(d); game.parkName = p.title; closeModal(); startPlay(); } catch (e) { toast(t(errKey(e))); } } }, t('gal.visit')), likeBtn)));
      }
    } catch (e) { list.replaceChildren(h('div', { class: 'empty' }, t(errKey(e)))); }
  };
  wrap.append(tabs, list); modal(t('menu.gallery'), wrap, { wide: true }); load();
}
async function showLeaderboard() {
  const body = h('div', {}, h('div', { class: 'empty' }, t('common.loading')));
  modal(t('menu.leaderboard'), body, { wide: true });
  try {
    const r = await api.leaderboard();
    if (!r.scores.length) { body.replaceChildren(h('div', { class: 'empty' }, t('lb.empty'))); return; }
    body.replaceChildren(h('table', {}, h('tr', {}, h('th', {}, t('lb.rank')), h('th', {}, t('lb.name')), h('th', { class: 'n' }, t('top.guests')), h('th', { class: 'n' }, t('top.rating')), h('th', { class: 'n' }, t('top.day')), h('th', { class: 'n' }, t('lb.score'))),
      ...r.scores.map((s, i) => h('tr', {}, h('td', {}, i + 1), h('td', {}, s.name), h('td', { class: 'n' }, fmt(s.guests)), h('td', { class: 'n' }, s.rating), h('td', { class: 'n' }, s.days), h('td', { class: 'n' }, h('b', {}, fmt(s.score)))))));
  } catch (e) { body.replaceChildren(h('div', { class: 'empty' }, t(errKey(e)))); }
}

const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
function togglePlay() { if (game.playMode) game.exitPlay(); else { closeModal(); game.enterPlay(); } }
function onPlay(on) {
  document.body.classList.toggle('playing', on);
  if (!ui.play) return;
  ui.playBtn.textContent = on ? t('play.exit') : t('play.enter'); ui.play.classList.toggle('hide', !on);
  if (on) { updateSpeedUi(); renderPlayBars(); } else onPrompt(null);
  updateConfirm();
}
function onPrompt(info) {
  if (!ui.act) return;
  if (!info) { ui.act.classList.add('hide'); return; }
  let label;
  if (info.mode === 'cancel') label = t('play.cancelq');
  else { const nm = info.o.type === 'coaster' ? t('n.coaster') + ' ' + info.o.name : t('n.' + info.o.type); label = (info.mode === 'ride' ? t('play.ride') : t('play.buy')) + ': ' + nm + ' (' + fmt(info.o.price) + ')'; }
  ui.act.textContent = label; ui.act.classList.remove('hide');
}
function renderPlayBars() {
  const p = game.player; if (!p || !ui.bars) return;
  const row = (k, v) => h('div', { class: 'prow' }, h('span', {}, t(k)), bar(v, 100, v < 25));
  ui.bars.replaceChildren(h('div', { class: 'pmoney' }, t('play.money') + ' ' + (p.money === Infinity ? '∞' : fmt(p.money))), row('play.happy', p.happy), row('play.hunger', p.hunger), row('play.thirst', p.thirst), row('play.toilet', p.toilet));
}
function setupJoy(el, knob) {
  let id = null; const getR = () => Math.max(30, el.clientWidth * 0.36);
  const set = (e) => { const R = getR(); const r = el.getBoundingClientRect(); let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2); const d = Math.hypot(dx, dy); if (d > R) { dx = dx / d * R; dy = dy / d * R; } knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; game.joy.x = dx / R; game.joy.y = dy / R; };
  el.addEventListener('pointerdown', (e) => { id = e.pointerId; el.setPointerCapture(id); set(e); e.preventDefault(); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e); });
  const end = (e) => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; game.joy.x = game.joy.y = 0; };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
function updateConfirm() {
  if (!ui.confirm || !game) return;
  const tl = game.tool; const show = IS_TOUCH && !game.playMode && tl && ['place', 'coaster', 'bulldoze'].includes(tl.type);
  ui.confirm.classList.toggle('hide', !show); if (!show) return;
  ui.confirmOk.textContent = tl.type === 'bulldoze' ? t('tool.bulldoze') : (tl.type === 'coaster' ? t('cs.points') + ' +' : t('confirm.ok'));
  ui.confirmRot.classList.toggle('hide', tl.type !== 'place');
}
// ---------- 폰: 전체화면 · 폰 전용 레이아웃 ----------
let deferredInstall = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; });
function isPhone() { return document.documentElement.classList.contains('phone'); }
function applyPhoneClass() {
  const de = document.documentElement; const phone = IS_TOUCH && Math.min(innerWidth, innerHeight) <= 520;
  de.classList.toggle('phone', phone); de.classList.toggle('portrait', innerHeight > innerWidth);
  applyDrawer();
}
async function goFullscreen() {
  try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { /* 미지원 */ }
  try { await screen.orientation.lock('landscape'); } catch { /* 미지원 */ }
}
function toggleFullscreen() {
  if (document.fullscreenElement) { document.exitFullscreen?.(); prefs.fullscreen = false; savePrefs(); }
  else { prefs.fullscreen = true; savePrefs(); goFullscreen(); }
}
document.addEventListener('fullscreenchange', () => { if (ui.fsBtn) ui.fsBtn.textContent = document.fullscreenElement ? t('fs.exit') : t('fs.enter'); setTimeout(() => { game?.resize(); applyPhoneClass(); }, 150); });
addEventListener('resize', applyPhoneClass); addEventListener('orientationchange', () => setTimeout(applyPhoneClass, 200));
if (IS_TOUCH) { const once = () => { document.removeEventListener('pointerup', once, true); if (prefs.fullscreen !== false && !document.fullscreenElement) goFullscreen(); }; document.addEventListener('pointerup', once, true); }
applyPhoneClass();
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#modal-root').firstChild && state.inGame && !$('.menu-card .logo')) closeModal(); });
boot();
