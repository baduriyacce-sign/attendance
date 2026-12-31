(function () {
'use strict';
var LOGO = 'assets/logo.webp';
var DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
var CLASSES, ALL_CLASSES = (function () {
  var o = [];
  [[6, 'ABCDEF'], [7, 'ABCDEF'], [8, 'ABCDEF'], [9, 'ABCDEF'], [10, 'ABCDEFGH'], [11, 'ABCDEFGH']].forEach(function (g) { g[1].split('').forEach(function (s) { o.push(g[0] + s); }); });
  ['Maths (T)', 'Bio (T)', 'Sci mix (E)', 'Com (T)', 'Com (E)', 'B-Tech', 'E-Tech', 'Arts (A)', 'Arts (B)'].forEach(function (s) { o.push('12 ' + s); });
  ['Maths (T)', 'Bio (T)', 'Sci mix (E)', 'Com (T)', 'Com (E)', 'B-Tech', 'E-Tech', 'Arts (A)', 'Arts (B)', 'Arts (E)'].forEach(function (s) { o.push('13 ' + s); });
  return o;
})();
var BELL = [['07:30', '08:20'], ['08:35', '09:10'], ['09:10', '09:50'], ['09:50', '10:30'], ['10:30', '11:10'], ['11:10', '11:50'], ['12:05', '12:40'], ['12:40', '13:20'], ['13:20', '14:00']];
var BELL_PDF = [['07:30', '08:15'], ['08:30', '09:10'], ['09:10', '09:50'], ['09:50', '10:30'], ['10:30', '11:10'], ['11:10', '11:50'], ['12:00', '12:40'], ['12:40', '13:20'], ['13:20', '14:00']];
var FRI_LAST = 5;
var LABEL = { ontime: 'On time', late: 'Late entry', absent: 'Absent', relief: 'Relief work', wait: 'Waiting to sign', next: 'Not started', off: 'Not counted', p0: 'Outside school hours' };
var MARK = { ontime: '✓', late: '!', absent: '✕', relief: '⇄', wait: '…', next: '', off: '' };

/* ---------- helpers ---------- */
function $(s, r) { return (r || document).querySelector(s); }
function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
function pad(n) { return (n < 10 ? '0' : '') + n; }
function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function fromIso(s) { var a = s.split('-'); return new Date(+a[0], a[1] - 1, +a[2]); }
function addDays(s, n) { var d = fromIso(s); d.setDate(d.getDate() + n); return iso(d); }
function mins(t) { var a = t.split(':'); return a[0] * 60 + +a[1]; }
function t12(t) { var m = typeof t === 'number' ? t : mins(t), h = Math.floor(m / 60); return pad(h % 12 || 12) + ':' + pad(m % 60) + (h < 12 ? ' AM' : ' PM'); }
function nice(s) { return fromIso(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); }
function slug(c) { return c.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function idSort(a, b) { return String(a.id).localeCompare(String(b.id), 'en', { numeric: true }); }
function toast(m) { var t = $('.toast'); if (t) t.remove(); t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = m; document.body.append(t); setTimeout(function () { t.remove(); }, 3500); }
function csv(name, rows) {
  var txt = rows.map(function (r) { return r.map(function (v) { v = String(v == null ? '' : v); if (/^[=+\-@\t]/.test(v) && isNaN(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
  var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + txt], { type: 'text/csv;charset=utf-8' })); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  toast('CSV saved: ' + name);
}
function copy(txt) {
  function old() { var i = document.createElement('textarea'); i.value = txt; i.style.position = 'fixed'; i.style.opacity = 0; document.body.append(i); i.select(); var ok = document.execCommand('copy'); i.remove(); toast(ok ? 'Link copied' : 'Could not copy. Select the link and copy it by hand.'); }
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(function () { toast('Link copied'); }, old); else old();
}

/* ---------- data: Firestore ---------- */
var mem = {}, DB = null, SIGN = null, remote = {}, queue = Promise.resolve();
var staff = [], tables = [], records = [], cfg, ix = {};
function pack(teachers) { var o = {}; teachers.forEach(function (t) { o[t.id] = t.lessons; }); return o; }
function blank() { return { from: '0000-00-00', file: '', lessons: {} }; }
function defaults() { return { bell: BELL, grace: 10, early: 5, carry: true, start: iso(now()), off: [] }; }
function load(k) { return k === 'undo' ? mem.undo || null : null; }
function save(k, v) {
  if (k === 'undo') { mem.undo = JSON.parse(JSON.stringify(v)); return true; }
  if (k === 'cfg') index();
  if (k !== 'records') flush();
  return true;
}
// Everything the database should hold, one entry per document.
function wanted() {
  var o = {}, T = table(moment().date), slugs = {};
  CLASSES.forEach(function (c) { slugs[c] = slug(c); });
  o['public/config'] = { bell: JSON.stringify(cfg.bell), grace: cfg.grace, early: cfg.early, carry: cfg.carry, start: cfg.start, off: cfg.off, classes: CLASSES, slugs: slugs };
  staff.forEach(function (t) { o['teachers/' + t.id] = { name: t.name, inCharge: t.inCharge || '', src: t.src, lessons: JSON.stringify(T.lessons[t.id] || []) }; });
  tables.forEach(function (x) { if (x.file) o['tables/' + x.from] = { from: x.from, file: x.file, lessons: JSON.stringify(x.lessons) }; });
  return o;
}
function same(a, b) { var f = function (o) { return JSON.stringify(Object.keys(o).sort().map(function (k) { var v = o[k]; return [k, v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().map(function (q) { return [q, v[q]]; }) : v]; })); }; return !!a && !!b && f(a) === f(b); }
// Sends only the documents that changed.
function flush() {
  queue = queue.then(function () {
    var w = wanted(), out = [];
    Object.keys(w).forEach(function (k) { if (!same(w[k], remote[k])) out.push([k, w[k]]); });
    Object.keys(remote).forEach(function (k) { if (!w[k]) out.push([k, null]); });
    if (!out.length) return true;
    return limit(DB.commit(out), 30000).then(function () { remote = JSON.parse(JSON.stringify(w)); return true; }).catch(function (e) {
      console.error(e); toast('Not saved. Check your internet connection, then reload the page.'); return false;
    });
  });
  return queue;
}
function limit(pr, ms) { return Promise.race([pr, new Promise(function (_, no) { setTimeout(function () { no(new Error('timeout')); }, ms); })]); }
function useConfig(c) {
  cfg = defaults(); CLASSES = ALL_CLASSES.slice(); if (!c) return;
  cfg = { bell: JSON.parse(c.bell), grace: c.grace, early: c.early, carry: c.carry, start: c.start, off: c.off || [] }; CLASSES = c.classes;
}
function useAll(d) {
  remote = d; useConfig(d['public/config']); staff = []; tables = [blank()];
  Object.keys(d).sort().forEach(function (k) {
    var id = k.split('/')[1], v = d[k];
    if (k.indexOf('teachers/') === 0) staff.push({ id: id, name: v.name, inCharge: v.inCharge, src: v.src });
    if (k.indexOf('tables/') === 0) tables.push({ from: v.from, file: v.file, lessons: JSON.parse(v.lessons) });
  });
  index();
}

/* Attendance is loaded only for the dates on screen, to stay inside the free limits. Today is live. */
var days = {}, live = null;
function dayMs(date) { return Date.parse(date + 'T00:00:00+05:30'); }
function merge(list, a, b) {
  records = records.filter(function (x) { return x.ts < dayMs(a) || x.ts >= dayMs(addDays(b, 1)); }).concat(list); index();
}
function redraw() { if (view.draw && $('#main') && !$('dialog[open]')) view.draw(); }
function need(a, b) {
  var today = moment().date, miss = [];
  if (b > today) b = today;
  if (!live || live.date !== today) {
    if (live) live.stop();
    days[today] = 1;
    live = { date: today, stop: DB.watch(dayMs(today), dayMs(addDays(today, 1)), function (list) { days[today] = 2; merge(list, today, today); redraw(); }, function (e) { console.error(e); toast('Live updates stopped. Reload the page.'); }) };
  }
  for (var d = a; d <= b; d = addDays(d, 1)) if (!days[d]) miss.push(d);
  if (miss.length) {
    var f = miss[0], l = miss[miss.length - 1];
    if (l === today) l = addDays(today, -1);
    miss.forEach(function (x) { days[x] = 1; });
    DB.between(dayMs(f), dayMs(addDays(l, 1))).then(function (list) { merge(list, f, l); for (var x = f; x <= l; x = addDays(x, 1)) days[x] = 2; redraw(); })
      .catch(function (e) { console.error(e); miss.forEach(function (x) { delete days[x]; }); toast('Could not load attendance. Check your internet connection.'); });
  }
  for (d = a; d <= b; d = addDays(d, 1)) if (days[d] !== 2) return true;
  return false;
}
function index() {
  ix = { t: {}, td: {}, cp: {}, first: '9999' };
  staff.forEach(function (t) { ix.t[t.id] = t; });
  tables.forEach(function (T) {
    Object.defineProperty(T, 'ix', { value: { t: {}, c: {} }, enumerable: false, configurable: true, writable: true });
    Object.keys(T.lessons).forEach(function (id) {
      T.lessons[id].forEach(function (L) {
        var k = id + '|' + L.d + '|' + L.p; (T.ix.t[k] = T.ix.t[k] || []).push(L);
        L.c.forEach(function (c) { var q = c + '|' + L.d + '|' + L.p; (T.ix.c[q] = T.ix.c[q] || []).push({ t: id, L: L }); });
      });
    });
  });
  records.sort(function (a, b) { return a.ts - b.ts; });
  records.forEach(function (r) {
    var n = local(r.ts); r.date = iso(n); r.d = n.getDay(); r.min = n.getHours() * 60 + n.getMinutes(); r.p = assign(r.t, r.cls, r);
    var a = r.date + '|' + r.t, b = r.date + '|' + r.cls + '|' + r.p;
    (ix.td[a] = ix.td[a] || []).push(r); (ix.cp[b] = ix.cp[b] || []).push(r);
  });
}
function table(date) { var T = tables[0]; tables.forEach(function (x) { if (x.from <= date) T = x; }); return T; }

/* ---------- time and period rules ---------- */
// Sri Lanka time, whatever time zone the device uses.
function local(ms) { var d = new Date(ms); return new Date(ms + (330 + d.getTimezoneOffset()) * 60000); }
function now() { return local(Date.now()); }
function moment() { var n = now(); return { date: iso(n), d: n.getDay(), min: n.getHours() * 60 + n.getMinutes(), at: n }; }
function bell(d) { return cfg.bell.slice(0, d === 5 ? FRI_LAST : 9).map(function (b) { return [mins(b[0]), mins(b[1])]; }); }
// P1-P9 inside school hours; an interval counts toward the period that follows it; otherwise 0.
function periodAt(d, m) {
  var b = bell(d); if (m < b[0][0] || m >= b[b.length - 1][1]) return 0;
  for (var i = 0; i < b.length; i++) if (m < b[i][1]) return i + 1;
  return 0;
}
function lessonsOf(date, id, d, p) { return table(date).ix.t[id + '|' + d + '|' + p] || []; }
function findLesson(date, id, d, p, cls) { return lessonsOf(date, id, d, p).filter(function (L) { return L.c.indexOf(cls) >= 0; })[0]; }
// A teacher who signs just before the bell for their next class is early for that class.
function assign(id, cls, m) {
  var p = periodAt(m.d, m.min), b = bell(m.d);
  if (p && p < b.length && m.min >= b[p][0] - cfg.early && !findLesson(m.date, id, m.d, p, cls) && findLesson(m.date, id, m.d, p + 1, cls)) return p + 1;
  return p;
}
// Periods one signature colours on the class page: {class: {p4: 'o'}}. o on time, l late, r relief, c covered by the lesson before.
function marksOf(r) {
  var b = bell(r.d), p = r.p, L = p && findLesson(r.date, r.t, r.d, p, r.cls), o = {};
  function put(c, q, v) { if (CLASSES.indexOf(c) >= 0) (o[c] = o[c] || {})['p' + q] = v; }
  if (!p && r.min < b[0][0]) { L = findLesson(r.date, r.t, r.d, 1, r.cls); if (L) p = 1; }
  if (!p || !b[p - 1]) return o;
  var v = !L && r.relief ? 'r' : r.min - b[p - 1][0] > cfg.grace ? 'l' : 'o';
  (L ? L.c : [r.cls]).forEach(function (c) { put(c, p, v); });
  while (L && cfg.carry && p < b.length && b[p - 1][1] === b[p][0]) {
    var was = L.c; p++;
    L = lessonsOf(r.date, r.t, r.d, p).filter(function (q) { return q.c.some(function (c) { return was.indexOf(c) >= 0; }); })[0];
    if (L) L.c.forEach(function (c) { put(c, p, 'c'); });
  }
  return o;
}
var BOARD = { o: 'ontime', l: 'late', r: 'relief', c: 'ontime' };
// After a deletion, rebuilds the class-page colours of that day from the records that are left.
function boardWrites(gone) {
  var left = records.filter(function (x) { return x.date === gone.date && x.id !== gone.id; }), all = {};
  left.forEach(function (x) { var m = marksOf(x); Object.keys(m).forEach(function (c) { all[c] = Object.assign({}, m[c], all[c]); }); });
  return Object.keys(marksOf(gone)).map(function (c) { return ['board/' + gone.date + '_' + slug(c), all[c] || null]; });
}
function counted(date) { return cfg.off.indexOf(date) < 0 && date >= (ix.first < cfg.start ? ix.first : cfg.start); }
function lessonState(date, id, L) {
  var b = bell(L.d), S = b[L.p - 1]; if (!S) return { k: 'off' };
  var mine = (ix.td[date + '|' + id] || []).filter(function (r) { return L.c.indexOf(r.cls) >= 0; });
  var r = mine.filter(function (x) { return x.p === L.p; })[0];
  if (r) return { k: r.min - S[0] > cfg.grace ? 'late' : 'ontime', r: r, off: r.min - S[0] };
  if (L.p === 1) { r = mine.filter(function (x) { return x.p === 0 && x.min < S[0]; })[0]; if (r) return { k: 'ontime', r: r, off: r.min - S[0] }; }
  var m = moment(), begun = date < m.date || (date === m.date && m.min >= S[0]);
  if (cfg.carry && begun && L.p > 1 && b[L.p - 2][1] === S[0]) {
    var prev = lessonsOf(date, id, L.d, L.p - 1).filter(function (q) { return q.c.some(function (c) { return L.c.indexOf(c) >= 0; }); })[0];
    if (prev) { var ps = lessonState(date, id, prev); if (ps.k === 'ontime' || ps.k === 'late') return { k: 'ontime', r: ps.r, carry: true }; }
  }
  for (var i = 0; i < L.c.length; i++) {
    r = (ix.cp[date + '|' + L.c[i] + '|' + L.p] || []).filter(function (x) { return x.relief && x.t !== id; })[0];
    if (r) return { k: 'relief', r: r };
  }
  // A lesson whose classes were all deleted cannot be signed, so it is not counted.
  if (!counted(date) || !L.c.some(function (c) { return CLASSES.indexOf(c) >= 0; })) return { k: 'off' };
  if (!begun) return { k: 'next' };
  if (date === m.date && m.min < S[1]) return { k: 'wait' };
  return { k: 'absent' };
}
function recordState(r) {
  if (r.relief) return 'relief';
  if (!r.p) return 'p0';
  var S = bell(r.d)[r.p - 1]; return S && r.min - S[0] > cfg.grace ? 'late' : 'ontime';
}
function cellState(date, d, p, cls) {
  var due = (table(date).ix.c[cls + '|' + d + '|' + p] || []).filter(function (x) { return ix.t[x.t]; })
    .map(function (x) { var s = lessonState(date, x.t, x.L); return { t: x.t, L: x.L, s: s }; });
  var extra = (ix.cp[date + '|' + cls + '|' + p] || []).filter(function (r) { return !due.some(function (x) { return x.t === r.t; }); });
  if (!due.length) return { due: due, extra: extra, k: extra.length ? recordState(extra[0]) : '' };
  var order = ['absent', 'late', 'relief', 'wait', 'ontime', 'next', 'off'], k = order.filter(function (o) { return due.some(function (x) { return x.s.k === o; }); })[0];
  return { due: due, extra: extra, k: k, signed: due.filter(function (x) { return x.s.r; }).length };
}

/* ---------- routing ---------- */
var app = $('#app'), timer = null, tick = null, view = {};
var admin = false;
function authed() { return admin; }
function path() {
  if (location.hash.length > 1) return location.hash.replace(/^#\/?/, '');
  return location.protocol === 'file:' ? '' : (/(attendance\/.+|admin.*)$/.exec(location.pathname) || [''])[0];
}
function route() {
  clearInterval(timer); tick = null;
  var dl = $('dialog[open]'); if (dl) dl.close();
  var a = path().split('/').filter(Boolean);
  view = {};
  if (a[0] === 'admin') openAdmin(a[1] || 'records'); else openSign(a);
  hero(); timer = setInterval(function () { hero(); if (tick) tick(); }, 1000);
  window.scrollTo(0, 0);
}
var turn = 0;
function notice(h, t, btn) { app.innerHTML = shell('<main class="sheet"><div class="stack" role="status"><h2>' + h + '</h2><p>' + t + '</p>' + (btn || '') + '</div></main>'); hero(); }
var RETRY = '<button class="btn main big" data-act="again">Try again</button>';
function ready() { if (window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.projectId) return true; notice('Website not connected yet', 'The database settings are missing from assets/firebase-config.js.'); return false; }
function openSign(a) {
  if (!ready()) return; var me = ++turn;
  notice('Loading…', 'Opening the attendance form.');
  limit(Promise.resolve(SIGN || import('./teacher-db.js?v=2').then(function (m) { if (!SIGN) { m.init(window.FIREBASE_CONFIG); SIGN = m; } return SIGN; })).then(function (m) { return m.config(); }), 20000).then(function (c) {
    if (me !== turn) return;
    if (!admin) { useConfig(c); staff = []; tables = [blank()]; records = []; index(); }
    if (a[0] === 'attendance') teacherPage(a[1]); else homePage();
    hero();
  }).catch(function (e) { console.error(e); if (me === turn) notice('No connection', 'The form could not load. Check your internet connection.', RETRY); });
}
var user;
function openAdmin(sec) {
  if (!ready()) return; var me = ++turn;
  if (admin) { adminPage(sec); return; }
  notice('Loading…', 'Opening the admin dashboard.');
  (DB ? Promise.resolve() : import('./admin-db.js?v=2').then(function (m) {
    if (DB) return; m.init(window.FIREBASE_CONFIG); DB = m;
    return new Promise(function (ok) { m.onUser(function (u) { var first = user === undefined; user = u; if (first) ok(); else if (!u && admin) { admin = false; stopLive(); if (/^admin/.test(path())) route(); } }); });
  })).then(function () {
    if (me !== turn) return;
    if (!user) { loginPage(); hero(); return; }
    return limit(DB.isAdmin(user.uid), 20000).then(function (ok) {
      if (me !== turn) return;
      if (!ok) { notice('Not an admin account', 'You are logged in as ' + esc(user.email) + ', but this account is not on the admin list. Account code: <b style="overflow-wrap:anywhere">' + esc(user.uid) + '</b>', '<button class="btn main big" data-act="logout">Log out</button>'); return; }
      return limit(DB.all(), 30000).then(function (d) {
        if (me !== turn) return;
        records = []; days = {}; stopLive(); useAll(d); admin = true;
        if (!d['public/config']) flush();
        adminPage(sec);
      });
    });
  }).catch(function (e) { console.error(e); if (me === turn) notice('No connection', 'The dashboard could not load. Check your internet connection.', RETRY); });
}
function stopLive() { if (live) live.stop(); live = null; }
function brand() { return '<header class="brand"><div class="crest"><img alt="Baduriya Central College crest" src="' + LOGO + '"></div><div><h1>Baduriya Central College</h1><p>Mawanella · E-Signature Attendance System</p></div><div class="hero"><b id="hclk"></b><span id="hday"></span></div></header>'; }
function shell(inner) { return '<div class="split">' + brand() + '<div class="pane"><div>' + inner + '</div></div></div>'; }
function hero() { var a = $('#hclk'); if (!a) return; var n = now(); a.textContent = t12(n.getHours() * 60 + n.getMinutes()); $('#hday').textContent = DAY[n.getDay()] + ', ' + nice(iso(n)); }
var PATHS = {
  records: '<path d="M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3"/><rect x="9" y="3" width="6" height="4" rx="1.5"/><path d="m8.5 14 2.5 2.5 4.5-5"/>',
  staff: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.5a6.5 6.5 0 0 1 3 5.5"/>',
  heatmap: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  analytics: '<path d="M4 20V11M10 20V4M16 20v-6M21 20H3"/>',
  links: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3A4.5 4.5 0 0 0 13 4.600l-1 1M14 10a4.500 4.500 0 0 0-6.400 0l-3 3A4.500 4.500 0 0 0 11 19.400l1-1"/>',
  timetable: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.800"/><circle cx="8" cy="17" r="2.800"/>',
  logout: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9"/>',
  more: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13M10 11v5M14 11v5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>'
};
function icon(n) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + PATHS[n] + '</svg>'; }
function homePage() {
  document.title = 'E-Signature Attendance System';
  app.innerHTML = shell('<main class="sheet"><div class="stack"><h2>Sign in to your class</h2><label class="field"><span>Class</span>' + classSelect('hc', '') + '</label><button class="btn main big" data-act="goclass">Open attendance form</button><a class="btn big" href="#/admin">Admin dashboard</a></div></main>');
}
function classSelect(id, val, all) {
  var h = '<select class="in" id="' + id + '"><option value="">' + (all || 'Choose a class') + '</option>', g = '';
  CLASSES.forEach(function (c) { var q = parseInt(c, 10); if (q !== g) { h += (g ? '</optgroup>' : '') + '<optgroup label="Grade ' + q + '">'; g = q; } h += '<option' + (c === val ? ' selected' : '') + '>' + esc(c) + '</option>'; });
  return h + '</optgroup></select>';
}

/* ---------- teacher panel ---------- */
function findTeacher(v) {
  v = v.trim().toUpperCase().replace(/\s+/g, ''); if (!v) return null;
  return ix.t[v] || (/^\d+$/.test(v) ? staff.filter(function (t) { return /^\d+$/.test(t.id) && +t.id === +v; })[0] : null) || null;
}
var BLEG = '<div class="legend key">' + chip('ontime') + chip('late') + chip('relief') + '</div>';
function teacherPage(s) {
  var cls = CLASSES.filter(function (c) { return slug(c) === s; })[0];
  document.title = (cls || 'Class') + ' attendance';
  if (!cls) {
    app.innerHTML = shell('<main class="sheet"><div class="stack"><h2>This class link is not valid</h2><p>Choose your class to continue.</p>' + classSelect('hc', '') + '<button class="btn main big" data-act="goclass">Open attendance form</button></div></main>');
    return;
  }
  app.innerHTML = shell('<main class="sheet"><section class="now" aria-label="Current class and period"><div><div class="cls">' + esc(cls) + '</div><div class="clock" id="clk"></div></div><div class="oval per" id="per"></div><div class="strip" id="strip" role="list" aria-label="Periods signed today"></div>' + BLEG + '</section>' +
    '<form class="stack" id="sign" novalidate><label class="field"><span>Teacher ID</span><input class="in" id="tid" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="8" placeholder="Example: 06" style="font-size:20px"></label>' +
    '<div class="who" id="who" aria-live="polite"></div><label class="field"><span>Grade</span><input class="in" readonly value="' + esc(cls) + '"></label>' +
    '<label class="check"><input type="checkbox" id="rel"><span>Relief Work</span></label><p class="err" id="serr" role="alert"></p><button class="btn main big">Submit attendance</button></form></main><p class="foot small"><a href="#/">Choose a different class</a></p>');
  view = { cls: cls, board: {} };
  var opened = Date.now(), asked = 0;
  function strip() {
    var m = moment(), p = periodAt(m.d, m.min); if (!$('#strip')) return;
    $('#strip').innerHTML = bell(m.d).map(function (b, i) {
      var v = view.board['p' + (i + 1)], k = v && (v !== 'c' || m.min >= b[0]) ? BOARD[v] : '';
      return '<i role="listitem" class="' + (k ? 'sg ' + k : m.min >= b[1] ? 'past' : i + 1 === p ? 'on' : '') + (i + 1 === p ? ' cur' : '') + '" aria-label="Period ' + (i + 1) + (k ? ', signed, ' + LABEL[k] : ', not signed') + '">' + (i + 1) + (k ? '<small aria-hidden="true">' + MARK[k] + '</small>' : '') + '</i>' + (i === 0 || (i === 5 && m.d !== 5) ? '<i class="brk" aria-hidden="true"></i>' : '');
    }).join('');
  }
  function loadBoard() {
    asked = Date.now();
    var id = moment().date + '_' + slug(cls);
    return limit(SIGN.board(id), 15000).then(function (b) { if (me === turn) { view.board = b || {}; strip(); } }).catch(function (e) { console.error(e); });
  }
  // Checks for new signatures every 30 seconds while the page is on screen, for up to 20 minutes.
  function poll() { if (!document.hidden && Date.now() - asked > 30000 && Date.now() - opened < 1200000) loadBoard(); }
  // Colours are extra: attendance is already saved, so a problem here never blocks a teacher.
  function mark(r) {
    var all = marksOf(r);
    return Promise.all(Object.keys(all).map(function (c) {
      var id = r.date + '_' + slug(c);
      return SIGN.board(id).then(function (b) {
        var add = {}; b = b || {}; Object.keys(all[c]).forEach(function (k) { if (!b[k]) add[k] = all[c][k]; });
        return Object.keys(add).length ? SIGN.mark(id, add) : null;
      });
    })).catch(function (e) { console.error(e); }).then(loadBoard);
  }
  function who() {
    var v = $('#tid').value, t = findTeacher(v), m = moment(), h = '<span class="muted">Your name appears here</span>';
    if (v.trim() && !t) h = view.busy ? '<span class="muted">Checking ID…</span>' : view.fail ? '<span class="err">No internet connection. Your ID could not be checked.</span>' : '<span class="err">No teacher has this ID</span>';
    if (t) {
      var p = assign(t.id, cls, m), L = p && findLesson(m.date, t.id, m.d, p, cls);
      h = '<b>' + esc(t.name) + '</b><span class="small muted">' + (L ? 'Period ' + p + (L.s ? ', ' + esc(L.s) : '') + ' on your timetable' : p ? 'Not on your timetable for this class now. Tick Relief Work if you are covering.' : 'Outside school hours. This will be saved as Period 0.') + '</span>';
    }
    $('#who').innerHTML = h;
  }
  view.who = who;
  var wait = null, me = turn;
  // Looks up one teacher by ID; "6" also finds "06".
  function lookup() {
    clearTimeout(wait);
    var v = $('#tid').value.trim().toUpperCase().replace(/\s+/g, '');
    if (findTeacher(v) || !/^[A-Z]{0,3}\d{1,4}$/.test(v)) { view.busy = false; who(); return Promise.resolve(); }
    var ids = [v]; if (/^\d+$/.test(v)) [('0' + +v).slice(-Math.max(2, String(+v).length)), String(+v)].forEach(function (x) { if (ids.indexOf(x) < 0) ids.push(x); });
    ids = ids.filter(function (x) { return !gone[x]; });
    view.busy = ids.length > 0; view.fail = false; who();
    return ids.reduce(function (pr, id) {
      return pr.then(function (f) { return f || SIGN.teacher(id).then(function (t) { if (!t) gone[id] = true; return t; }); });
    }, Promise.resolve(null)).then(function (t) {
      if (t && !ix.t[t.id]) { staff.push({ id: t.id, name: t.name, inCharge: t.inCharge, src: t.src }); tables[0].lessons[t.id] = JSON.parse(t.lessons || '[]'); index(); }
    }, function (e) { console.error(e); if ($('#tid') && me === turn) view.fail = true; }).then(function () {
      if (me !== turn || !$('#tid')) return;
      if ($('#tid').value.trim().toUpperCase().replace(/\s+/g, '') === v) { view.busy = false; who(); }
    });
  }
  var gone = {};
  $('#tid').addEventListener('input', function () { $('#serr').textContent = ''; clearTimeout(wait); view.fail = false; view.busy = !!this.value.trim() && !findTeacher(this.value); who(); wait = setTimeout(lookup, 450); });
  $('#sign').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('#sign .btn.main'), er = $('#serr'); if (btn.disabled) return;
    er.textContent = ''; btn.disabled = true; btn.textContent = 'Saving…';
    function stop(msg) { if (me !== turn || !$('#sign')) return; btn.disabled = false; btn.textContent = 'Submit attendance'; er.textContent = msg; }
    limit(lookup(), 20000).then(function () {
      if (me !== turn) return;
      var t = findTeacher($('#tid').value);
      if (!t) { stop(!$('#tid').value.trim() ? 'Enter your Teacher ID.' : view.fail ? 'No internet connection. Try again.' : 'No teacher has this ID. Check the number on your timetable.'); $('#tid').focus(); return; }
      var m = moment(), p = assign(t.id, cls, m), r = { t: t.id, name: t.name, cls: cls, relief: $('#rel').checked };
      return limit(SIGN.sign([m.date, t.id, slug(cls), p].join('_'), r), 20000).then(function () {
        if (me !== turn) return;
        $('.sheet').innerHTML = '<div class="after"><b>' + esc(cls) + ' today</b><div class="strip" id="strip" role="list" aria-label="Periods signed today"></div>' + BLEG + '</div><div class="done" role="status" tabindex="-1"><div class="tick">' + icon('check') + '</div><h2>Your Attendance Recorded Successfully</h2><p><b>' + esc(t.name) + '</b><br>' + esc(cls) + ' · Period ' + p + ' · ' + t12(m.min) + ' · ' + DAY[m.d] + (r.relief ? '<br>Relief Work' : '') + '</p><button class="btn" data-act="again">Sign another teacher</button></div>';
        strip(); tick = function () { poll(); if (moment().min !== lastMin) { lastMin = moment().min; strip(); } };
        $('.done').focus();
        mark({ t: t.id, cls: cls, relief: r.relief, date: m.date, d: m.d, min: m.min, p: p });
      }, function (x) {
        console.error(x);
        stop(/permission|PERMISSION/.test(x.code + x.message) ? 'Not saved. You may have already signed ' + cls + ', Period ' + p + '. If not, check that the date and time on this phone are correct.' : 'Not saved. Check your internet connection and try again.');
      });
    }).catch(function (x) { console.error(x); stop('Not saved. Check your internet connection and try again.'); });
  });
  var lastMin = -1;
  tick = function () {
    var m = moment(), p = periodAt(m.d, m.min);
    $('#clk').innerHTML = DAY[m.d] + ' · ' + pad(m.at.getHours() % 12 || 12) + ':' + pad(m.at.getMinutes()) + ':' + pad(m.at.getSeconds()) + (m.at.getHours() < 12 ? ' AM' : ' PM');
    poll();
    if (m.min === lastMin) return; lastMin = m.min;
    $('#per').textContent = 'Period ' + p;
    strip();
    who();
  };
  tick();
}

/* ---------- admin shell ---------- */
function loginPage() {
  document.title = 'Admin login';
  app.innerHTML = shell('<main class="sheet login"><form class="stack" id="login"><h2>Admin login</h2><label class="field"><span>Email</span><input class="in" id="u" type="email" autocomplete="username"></label><label class="field"><span>Password</span><input class="in" id="p" type="password" autocomplete="current-password"></label><p class="err" id="lerr" role="alert"></p><button class="btn main big">Log in</button><button type="button" class="btn" data-act="forgot">Forgot password</button></form></main><p class="foot small"><a href="#/">Back to teacher attendance</a></p>');
  $('#login').addEventListener('submit', function (e) {
    e.preventDefault();
    var b = $('#login .btn.main'), er = $('#lerr'); er.textContent = ''; b.disabled = true;
    DB.login($('#u').value.trim(), $('#p').value).then(function (c) { user = { uid: c.user.uid, email: c.user.email }; route(); }).catch(function (x) {
      console.error(x); b.disabled = false;
      er.textContent = /network/.test(x.code) ? 'No internet connection.' : /too-many/.test(x.code) ? 'Too many tries. Wait a few minutes.' : 'Email or password is wrong.';
    });
  });
}
var MENU = [['records', 'Records', 'Attendance Records'], ['staff', 'Staff', 'Staff Management'], ['heatmap', 'Heatmap', 'Teachers Heatmap'], ['analytics', 'Analytics', 'Analytics'], 0, ['links', '', 'Class Links'], ['timetable', '', 'Upload Timetable'], ['settings', '', 'Settings']];
function adminPage(sec) {
  var item = MENU.filter(function (m) { return m && m[0] === sec; })[0] || MENU[0]; sec = item[0];
  document.title = item[2];
  app.innerHTML = '<div class="admin"><div class="bar"><div class="crest"><img alt="" src="' + LOGO + '"></div><b>Baduriya Central College</b></div><nav class="side" aria-label="Admin"><div class="top"><div class="crest"><img alt="" src="' + LOGO + '"></div><b>Baduriya Central College</b></div>' +
    MENU.map(function (m) { return m ? '<a href="#/admin/' + m[0] + '"' + (m === item ? ' aria-current="page"' : '') + '>' + icon(m[0]) + m[2] + '</a>' : '<hr>'; }).join('') +
    '<button class="out" data-act="logout">' + icon('logout') + 'Log out</button></nav><main class="page" id="main"></main><nav class="tabs" aria-label="Main sections">' + MENU.slice(0, 4).map(function (m) { return '<a href="#/admin/' + m[0] + '"' + (m === item ? ' aria-current="page"' : '') + '>' + icon(m[0]) + m[1] + '</a>'; }).join('') + '<button data-act="menu"' + (MENU.indexOf(item) > 3 ? ' aria-current="true"' : '') + '>' + icon('more') + 'More</button></nav></div>';
  view = { sec: sec }; PAGES[sec]($('#main'));
}
function head(t, right) { return '<div class="head"><h1>' + t + '</h1><div class="row">' + (right || '') + '</div></div>'; }
function chip(k, txt) { return '<span class="chip"><i class="dot ' + k + '"></i>' + (txt || LABEL[k]) + '</span>'; }
var PAGES = {};

/* 1. records */
PAGES.records = function (el) {
  el.innerHTML = head('Attendance Records', '<button class="btn" data-act="csvrec">Export to CSV</button>') + '<div class="tiles" id="today"></div>' +
    '<div class="tools"><label class="field"><span>Search</span><input class="in" id="fq" type="search" placeholder="Teacher name or ID"></label><label class="field"><span>Date</span><input class="in" id="fd" type="date"></label><label class="field"><span>Grade</span>' + classSelect('fg', '', 'All grades') + '</label><label class="field"><span>Period</span><select class="in" id="fp"><option value="">All periods</option>' +
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (p) { return '<option value="' + p + '">Period ' + p + '</option>'; }).join('') + '</select></label><button class="btn" data-act="clearf">Clear filters</button></div><p class="muted" id="cnt" aria-live="polite"></p><div class="tablebox" id="tb"></div>';
  view.max = 100; view.draw = drawRecords;
  ['fq', 'fd', 'fg', 'fp'].forEach(function (i) { $('#' + i).addEventListener('input', function () { view.max = 100; drawRecords(); }); });
  drawRecords();
  var last = moment().min; tick = function () { var n = moment().min; if (n !== last) { last = n; drawToday(); } };
};
function drawToday() {
  var m = moment(), T = table(m.date), n = { ontime: 0, late: 0, absent: 0, relief: 0 }, all = records.filter(function (r) { return r.date === m.date; }).length;
  staff.forEach(function (t) { (T.lessons[t.id] || []).forEach(function (L) { if (L.d === m.d) { var k = lessonState(m.date, t.id, L).k; if (k in n) n[k]++; } }); });
  $('#today').innerHTML = '<div class="tile lead"><span class="small">Signed today</span><b>' + all + '</b><span class="small muted">' + DAY[m.d] + ', ' + nice(m.date) + '</span></div>' + ['ontime', 'late', 'absent', 'relief'].map(function (k) { return '<div class="tile">' + chip(k) + '<b>' + n[k] + '</b><span class="small muted">lessons today</span></div>'; }).join('');
}
function filtered() {
  var q = $('#fq').value.trim().toLowerCase(), d = $('#fd').value, g = $('#fg').value, p = $('#fp').value;
  var from = addDays(moment().date, -6);
  return records.filter(function (r) { return (d || r.date >= from) && (!q || (r.name + ' ' + r.t).toLowerCase().indexOf(q) >= 0) && (!d || r.date === d) && (!g || r.cls === g) && (p === '' || r.p === +p); }).reverse();
}
function drawRecords() {
  var fd = $('#fd').value, busy = need(fd || addDays(moment().date, -6), fd || moment().date);
  drawToday();
  var L = filtered(); $('#cnt').textContent = (busy ? 'Loading… ' : '') + plural(L.length, 'record') + (fd ? '' : ' in the last 7 days. Choose a date to see older records.');
  $('#tb').innerHTML = !L.length ? '<p class="empty">' + (records.length ? 'No records match these filters.' : 'No attendance in these dates. Records appear here as soon as a teacher signs in from a class link.') + '</p>' :
    '<table class="t fold"><thead><tr><th>Teacher</th><th>Grade</th><th>Time</th><th>Period</th><th>Day</th><th>Status</th><th>Action</th></tr></thead><tbody>' + L.slice(0, view.max).map(function (r) {
      return '<tr><td data-l="Teacher" class="full"><b>' + esc(r.name) + '</b> <span class="muted">' + esc(r.t) + '</span></td><td data-l="Grade">' + esc(r.cls) + '</td><td data-l="Time">' + t12(r.min) + '</td><td data-l="Period">Period ' + r.p + '</td><td data-l="Day">' + DAY[r.d] + '<br><span class="small muted">' + nice(r.date) + '</span></td><td data-l="Status">' + chip(recordState(r)) + '</td><td data-l="Action"><button class="icon" data-act="delrec" data-id="' + esc(r.id) + '" aria-label="Delete record for ' + esc(r.name) + '">' + icon('trash') + '</button></td></tr>';
    }).join('') + '</tbody></table>' + (L.length > view.max ? '<p class="empty"><button class="btn" data-act="more">Show more</button></p>' : '');
}

/* 2. staff */
PAGES.staff = function (el) {
  el.innerHTML = head('Staff Management', '<button class="btn main" data-act="addt">Add teacher</button>') + '<div class="tools"><label class="field"><span>Search</span><input class="in" id="sq" type="search" placeholder="Name or ID"></label></div><p class="muted" id="cnt" aria-live="polite"></p><div class="tablebox" id="tb"></div>';
  view.draw = drawStaff; $('#sq').addEventListener('input', drawStaff); drawStaff();
};
function drawStaff() {
  var q = $('#sq').value.trim().toLowerCase(), T = table(moment().date);
  var L = staff.filter(function (t) { return (t.name + ' ' + t.id).toLowerCase().indexOf(q) >= 0; }).sort(idSort);
  $('#cnt').textContent = plural(L.length, 'teacher');
  $('#tb').innerHTML = L.length ? '<table class="t fold"><thead><tr><th>Teacher ID</th><th>Teacher Name</th><th>In-charge class</th><th>Lessons a week</th><th>Actions</th></tr></thead><tbody>' + L.map(function (t) {
    return '<tr><td data-l="Teacher ID"><span class="oval">' + esc(t.id) + '</span></td><td data-l="Teacher Name"><b>' + esc(t.name) + '</b></td><td data-l="In-charge class">' + (esc(t.inCharge) || '–') + '</td><td data-l="Lessons a week">' + (T.lessons[t.id] || []).length + '</td><td class="full"><div class="acts"><button class="btn sm" data-act="viewt" data-id="' + esc(t.id) + '">Timetable</button><button class="btn sm" data-act="editt" data-id="' + esc(t.id) + '">Edit</button><button class="btn sm" data-act="delt" data-id="' + esc(t.id) + '">Delete</button></div></td></tr>';
  }).join('') + '</tbody></table>' : '<p class="empty">No teacher matches this search.</p>';
}
function nextId() { return String(Math.max.apply(null, [0].concat(staff.concat(records.map(function (r) { return { id: r.t }; })).concat(tables.reduce(function (o, T) { return o.concat(Object.keys(T.lessons).map(function (k) { return { id: k }; })); }, [])).map(function (t) { return /^\d+$/.test(t.id) ? +t.id : 0; }))) + 1).padStart(2, '0'); }
function dialog(title, body, wide) {
  var d = $('#dlg'); d.className = wide ? 'wide' : '';
  d.innerHTML = '<div class="dlg"><header><h2>' + title + '</h2><button class="icon" data-act="close" aria-label="Close">' + icon('close') + '</button></header>' + body + '</div>';
  if (!d.open) d.showModal(); return d;
}
function confirmBox(title, text, yes, fn) {
  dialog(title, '<p>' + text + '</p><div class="row end"><button class="btn" data-act="close">Cancel</button><button class="btn main" id="yes">' + yes + '</button></div>');
  $('#yes').onclick = function () { $('#dlg').close(); fn(); };
}
function staffForm(t) {
  dialog(t ? 'Edit teacher' : 'Add teacher', '<form class="stack" id="sf"><label class="field"><span>Teacher ID</span><input class="in" readonly value="' + esc(t ? t.id : nextId()) + '"></label><label class="field"><span>Teacher name</span><input class="in" id="sn" maxlength="60" value="' + esc(t ? t.name : '') + '"></label><p class="err" id="sferr" role="alert"></p><div class="row end"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn main">Save teacher</button></div></form>');
  $('#sn').focus();
  $('#sf').onsubmit = function (e) {
    e.preventDefault();
    var n = $('#sn').value.trim().replace(/\s+/g, ' '), key = function (s) { return s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); };
    if (!key(n)) { $('#sferr').textContent = 'Enter the teacher name.'; return; }
    var same = staff.filter(function (x) { return x !== t && key(x.name) === key(n); })[0];
    if (same) { $('#sferr').textContent = 'This teacher is already on the list with ID ' + same.id + '.'; return; }
    if (t) t.name = n; else staff.push({ id: nextId(), name: n, inCharge: '', src: 'manual' });
    save('staff', staff); index(); $('#dlg').close(); view.draw(); toast(t ? 'Teacher updated' : 'Teacher added');
  };
}
function showTimetable(t) {
  var T = table(moment().date), h = '<table class="tt"><thead><tr><th></th>' + cfg.bell.map(function (b, i) { return '<th>' + (i + 1) + '<br><span class="muted">' + t12(b[0]).slice(0, 5) + '</span></th>'; }).join('') + '</tr></thead><tbody>';
  [1, 2, 3, 4, 5].forEach(function (d) { h += '<tr><th>' + DAY[d].slice(0, 3) + '</th>' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (p) { return '<td>' + (T.ix.t[t.id + '|' + d + '|' + p] || []).map(function (L) { return '<b>' + esc(L.l) + '</b><br>' + esc(L.s); }).join('<hr>') + '</td>'; }).join('') + '</tr>'; });
  dialog(esc(t.name) + ' <span class="oval">' + esc(t.id) + '</span>', (T.lessons[t.id] || []).length ? '<div style="overflow:auto">' + h + '</tbody></table></div>' : '<p>This teacher has no class lessons in the timetable.</p>', true);
}

/* 3. heatmap */
PAGES.heatmap = function (el) {
  var m = moment();
  el.innerHTML = head('Teachers Heatmap', '<p id="live" class="muted" aria-live="off"></p>') + '<div class="tools"><label class="field"><span>Date</span><input class="in" type="date" id="hd" value="' + m.date + '"></label><label class="field"><span>Grade</span><select class="in" id="hg"><option value="">All grades</option>' + [6, 7, 8, 9, 10, 11, 12, 13].map(function (g) { return '<option value="' + g + '">Grade ' + g + '</option>'; }).join('') + '</select></label><label class="check"><input type="checkbox" id="hoff"><span>No school on this day</span></label></div>' +
    '<div class="legend">' + chip('ontime') + chip('late') + chip('absent') + chip('relief') + chip('wait') + chip('next') + '</div><div class="heat" id="heat"></div>';
  $('#hd').addEventListener('change', function () { if (!this.value) this.value = moment().date; drawHeat(); }); $('#hg').addEventListener('change', drawHeat);
  $('#hoff').addEventListener('change', function () { var d = $('#hd').value; cfg.off = cfg.off.filter(function (x) { return x !== d; }); if (this.checked) cfg.off.push(d); save('cfg', cfg); drawHeat(); });
  view.draw = drawHeat; drawHeat();
  var last = m.date + m.min;
  tick = function () { var n = moment(), k = n.date + n.min; if (k !== last) { last = k; drawHeat(); } };
};
function drawHeat() {
  var date = $('#hd').value, d = fromIso(date).getDay(), g = $('#hg').value, m = moment(), cur = date === m.date ? periodAt(d, m.min) : 0, b = bell(d);
  var busy = need(date, date);
  $('#hoff').checked = cfg.off.indexOf(date) >= 0;
  $('#live').textContent = busy ? 'Loading…' : date === m.date ? 'Now: ' + DAY[m.d] + ' ' + t12(m.min) + ', ' + (cur ? 'Period ' + cur : 'outside school hours') : DAY[d] + ' ' + nice(date);
  var box = $('#heat'), sx = box.scrollLeft, sy = box.scrollTop;
  box.innerHTML = '<table><thead><tr><th scope="col">Class</th>' + b.map(function (x, i) { return '<th scope="col" class="' + (i + 1 === cur ? 'on' : '') + '">Period ' + (i + 1) + '<br>' + (i + 1 === cur ? 'Now' : t12(cfg.bell[i][0]).slice(0, 5)) + '</th>'; }).join('') + '</tr></thead><tbody>' +
    CLASSES.filter(function (c) { return !g || parseInt(c, 10) === +g; }).map(function (c) {
      return '<tr><th scope="row">' + esc(c) + '</th>' + b.map(function (x, i) {
        var s = cellState(date, d, i + 1, c), on = i + 1 === cur ? ' class="on"' : '';
        if (!s.k) return '<td' + on + '><span class="free"></span></td>';
        var n = s.due.length, names = s.due.map(function (q) { return q.L.s; }).filter(function (v, j, a) { return v && a.indexOf(v) === j; });
        var txt = n > 1 ? (s.k === 'next' || s.k === 'off' ? n + ' lessons' : s.signed + '/' + n) : names[0] || '';
        return '<td' + on + '><button class="cell ' + s.k + '" data-act="cell" data-c="' + esc(c) + '" data-p="' + (i + 1) + '" aria-label="' + esc(c + ', period ' + (i + 1) + ': ' + LABEL[s.k]) + '" title="' + esc(LABEL[s.k] + (names.length ? ' · ' + names.join(', ') : '')) + '">' + (MARK[s.k] ? '<span aria-hidden="true">' + MARK[s.k] + '</span>' : '') + esc(txt) + '</button></td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody></table>';
  box.scrollLeft = sx; box.scrollTop = sy;
}
function showCell(c, p) {
  var date = $('#hd').value, d = fromIso(date).getDay(), s = cellState(date, d, p, c);
  dialog(esc(c) + ', Period ' + p, '<div class="tablebox"><table class="t"><thead><tr><th>Teacher</th><th>Subject</th><th>Status</th></tr></thead><tbody>' + s.due.map(function (x) {
    var r = x.s.r, note = x.s.k === 'relief' ? 'Covered by ' + esc(r.name) + ', ' + t12(r.min) : x.s.carry ? 'Signed in the period before' : r ? t12(r.min) : '';
    return '<tr><td><b>' + esc(ix.t[x.t].name) + '</b> <span class="muted">' + esc(x.t) + '</span></td><td>' + esc(x.L.s) + '</td><td>' + chip(x.s.k) + (note ? '<br><span class="small muted">' + note + '</span>' : '') + '</td></tr>';
  }).concat(s.extra.map(function (r) { return '<tr><td><b>' + esc(r.name) + '</b> <span class="muted">' + esc(r.t) + '</span></td><td class="muted">Not on timetable</td><td>' + chip(recordState(r)) + '<br><span class="small muted">' + t12(r.min) + '</span></td></tr>'; })).join('') + '</tbody></table></div>');
}

/* 4. analytics */
PAGES.analytics = function (el) {
  view.mode = 'day';
  el.innerHTML = head('Analytics', '<button class="btn" data-act="csvan">Export to CSV</button>') + '<div class="tools"><div class="seg" role="group" aria-label="Report">' + [['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']].map(function (m) { return '<button data-act="mode" data-m="' + m[0] + '">' + m[1] + '</button>'; }).join('') + '</div><label class="field"><span>Date</span><input class="in" type="date" id="ad" value="' + moment().date + '"></label><label class="field"><span>Teacher</span><select class="in" id="at"><option value="">All teachers</option>' + staff.slice().sort(idSort).map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.id + ' – ' + t.name) + '</option>'; }).join('') + '</select></label></div><p class="muted" id="rng"></p><div class="stack" id="an"></div>';
  $('#ad').addEventListener('change', function () { if (!this.value) this.value = moment().date; drawAn(); }); $('#at').addEventListener('change', drawAn);
  view.draw = drawAn; drawAn();
};
function range() {
  var s = $('#ad').value, d = fromIso(s);
  if (view.mode === 'day') return [s, s];
  if (view.mode === 'week') { var a = addDays(s, -((d.getDay() + 6) % 7)); return [a, addDays(a, 6)]; }
  return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
}
function report() {
  var R = range(), only = $('#at').value, m = moment(), out = {}, rows = [];
  staff.forEach(function (t) { if (!only || t.id === only) out[t.id] = { t: t, due: 0, ontime: 0, late: 0, absent: 0, relief: 0, early: 0, sum: 0, n: 0, did: 0 }; });
  for (var date = R[0]; date <= R[1] && date <= m.date; date = addDays(date, 1)) {
    var T = table(date), d = fromIso(date).getDay();
    Object.keys(out).forEach(function (id) {
      var o = out[id];
      (T.lessons[id] || []).forEach(function (L) {
        if (L.d !== d) return;
        var s = lessonState(date, id, L);
        if (only) rows.push({ date: date, L: L, s: s });
        if (!o.hasOwnProperty(s.k)) return;
        o.due++; o[s.k]++;
        if (s.off != null) { o.sum += s.off; o.n++; if (s.off <= 0) o.early++; }
      });
      o.did += (ix.td[date + '|' + id] || []).filter(function (r) { return r.relief; }).length;
    });
  }
  var list = Object.keys(out).map(function (k) { var o = out[k]; o.score = o.due ? Math.round(100 * (o.ontime + o.late * 0.5) / o.due) : null; return o; });
  rows.sort(function (a, b) { return a.date === b.date ? a.L.p - b.L.p : a.date < b.date ? -1 : 1; });
  return { R: R, list: list, rows: rows, only: only };
}
function drawAn() {
  document.querySelectorAll('.seg button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.m === view.mode); });
  var g = range(), busy = need(g[0], g[1]);
  if (busy) { $('#rng').textContent = 'Loading…'; $('#an').innerHTML = ''; return; }
  var A = report(), sum = { due: 0, ontime: 0, late: 0, absent: 0, relief: 0 }, act = A.list.filter(function (o) { return o.due || o.did; });
  act.forEach(function (o) { Object.keys(sum).forEach(function (k) { sum[k] += o[k]; }); });
  $('#rng').textContent = A.R[0] === A.R[1] ? DAY[fromIso(A.R[0]).getDay()] + ', ' + nice(A.R[0]) : nice(A.R[0]) + ' to ' + nice(A.R[1]);
  if (!act.length) { $('#an').innerHTML = '<div class="tablebox"><p class="empty">Nothing to report for these dates yet. Lessons are counted after they end, from ' + nice(cfg.start) + '.</p></div>'; return; }
  function pc(n) { return sum.due ? Math.round(100 * n / sum.due) + '%' : '–'; }
  function tile(k, l) { return '<div class="tile">' + chip(k, l) + '<b>' + pc(sum[k]) + '</b><span class="small muted">' + sum[k] + ' of ' + sum.due + ' lessons</span></div>'; }
  var h = '<div class="tiles">' + tile('ontime', 'On time') + tile('late', 'Late') + tile('absent', 'Absent') + tile('relief', 'Absent, relief sent') + '</div>';
  if (!A.only) {
    var fair = act.filter(function (o) { return o.due >= 3; });
    var top = function (f, val, txt, none) { var l = f.slice(0, 5); return l.length ? '<ol class="rank">' + l.map(function (o) { return '<li><span>' + esc(o.t.name) + '</span><span>' + val(o) + '</span></li>'; }).join('') + '</ol>' : '<p class="muted">' + none + '</p>'; };
    var by = function (f) { return function (a, b) { return f(b) - f(a) || b.due - a.due; }; };
    var worst = fair.filter(function (o) { return o.score < 100; }).sort(function (a, b) { return a.score - b.score || b.due - a.due; });
    h += '<div class="cards"><section class="card"><h2>Who is often late?</h2>' + top(act.filter(function (o) { return o.late; }).sort(by(function (o) { return o.late; })), function (o) { return o.late + ' late'; }, '', 'No late entries.') +
      '</section><section class="card"><h2>Who attends early?</h2>' + top(act.filter(function (o) { return o.early; }).sort(by(function (o) { return o.early; })), function (o) { return o.early + ' early'; }, '', 'Nobody signed before the bell.') +
      '</section><section class="card"><h2>Best performing</h2>' + top(fair.filter(function (o) { return o.score > 0; }).sort(by(function (o) { return o.score; })), function (o) { return o.score + '%'; }, '', 'Needs at least 3 lessons for a teacher.') +
      '</section><section class="card"><h2>Lowest performing</h2>' + top(worst, function (o) { return o.score + '%'; }, '', 'Nobody is below 100%.') + '</section></div>';
  }
  h += '<div class="tablebox"><table class="t"><thead><tr><th>Teacher</th><th>Attendance</th><th class="n">Lessons</th><th class="n">On time</th><th class="n">Late</th><th class="n">Absent</th><th class="n">Relief sent</th><th class="n">Relief done</th><th class="n">Score</th></tr></thead><tbody>' +
    act.sort(function (a, b) { return idSort(a.t, b.t); }).map(function (o) {
      return '<tr><td><b>' + esc(o.t.name) + '</b> <span class="muted">' + esc(o.t.id) + '</span></td><td><div class="sb" role="img" aria-label="' + o.ontime + ' on time, ' + o.late + ' late, ' + o.absent + ' absent, ' + o.relief + ' covered by relief" title="On time ' + o.ontime + ' · Late ' + o.late + ' · Absent ' + o.absent + ' · Relief sent ' + o.relief + '">' + ['ontime', 'late', 'absent', 'relief'].map(function (k) { return o[k] ? '<i class="' + k + '" style="flex:' + o[k] + '"></i>' : ''; }).join('') + '</div></td>' + [o.due, o.ontime, o.late, o.absent, o.relief, o.did].map(function (v) { return '<td class="n">' + v + '</td>'; }).join('') + '<td class="n"><b>' + (o.score == null ? '–' : o.score + '%') + '</b></td></tr>';
    }).join('') + '</tbody></table></div><p class="small muted">Score: an on-time lesson counts 1, a late lesson counts ½, an absence counts 0. Late means more than ' + cfg.grace + ' minutes after the bell.</p>';
  if (A.only) h += '<div class="tablebox"><table class="t"><thead><tr><th>Date</th><th>Period</th><th>Class</th><th>Subject</th><th>Signed</th><th>Status</th></tr></thead><tbody>' + A.rows.map(function (x) { return '<tr><td>' + nice(x.date) + '</td><td>' + x.L.p + '</td><td>' + esc(x.L.l) + '</td><td>' + esc(x.L.s) + '</td><td>' + signedAt(x.s) + '</td><td>' + chip(x.s.k) + '</td></tr>'; }).join('') + '</tbody></table></div>';
  $('#an').innerHTML = h;
}
function signedAt(s) { return s.k === 'relief' ? 'By ' + esc(s.r.name) : s.r ? t12(s.r.min) : '–'; }
function exportAn() {
  var g = range(); if (need(g[0], g[1])) { toast('Still loading. Try again in a moment.'); return; }
  var A = report(), rows;
  if (A.only) rows = [['Teacher ID', 'Teacher', 'Date', 'Period', 'Class', 'Subject', 'Signed', 'Status']].concat(A.rows.map(function (x) { return [A.only, ix.t[A.only].name, x.date, x.L.p, x.L.l, x.L.s, x.s.k === 'relief' ? 'By ' + x.s.r.name : x.s.r ? t12(x.s.r.min) : '', LABEL[x.s.k]]; }));
  else rows = [['Teacher ID', 'Teacher', 'Lessons', 'On time', 'Late', 'Absent', 'Relief sent', 'Relief done', 'Signed before bell', 'Score %']].concat(A.list.filter(function (o) { return o.due || o.did; }).map(function (o) { return [o.t.id, o.t.name, o.due, o.ontime, o.late, o.absent, o.relief, o.did, o.early, o.score]; }));
  csv('attendance-report-' + A.R[0] + '-to-' + A.R[1] + '.csv', rows);
}

/* links */
function link(c) { return location.origin + location.pathname.replace(/index\.html$/, '') + '#/attendance/' + slug(c); }
PAGES.links = function (el) {
  el.innerHTML = head('Class Links', '<button class="btn main" data-act="addc">Add class</button>') + '<div class="tools"><label class="field"><span>Class</span>' + classSelect('lc', CLASSES.indexOf('13 Com (E)') >= 0 ? '13 Com (E)' : CLASSES[0]) + '</label></div><div class="linkbox"><code id="lk"></code><button class="btn main" data-act="copy">Copy Link</button><a class="btn" id="lt" target="_blank">Open page</a></div><p class="small muted">Share each link with the teachers of that class.</p><h2>All classes (' + CLASSES.length + ')</h2><div class="links">' +
    CLASSES.map(function (c) { return '<div><b>' + esc(c) + '</b><button class="btn sm" data-act="copy" data-c="' + esc(c) + '" aria-label="Copy link for ' + esc(c) + '">Copy</button><button class="icon" data-act="delc" data-c="' + esc(c) + '" aria-label="Delete class ' + esc(c) + '" title="Delete class">' + icon('trash') + '</button></div>'; }).join('') + '</div>';
  function up() { var c = $('#lc').value || CLASSES[0]; $('#lk').textContent = link(c); $('#lt').href = '#/attendance/' + slug(c); }
  $('#lc').addEventListener('change', up); up();
};

function className(g, n) {
  n = n.trim().replace(/\s+/g, ' ').replace(new RegExp('^(grade )?' + g + '(?!\\d)\\s*', 'i'), '');
  n = n.replace(/\s*\(\s*([a-z]{1,2})\s*\)/ig, function (m, x) { return ' (' + x.toUpperCase() + ')'; }).replace(/^[a-z]/, function (x) { return x.toUpperCase(); });
  return n && (g < 12 && n.length === 1 ? g + n : g + ' ' + n);
}
function classForm() {
  dialog('Add class', '<form class="stack" id="cf"><label class="field"><span>Grade</span><select class="in" id="cg">' + [6, 7, 8, 9, 10, 11, 12, 13].map(function (g) { return '<option value="' + g + '">Grade ' + g + '</option>'; }).join('') + '</select></label><label class="field"><span>Class name</span><input class="in" id="cn" maxlength="24" autocomplete="off" placeholder="Example: G or Arts (C)"></label><p class="muted" id="cprev" aria-live="polite"></p><p class="err" id="cerr" role="alert"></p><div class="row end"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn main">Save class</button></div></form>');
  function prev() { var c = className(+$('#cg').value, $('#cn').value); $('#cerr').textContent = ''; $('#cprev').textContent = c ? 'New class: ' + c : ''; }
  $('#cg').onchange = prev; $('#cn').oninput = prev; $('#cn').focus();
  $('#cf').onsubmit = function (e) {
    e.preventDefault();
    var g = +$('#cg').value, c = className(g, $('#cn').value);
    if (!c || !/[a-z0-9]/i.test(c.slice(String(g).length))) { $('#cerr').textContent = 'Enter the class name in English letters or numbers.'; return; }
    CLASSES = load('classes') || CLASSES;
    var same = CLASSES.filter(function (x) { return slug(x).replace(/-/g, '') === slug(c).replace(/-/g, ''); })[0];
    if (same) { $('#cerr').textContent = same + ' is already on the list.'; return; }
    // Same spelling as the timetable, so the lessons link up again.
    c = ALL_CLASSES.filter(function (x) { return slug(x) === slug(c); })[0] || c;
    var rank = function (x) { var i = ALL_CLASSES.indexOf(x); return i < 0 ? 999 : i; };
    CLASSES.push(c);
    CLASSES.sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10) || rank(a) - rank(b) || a.localeCompare(b, 'en', { numeric: true }); });
    var ok = save('classes', CLASSES); $('#dlg').close(); route(); $('#lc').value = c; $('#lc').dispatchEvent(new Event('change')); if (ok) toast(c + ' added');
  };
}
function deleteClass(c) {
  if (CLASSES.length < 2) { toast('Keep at least one class'); return; }
  var n = records.filter(function (r) { return r.cls === c; }).length, T = table(moment().date), k = 0;
  Object.keys(T.lessons).forEach(function (id) { T.lessons[id].forEach(function (L) { if (L.c.indexOf(c) >= 0) k++; }); });
  confirmBox('Delete class ' + esc(c) + '?', 'Its attendance link will stop working and it will leave the heatmap.' + (k ? ' The timetable has ' + plural(k, 'lesson') + ' a week for this class.' : '') + (n ? ' Its ' + plural(n, 'attendance record') + ' will stay.' : '') + ' You can add the class again later.', 'Delete class', function () {
    CLASSES = (load('classes') || CLASSES).filter(function (x) { return x !== c; });
    var ok = save('classes', CLASSES), y = window.scrollY; route(); window.scrollTo(0, y); if (ok) toast(c + ' deleted');
  });
}

