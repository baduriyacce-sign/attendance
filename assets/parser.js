/* ===== Timetable PDF reader (aSc Timetables "Teacher" print) ===== */
var TimetableReader = (function () {
  'use strict';
  var DAYS = { Mo: 1, Tu: 2, We: 3, Th: 4, Fr: 5, Sa: 6, Su: 0 };

  // Timetable class label -> class name(s) used by the attendance links.
  function mapClass(grade, name, medium, subject) {
    var n = name.toUpperCase(), g = grade + ' ', m = (medium || '').toUpperCase();
    if (/^[A-Z]$/.test(n)) return [grade + n];
    if (n === 'ARTS') return grade === '13' && !m ? [g + 'Arts (A)', g + 'Arts (B)', g + 'Arts (E)'] :
      m ? [g + 'Arts (' + m + ')'] : [g + 'Arts (A)', g + 'Arts (B)'];
    if (n === 'COM') return m ? [g + 'Com (' + m + ')'] : [g + 'Com (T)', g + 'Com (E)'];
    if (n === 'ET' || n === 'E-TECH') return [g + 'E-Tech'];
    if (n === 'BT' || n === 'B-TECH') return [g + 'B-Tech'];
    if (n === 'MATHS') return [g + 'Maths (T)'];
    if (n === 'BIO') return [g + 'Bio (T)'];
    if (n === 'SC' || n === 'SCI') {
      if (m === 'E') return [g + 'Sci mix (E)'];
      if (subject === 'CMa') return [g + 'Maths (T)'];
      if (subject === 'Bio') return [g + 'Bio (T)'];
      return [g + 'Maths (T)', g + 'Bio (T)'];
    }
    return [];
  }

  function readClasses(text, subject) {
    var re = /(\d{1,2})\s*(Arts|Com|Sci|Sc|E-?Tech|B-?Tech|ET|BT|Maths|Bio|[A-Z](?![A-Za-z]))\s*(?:\(\s*([A-Z]{1,2})\s*\))?/g;
    var out = [], labels = [], m;
    while ((m = re.exec(text))) {
      labels.push(m[1] + (/^[A-Z]$/.test(m[2]) ? '' : ' ') + m[2] + (m[3] ? ' (' + m[3] + ')' : ''));
      mapClass(m[1], m[2], m[3], subject).forEach(function (c) { if (out.indexOf(c) < 0) out.push(c); });
    }
    return { classes: out, label: labels.join(' / ') };
  }

  // Turn every text item upright, whatever way the page was printed.
  function upright(items) {
    var votes = {}, best = 0, bestN = -1;
    items.forEach(function (i) {
      var a = Math.round(Math.atan2(i.transform[1], i.transform[0]) * 2 / Math.PI) * 90;
      votes[a] = (votes[a] || 0) + i.str.length;
    });
    Object.keys(votes).forEach(function (a) { if (votes[a] > bestN) { bestN = votes[a]; best = +a; } });
    var r = best * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), out = [];
    items.forEach(function (i) {
      var t = i.transform, str = i.str.trim();
      if (!str || Math.round(Math.atan2(t[1], t[0]) * 2 / Math.PI) * 90 !== best) return;
      var x = t[4] * c + t[5] * s, y = -t[4] * s + t[5] * c;
      out.push({ s: str, x: x, w: i.width, cx: x + i.width / 2, y: y, size: Math.hypot(t[0], t[1]) });
    });
    return out;
  }

  function readPage(items) {
    var it = upright(items), tables = [];
    var rows = it.filter(function (i) { return /^Int-?1$/i.test(i.s); });
    var done = [];
    rows.forEach(function (r) {
      if (done.some(function (y) { return Math.abs(y - r.y) < 3; })) return;
      done.push(r.y);
      var nums = it.filter(function (i) { return /^[1-9]$/.test(i.s) && Math.abs(i.y - r.y) < 3; })
        .sort(function (a, b) { return a.x - b.x; });
      var cur = null;
      nums.forEach(function (n) {
        if (n.s === '1') { cur = { y: r.y, cols: {} }; tables.push(cur); }
        if (cur) cur.cols[n.s] = n.cx;
      });
    });
    return tables.map(function (t) {
      var pitch = t.cols[3] - t.cols[2], left = t.cols[1] - pitch * 2.2, last = Math.max.apply(null, Object.values(t.cols));
      var inBlock = it.filter(function (i) { return i.cx > left && i.cx < last + pitch * 0.75; });
      var below = tables.filter(function (o) { return o.y < t.y - 5; }).map(function (o) { return o.y; });
      var floor = below.length ? Math.max.apply(null, below) : -1e9;
      var days = inBlock.filter(function (i) { return DAYS[i.s] !== undefined && i.y < t.y && i.y > floor && i.cx < t.cols[1] - pitch * 0.5; })
        .sort(function (a, b) { return b.y - a.y; });
      if (days.length < 2) return null;
      var rp = days[0].y - days[1].y;
      var head = inBlock.filter(function (i) { return i.y > t.y + 3 && i.y < t.y + rp * 2.6; });
      var charge = head.filter(function (i) { return /^In-?Charge/i.test(i.s); })[0];
      if (!charge) return null;
      var line = head.filter(function (i) { return Math.abs(i.y - charge.y) < 4; }).sort(function (a, b) { return a.x - b.x; });
      var name = line.filter(function (i) { return i.x < charge.x; }).map(function (i) { return i.s; }).join(' ').replace(/\s+/g, ' ').trim();
      var inCharge = line.filter(function (i) { return i.x >= charge.x; }).map(function (i) { return i.s; }).join(' ').replace(/^.*?Class\s*:?/i, '');
      var ids = head.filter(function (i) { return /^[A-Z]{0,3}\d{1,4}$/i.test(i.s) && i.y > charge.y + 4 && i.cx > t.cols[7]; })
        .sort(function (a, b) { return b.x - a.x; });
      var cells = {};
      inBlock.forEach(function (i) {
        if (i.y > t.y - 3 || i.y < floor) return;
        var p = 0, bd = pitch * 0.5, d = null, by = rp * 0.55;
        Object.keys(t.cols).forEach(function (k) { var e = Math.abs(t.cols[k] - i.cx); if (e < bd) { bd = e; p = +k; } });
        days.forEach(function (q) { var e = Math.abs(q.y + q.size * 0.3 - (i.y + i.size * 0.3)); if (e < by) { by = e; d = q; } });
        if (!p || !d) return;
        var key = DAYS[d.s] + '-' + p;
        (cells[key] = cells[key] || []).push(i);
      });
      var lessons = [], unread = [];
      Object.keys(cells).forEach(function (k) {
        var c = cells[k].sort(function (a, b) { return Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x; });
        var big = Math.max.apply(null, c.map(function (i) { return i.size; }));
        var subs = c.filter(function (i) { return i.size > big - 0.6 && /^[A-Za-z][A-Za-z.&\- ]*$/.test(i.s) && !/^(Arts|ET|BT)\s*\/$/.test(i.s); });
        var sub = subs.length ? subs[subs.length - 1] : null;
        var txt = c.filter(function (i) { return i !== sub; }).map(function (i) { return i.s; }).join(' ');
        var r = readClasses(txt, sub ? sub.s : ''), a = k.split('-');
        if (r.classes.length) lessons.push({ d: +a[0], p: +a[1], s: sub ? sub.s : '', c: r.classes, l: r.label });
        else unread.push({ d: +a[0], p: +a[1], text: c.map(function (i) { return i.s; }).join(' ') });
      });
      var ic = readClasses(inCharge, '');
      return { id: ids.length ? ids[0].s.toUpperCase() : '', name: name, inCharge: ic.label, lessons: lessons, other: unread };
    }).filter(Boolean);
  }

  async function readPdf(pdfjs, data, onPage) {
    var doc = await pdfjs.getDocument({ data: data, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise;
    var teachers = [], title = '';
    try { title = ((await doc.getMetadata()).info || {}).Title || ''; } catch (e) { /* optional */ }
    for (var n = 1; n <= doc.numPages; n++) {
      var page = await doc.getPage(n);
      teachers = teachers.concat(readPage((await page.getTextContent()).items));
      if (onPage) onPage(n, doc.numPages);
    }
    var pages = doc.numPages;
    await doc.destroy();
    return { teachers: teachers, title: title, pages: pages };
  }
  return { readPdf: readPdf };
})();