/* timetable upload */
PAGES.timetable = function (el) {
  var T = table(moment().date), n = Object.keys(T.lessons).reduce(function (a, k) { return a + T.lessons[k].length; }, 0);
  el.innerHTML = head('Upload Timetable') + (T.file ? '<p>In use now: <b>' + esc(T.file) + '</b>, ' + plural(Object.keys(T.lessons).length, 'teacher') + ', ' + n + ' lessons a week' + (T.from > '0001' ? ', from ' + nice(T.from) : '') + '.</p>' : '<p>No timetable yet. Upload your teacher timetable PDF to add all teachers and lessons.</p>') + '<div class="drop" id="drop">' + icon('timetable') + '<h2>Teacher timetable PDF</h2><p>Drop the teacher timetable PDF here. Teacher IDs, names and lessons update by themselves.</p><label class="btn main" for="pdf" tabindex="0" id="pick">Choose PDF</label><input type="file" id="pdf" accept="application/pdf,.pdf" hidden><div id="prog" aria-live="polite"></div></div><div id="res"></div>';
  var D = $('#drop');
  $('#pick').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#pdf').click(); } });
  $('#pdf').addEventListener('change', function () { if (this.files[0]) upload(this.files[0]); this.value = ''; });
  ['dragenter', 'dragover'].forEach(function (v) { D.addEventListener(v, function (e) { e.preventDefault(); D.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (v) { D.addEventListener(v, function (e) { e.preventDefault(); D.classList.remove('over'); }); });
  D.addEventListener('drop', function (e) { if (e.dataTransfer.files[0]) upload(e.dataTransfer.files[0]); });
  if (load('undo')) $('#res').innerHTML = undoBtn();
};
function undoBtn() { return '<p style="margin-top:12px"><button class="btn" data-act="undo">Undo last upload</button></p>'; }
function script(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); }); }
function pdfLib() { return window.pdfjsLib ? Promise.resolve(window.pdfjsLib) : script('assets/pdf.worker.min.js').then(function () { return script('assets/pdf.min.js'); }).then(function () { return window.pdfjsLib; }); }
var busy = false;
async function upload(file) {
  if (busy) return; busy = true;
  var P = $('#prog'), res = $('#res'); res.innerHTML = '';
  P.innerHTML = '<p>Reading ' + esc(file.name) + '…</p><progress max="1" value="0"></progress>';
  try {
    var buf = new Uint8Array(await file.arrayBuffer());
    var out = await TimetableReader.readPdf(await pdfLib(), buf, function (i, n) { var g = $('#prog progress'); if (g) g.value = i / n; });
    var seen = {}, dup = [], good = [], bad = 0;
    out.teachers.forEach(function (t) { if (!t.id || !t.name) { bad++; return; } if (seen[t.id]) { dup.push(t.id); return; } seen[t.id] = t; good.push(t); });
    var lessons = good.reduce(function (a, t) { return a + t.lessons.length; }, 0);
    if (!good.length || !lessons) throw new Error('nothing');
    if (dup.length || bad) throw new Error('ids:' + (dup.length ? 'Two teachers share the ID ' + dup.join(', ') + '. ' : '') + (bad ? plural(bad, 'timetable') + ' has no readable ID or name. ' : ''));
    staff = load('staff') || staff; tables = load('tables') || tables; index();
    var old = ix.t, was = table(moment().date).lessons;
    save('undo', { staff: staff, tables: tables });
    var added = [], renamed = [], changed = 0, removed = staff.filter(function (t) { return t.src === 'pdf' && !seen[t.id]; });
    good.forEach(function (t) {
      if (!old[t.id]) added.push(t.id + ' ' + t.name); else if (old[t.id].name !== t.name) renamed.push(t.id + ' ' + old[t.id].name + ' → ' + t.name);
      if (JSON.stringify(was[t.id] || []) !== JSON.stringify(t.lessons)) changed++;
    });
    var manual = staff.filter(function (t) { return t.src === 'manual' && !seen[t.id]; });
    staff = good.map(function (t) { return { id: t.id, name: t.name, inCharge: t.inCharge, src: 'pdf' }; }).concat(manual);
    var today = moment().date;
    tables = tables.filter(function (x) { return x.from < today; }); tables.push({ from: today, file: file.name, lessons: pack(good) });
    index();
    if ($('#prog')) $('#prog').innerHTML = '<p>Saving to the database…</p>';
    var ok = await flush();
    if (view.sec !== 'timetable' || !$('#res')) return;
    PAGES.timetable($('#main'));
    var line = function (t, l) { return l.length ? '<p><b>' + t + ':</b> ' + l.map(esc).join(', ') + '</p>' : ''; };
    $('#res').innerHTML = '<section class="card" role="status"><h2>' + (ok ? 'Timetable updated' : 'Timetable read, but not saved') + '</h2><p>' + plural(good.length, 'teacher') + ' and ' + lessons + ' lessons read from ' + plural(out.pages, 'page') + '. ' + (changed ? plural(changed, 'teacher timetable') + ' changed.' : 'No lessons changed.') + '</p>' + line('New teachers', added) + line('Renamed', renamed) + line('Removed, not in this PDF', removed.map(function (t) { return t.id + ' ' + t.name; })) + '<p class="small muted">Attendance before today still uses the earlier timetable.</p></section>' + undoBtn();
  } catch (e) {
    console.error(e);
    if ($('#prog')) $('#prog').innerHTML = '<p class="err">' + (String(e.message).indexOf('ids:') === 0 ? esc(e.message.slice(4)) + 'Fix this in the timetable and upload again. Nothing was changed.' : 'No teacher timetables were found in this file. Upload the teacher timetable PDF printed from aSc Timetables. Nothing was changed.') + '</p>';
  } finally { busy = false; }
}

/* settings */
PAGES.settings = function (el) {
  el.innerHTML = head('Settings') + '<form class="stack" id="set"><section class="card"><h2>Period times</h2><p class="small muted">Friday uses Periods 1 to 5. Your printed timetable shows slightly different times for Periods 1, 2 and 7.</p><div class="times" id="bt"></div><div class="row"><button type="button" class="btn sm" data-act="bellpdf">Use times from the printed timetable</button><button type="button" class="btn sm" data-act="bellstd">Use standard times</button></div></section>' +
    '<section class="card"><h2>Attendance rules</h2><div class="tools"><label class="field"><span>Late after (minutes)</span><input class="in" type="number" min="0" max="40" id="sg" value="' + cfg.grace + '"></label><label class="field"><span>Early sign-in before bell (minutes)</span><input class="in" type="number" min="0" max="20" id="se" value="' + cfg.early + '"></label><label class="field"><span>Count absences from</span><input class="in" type="date" id="ss" value="' + cfg.start + '"></label></div><label class="check"><input type="checkbox" id="sc"' + (cfg.carry ? ' checked' : '') + '><span>One signature covers back-to-back periods in the same class</span></label></section>' +
    '<p class="err" id="seterr" role="alert"></p><div><button class="btn main">Save settings</button></div></form>';
  fillBell(cfg.bell);
  $('#set').addEventListener('submit', function (e) {
    e.preventDefault();
    var b = [], prev = -1, bad = 0, g = $('#sg').value, y = $('#se').value;
    for (var i = 0; i < 9; i++) { var s = $('#bs' + i).value, f = $('#be' + i).value; b.push([s, f]); if (!s || !f || mins(s) < prev || mins(f) <= mins(s)) bad = bad || i + 1; else prev = mins(f); }
    var er = bad ? 'Period ' + bad + ' must start after the period before it and end after it starts.' : g === '' || +g < 0 || y === '' || +y < 0 ? 'Enter 0 or more minutes.' : !$('#ss').value ? 'Choose the date to count absences from.' : '';
    $('#seterr').textContent = er; if (er) return;
    cfg.bell = b; cfg.grace = +g; cfg.early = +y; cfg.start = $('#ss').value; cfg.carry = $('#sc').checked;
    if (save('cfg', cfg)) toast('Settings saved');
  });
};
function fillBell(b) { $('#bt').innerHTML = b.map(function (x, i) { return '<div><b>P' + (i + 1) + '</b><input class="in" type="time" id="bs' + i + '" value="' + x[0] + '" aria-label="Period ' + (i + 1) + ' start"><span>to</span><input class="in" type="time" id="be' + i + '" value="' + x[1] + '" aria-label="Period ' + (i + 1) + ' end"></div>'; }).join(''); }
/* ---------- actions ---------- */
function rec(id) { return records.filter(function (r) { return r.id === id; })[0]; }
var ACT = {
  goclass: function () { var v = $('#hc').value; if (v) location.hash = '#/attendance/' + slug(v); else { $('#hc').focus(); toast('Choose a class first'); } },
  again: route,
  logout: function () { admin = false; stopLive(); staff = []; tables = []; records = []; days = {}; DB.logout().then(function () { user = null; if (/^admin/.test(path())) route(); else location.hash = '#/admin'; }); },
  menu: function () { $('.side').classList.add('open'); var s = document.createElement('div'); s.className = 'shade'; s.onclick = function () { s.remove(); $('.side').classList.remove('open'); }; $('.admin').append(s); },
  close: function () { $('#dlg').close(); },
  delrec: function (b) { var r = rec(b.dataset.id); if (!r) return; confirmBox('Delete this record?', esc(r.name) + ', ' + esc(r.cls) + ', Period ' + r.p + ', ' + t12(r.min) + ' on ' + nice(r.date) + '. This cannot be undone.', 'Delete', function () {
    limit(DB.commit([['records/' + r.id, null]].concat(boardWrites(r))), 20000).then(function () { records = records.filter(function (x) { return x.id !== r.id; }); index(); redraw(); toast('Record deleted'); }, function (e) { console.error(e); toast('Not deleted. Check your internet connection.'); });
  }); },
  forgot: function () { var e = $('#u').value.trim(); if (!e) { $('#lerr').textContent = 'Enter your email first.'; $('#u').focus(); return; } DB.reset(e).then(function () { toast('If this email has an account, a reset link is on its way'); }, function (x) { console.error(x); $('#lerr').textContent = 'The reset email could not be sent.'; }); },
  more: function () { view.max += 200; drawRecords(); },
  clearf: function () { ['fq', 'fd', 'fg', 'fp'].forEach(function (i) { $('#' + i).value = ''; }); drawRecords(); },
  csvrec: function () { var L = filtered(); if (!L.length) return toast('There are no records to export'); csv('attendance-records-' + moment().date + '.csv', [['Teacher ID', 'Teacher', 'Grade', 'Date', 'Day', 'Time', 'Period', 'Status', 'Relief Work']].concat(L.map(function (r) { return [r.t, r.name, r.cls, r.date, DAY[r.d], t12(r.min), r.p, LABEL[recordState(r)], r.relief ? 'Yes' : 'No']; }))); },
  addt: function () { staffForm(); },
  addc: classForm,
  delc: function (b) { deleteClass(b.dataset.c); },
  editt: function (b) { staffForm(ix.t[b.dataset.id]); },
  viewt: function (b) { showTimetable(ix.t[b.dataset.id]); },
  delt: function (b) { var t = ix.t[b.dataset.id]; confirmBox('Delete ' + esc(t.name) + '?', 'ID ' + esc(t.id) + ' will no longer be able to sign in. Past attendance records stay.', 'Delete teacher', function () { staff = staff.filter(function (x) { return x !== t; }); save('staff', staff); index(); view.draw(); toast('Teacher deleted'); }); },
  cell: function (b) { showCell(b.dataset.c, +b.dataset.p); },
  mode: function (b) { view.mode = b.dataset.m; drawAn(); },
  csvan: exportAn,
  copy: function (b) { copy(link(b.dataset.c || $('#lc').value || CLASSES[0])); },
  undo: function () { var u = load('undo'); if (!u) return; staff = u.staff; tables = u.tables; delete mem.undo; index(); flush(); route(); toast('Earlier timetable restored'); },
  bellpdf: function () { fillBell(BELL_PDF); toast('Press Save settings to keep these times'); },
  bellstd: function () { fillBell(BELL); toast('Press Save settings to keep these times'); },
};
document.addEventListener('click', function (e) { var b = e.target.closest('[data-act]'); if (b && ACT[b.dataset.act]) ACT[b.dataset.act](b); });
window.addEventListener('hashchange', route);
cfg = defaults(); CLASSES = ALL_CLASSES.slice(); route();
})();
