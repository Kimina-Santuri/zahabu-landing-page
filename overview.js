// Staff Overview: site numbers (migration 0012), what D1 already holds (story reads, subscribers, enquiries,
// community photos) and Cloudflare's own numbers for zahabu.co.ke (/admin/api/cloudflare, copy in cf_daily, 0013).
// A range filter (7 / 30 / 90 days, 12 months, all time, chosen dates) drives every section, the CSV and the report.
// Download report: a printable page (Print → Save as PDF). Download numbers: one CSV.
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const n = v => Number(v || 0).toLocaleString('en-GB');
  const nbo = d => new Date(d.getTime() + 3 * 3600000).toISOString().slice(0, 10);
  const today = () => nbo(new Date());
  const ago = k => nbo(new Date(Date.now() - k * 86400000));
  const addDays = (day, k) => new Date(Date.parse(day + 'T12:00:00Z') + k * 86400000).toISOString().slice(0, 10);
  const span = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
  const short = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', {day: 'numeric', month: 'short'});
  const long = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric'});
  const PAGES = {home: 'Home', vendors: 'Vendors', gallery: 'Gallery', 'code-of-conduct': 'Code of conduct', stories: 'Stories list', story: 'A story', 'newsletter sign-up': 'Newsletter confirmation'};
  let regionName = c => c;
  try { const dn = new Intl.DisplayNames(['en'], {type: 'region'}); regionName = c => { try { return dn.of(c) || c; } catch { return c; } }; } catch {}

  // ---------- Range ----------
  const RANGES = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['365', '12 months'], ['all', 'All time'], ['custom', 'Choose dates']];
  let range = {key: '30', from: ago(29), to: today()};
  function setRange(key, from, to) {
    if (key === 'all') range = {key, from: '2000-01-01', to: today()};
    else if (key === 'custom') range = {key, from, to};
    else range = {key, from: ago(Number(key) - 1), to: today()};
  }
  const label = (r = range) => r.key === 'all' ? 'all time' : r.key === 'custom' ? `${short(r.from)} – ${short(r.to)}${r.to.slice(0, 4) !== today().slice(0, 4) || r.from.slice(0, 4) !== r.to.slice(0, 4) ? ' ' + r.to.slice(0, 4) : ''}` : `last ${RANGES.find(x => x[0] === r.key)[1]}`;
  function drawRange() {
    $('range').innerHTML = `<div class="seg" role="group" aria-label="Period">${RANGES.map(([k, t]) => `<button type="button" data-k="${k}" aria-pressed="${range.key === k}">${t}</button>`).join('')}</div>
      <form class="dates" id="dates" ${range.key === 'custom' ? '' : 'hidden'}><label>From <input type="date" id="from" value="${range.from > '2001' ? range.from : ago(29)}" max="${today()}" required></label><label>To <input type="date" id="to" value="${range.to}" max="${today()}" required></label><button class="btn" type="submit">Show</button></form>`;
    $('range').querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      if (b.dataset.k === 'custom') { range = {...range, key: 'custom'}; drawRange(); $('from').focus(); return; }
      setRange(b.dataset.k); drawRange(); draw();
    });
    $('dates').onsubmit = e => {
      e.preventDefault();
      let a = $('from').value, b = $('to').value;
      if (!a || !b) return;
      if (a > b) [a, b] = [b, a];
      setRange('custom', a, b); drawRange(); draw();
    };
  }

  // ---------- Data ----------
  async function get(path) {
    const r = await fetch(path, {credentials: 'same-origin'});
    if (!r.ok) throw new Error(r.status === 403 ? 'Please sign in again (reload the page).' : 'Couldn’t load the numbers.');
    return r.json();
  }
  // Site data from `from` (or everything), Cloudflare's numbers for the range.
  const loadSite = from => get(`/admin/api/overview?${from && from > '2001' ? 'from=' + from : 'days=all'}`);
  const loadCf = (from, to) => get(`/admin/api/cloudflare?from=${from}&to=${to}`).catch(() => null);

  // Keep only the rows inside [from, to]. Subscriber totals stay all-time (see `confirmed`).
  const DATED = ['stats', 'reads', 'stories', 'subscribers', 'contact', 'vendors', 'photos'];
  function clip(d, from, to) {
    const out = {...d};
    DATED.forEach(k => { out[k] = (d[k] || []).filter(r => r.day && r.day >= from && r.day <= to); });
    return out;
  }
  // Sums over a (clipped) data set.
  function tools(d) {
    const stat = (kind, key) => d.stats.reduce((t, r) => t + (r.kind === kind && (key === undefined || r.key === key) ? r.count : 0), 0);
    const group = (rows, pick, val = r => r.count) => { const m = new Map(); rows.forEach(r => { const k = pick(r); if (k) m.set(k, (m.get(k) || 0) + val(r)); }); return [...m].sort((a, b) => b[1] - a[1]); };
    const reads = () => d.reads.reduce((t, r) => t + r.reads, 0);
    const rows = (list, test = () => true) => list.reduce((t, r) => t + (test(r) ? r.n : 0), 0);
    return {stat, group, reads, rows};
  }
  const confirmedAll = d => d.subscribers.reduce((t, r) => t + (r.status === 'confirmed' ? r.n : 0), 0);
  const firstDayOf = d => [...d.stats, ...d.reads, ...d.subscribers, ...d.contact, ...d.vendors, ...d.photos, ...d.stories].reduce((m, r) => (r.day && (!m || r.day < m) ? r.day : m), '');

  // Days in the range, grouped into bars: one a day up to two months, then a week, then a month.
  function buckets(from, to) {
    const len = span(from, to), size = len <= 62 ? 1 : len <= 210 ? 7 : 0, list = [];
    if (size) for (let a = from; a <= to; a = addDays(a, size)) { const b = addDays(a, size - 1); list.push([a, b < to ? b : to]); }
    else for (let m = from.slice(0, 7); m <= to.slice(0, 7);) { const a = m === from.slice(0, 7) ? from : m + '-01'; const end = addDays(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 1)).toISOString().slice(0, 10), -1); list.push([a, end < to ? end : to]); m = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 1)).toISOString().slice(0, 7); }
    return {list, unit: size === 1 ? 'day' : size === 7 ? 'week' : 'month'};
  }
  const barLabel = ([a, b], unit) => unit === 'day' ? short(a) : unit === 'week' ? `${short(a)} – ${short(b)}` : new Date(a + 'T12:00:00Z').toLocaleDateString('en-GB', {month: 'short', year: 'numeric'});
  function chart(series, bk, name) {
    const top = Math.max(1, ...series);
    return `<div class="chart" role="img" aria-label="${esc(name)} per ${bk.unit}">${bk.list.map((x, i) => `<span title="${esc(barLabel(x, bk.unit))}: ${n(series[i])}" style="height:${Math.max(series[i] ? 4 : 1, Math.round(series[i] / top * 100))}%"></span>`).join('')}</div>
      <div class="axis"><span>${esc(barLabel(bk.list[0], bk.unit))}</span><span>${bk.list[bk.list.length - 1][1] === today() ? 'Today' : esc(barLabel(bk.list[bk.list.length - 1], bk.unit))}</span></div>`;
  }
  const sumIn = (rows, a, b, f) => rows.reduce((t, r) => t + (r.day >= a && r.day <= b ? f(r) : 0), 0);

  const change = (now, before, what) => !before ? (now ? '<span class="up">new</span>' : '') : `<span class="${now >= before ? 'up' : 'down'}">${now >= before ? '↑' : '↓'} ${Math.abs(Math.round((now - before) / before * 100))}%</span> on the ${what}`;
  const bars = list => list.length ? `<ol class="bars">${list.map(([k, v]) => `<li><span>${k}</span><b>${n(v)}</b><i style="width:${Math.max(3, Math.round(v / list[0][1] * 100))}%"></i></li>`).join('')}</ol>` : '<p class="none">Nothing in this period.</p>';
  const gb = b => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : (b / 1e6).toFixed(0) + ' MB';

  // Cloudflare's numbers for the range, summed.
  function cfSum(c, from, to) {
    const days = (c?.days || []).filter(x => x.day >= from && x.day <= to);
    const s = {days, uniques: 0, pageViews: 0, requests: 0, bytes: 0, cached: 0, threats: 0, countries: new Map()};
    days.forEach(x => { s.uniques += x.uniques; s.pageViews += x.pageViews; s.requests += x.requests; s.bytes += x.bytes; s.cached += x.cached; s.threats += x.threats; Object.entries(x.countries || {}).forEach(([k, v]) => s.countries.set(k, (s.countries.get(k) || 0) + v)); });
    s.topCountries = [...s.countries].sort((a, b) => b[1] - a[1]);
    return s;
  }
  // Cloudflare cards: traffic (sits beside the site's own visitors) and countries (beside "where visitors come from").
  function cfCards(c, from, to, bk) {
    const head = '<span class="src">Cloudflare · all traffic</span>';
    if (!c) return {traffic: `<section class="card">${head}<h2>Cloudflare</h2><p class="none">Cloudflare’s numbers couldn’t be loaded just now. Try Refresh.</p></section>`, countries: ''};
    if (!c.configured && !c.days.length) return {traffic: `<section class="card">${head}<h2>Cloudflare <small>not connected yet</small></h2><p class="none">Cloudflare’s own numbers for zahabu.co.ke appear here once the analytics token is added to the photos Worker (see “Cloudflare numbers” in AGENTS.md).</p></section>`, countries: ''};
    const s = cfSum(c, from, to), first = c.days[0]?.day;
    const series = bk.list.map(([a, b]) => sumIn(s.days, a, b, x => x.uniques));
    const traffic = `<section class="card cf">${head}<h2>Unique visitors per ${bk.unit} <small>${esc(label())}${c.error ? ' · ' + esc(c.error) : ''}</small></h2>
      ${s.days.length ? `<div class="tiles mini">
        <div class="tile"><small>Unique visitors</small><b>${n(s.uniques)}</b><span>each day, added up</span></div>
        <div class="tile"><small>Page views</small><b>${n(s.pageViews)}</b></div>
        <div class="tile"><small>Requests</small><b>${n(s.requests)}</b><span>${s.requests ? Math.round(s.cached / s.requests * 100) + '% from cache' : ''}</span></div>
        <div class="tile"><small>Data served</small><b>${gb(s.bytes)}</b></div>
        <div class="tile"><small>Threats blocked</small><b>${n(s.threats)}</b></div>
      </div>${chart(series, bk, 'Cloudflare unique visitors')}` : '<p class="none">No Cloudflare numbers for this period.</p>'}
      <p class="note">Every device that reaches zahabu.co.ke, including search engines and bots, so it’s higher than the site’s own count. Days follow UTC.${first && range.key === 'all' ? ` Starts ${esc(long(first))}.` : ''} Saved nightly, so it outlives Cloudflare’s one-year limit.</p></section>`;
    const countries = s.days.length ? `<section class="card"><span class="src">Cloudflare · all traffic</span><h2>Countries <small>requests · ${esc(label())}</small></h2>${bars(s.topCountries.slice(0, 8).map(([k, v]) => [esc(regionName(k)), v]))}</section>` : '';
    return {traffic, countries};
  }

  // ---------- Page ----------
  let drawing = 0;
  async function draw() {
    const mine = ++drawing;
    const T = today();
    const all = range.key === 'all';
    const len = all ? 0 : span(range.from, range.to);
    const prevFrom = all ? null : addDays(range.from, -len), prevTo = all ? null : addDays(range.from, -1);
    $('out').innerHTML = '<p class="message">Loading…</p>';
    let d, c;
    try { [d, c] = await Promise.all([loadSite(prevFrom), loadCf(range.from, range.to)]); } catch (e) { if (mine === drawing) $('out').innerHTML = `<p class="message error">${esc(e.message)}</p>`; return; }
    if (mine !== drawing) return;
    if (d.email) $('who').textContent = d.email;
    const cfFirst = c?.days?.[0]?.day || '';
    const from = all ? ([firstDayOf(d), cfFirst].filter(Boolean).sort()[0] || T) : range.from, to = range.to;
    const cur = clip(d, from, to), t = tools(cur);
    const prev = all ? null : tools(clip(d, prevFrom, prevTo));
    const what = all ? '' : `previous ${len === 1 ? 'day' : len + ' days'}`;
    const bk = buckets(from, to);
    const visits = bk.list.map(([a, b]) => sumIn(cur.stats, a, b, r => r.kind === 'visit' ? r.count : 0));
    const v = t.stat('visit'), r = t.reads();
    const phone = t.stat('device', 'phone'), computer = t.stat('device', 'computer');
    const newSubs = t.rows(cur.subscribers, x => x.status === 'confirmed');
    const enq = t.rows(cur.contact) + t.rows(cur.vendors);
    const L = esc(label());
    const showToday = to === T;
    const todayRows = clip(d, T, T);
    const cf = cfCards(c, from, to, bk);
    $('out').innerHTML = `
      ${d.counting ? '' : '<div class="warn">Website visits aren’t being counted yet: the database update (migration 0012) hasn’t been applied. Everything else below works.</div>'}
      <div class="tiles">
        ${showToday ? `<div class="tile"><small>Visitors today</small><b>${n(tools(todayRows).stat('visit'))}</b><span>${n(tools(todayRows).stat('view'))} pages opened</span></div>` : ''}
        <div class="tile"><small>Visitors, ${L}</small><b>${n(v)}</b><span>${prev ? change(v, prev.stat('visit'), what) : `${n(t.stat('view'))} pages opened`}</span></div>
        <div class="tile"><small>Story reads, ${L}</small><b>${n(r)}</b><span>${prev ? change(r, prev.reads(), what) : ''}</span></div>
        <div class="tile"><small>Newsletter subscribers</small><b>${n(confirmedAll(d))}</b><span>${newSubs ? `+${n(newSubs)} in this period` : 'confirmed, all time'}</span></div>
        <div class="tile"><small>Enquiries, ${L}</small><b>${n(enq)}</b><span>contact and vendor forms</span></div>
      </div>
      <div class="pair">
        <section class="card"><span class="src">Zahabu’s own count · people</span><h2>Visitors per ${bk.unit} <small>${L}</small></h2>
          <div class="tiles mini">
            <div class="tile"><small>Visitors</small><b>${n(v)}</b><span>one browser, once a day</span></div>
            <div class="tile"><small>Pages viewed</small><b>${n(t.stat('view'))}</b></div>
            <div class="tile"><small>On phones</small><b>${phone + computer ? Math.round(phone / (phone + computer) * 100) + '%' : '–'}</b></div>
            <div class="tile"><small>Taps</small><b>${n(t.stat('click'))}</b><span>menus, WhatsApp, maps…</span></div>
            <div class="tile"><small>Mixes started</small><b>${n(t.stat('play'))}</b></div>
          </div>${chart(visits, bk, 'Visitors')}
          <p class="note">Counted by the site itself: no bots, no staff pages, nothing personal. Counting began in December 2026.</p></section>
        ${cf.traffic}
      </div>
      <div class="grid">
        <section class="card"><h2>Most visited pages <small>${L}</small></h2>${bars(t.group(cur.stats.filter(x => x.kind === 'view'), x => esc(PAGES[x.key] || x.key)))}</section>
        <section class="card"><h2>Where visitors come from <small>${L}</small></h2>${bars(t.group(cur.stats.filter(x => x.kind === 'ref'), x => esc(x.key === 'direct' ? 'Typed in, an app or a saved link' : x.key)).slice(0, 8))}
          ${phone + computer ? `<div class="split"><span style="width:${Math.round(phone / (phone + computer) * 100)}%"></span></div><p class="meta">${Math.round(phone / (phone + computer) * 100)}% on phones · ${Math.round(computer / (phone + computer) * 100)}% on computers</p>` : ''}</section>
        ${cf.countries}
        <section class="card"><h2>What people tap <small>${L}</small></h2>${bars(t.group(cur.stats.filter(x => x.kind === 'click'), x => esc(x.key)).slice(0, 10))}</section>
        <section class="card"><h2>Most-read stories <small>${L}</small></h2>${bars(t.group(cur.reads, x => esc(x.title || 'A removed story'), x => x.reads).slice(0, 8))}</section>
        <section class="card"><h2>Enquiries by type <small>${L}</small></h2>${bars([...t.group(cur.vendors, x => esc('Vendor: ' + x.type), x => x.n), ...t.group(cur.contact, x => esc(x.type), x => x.n)].sort((a, b) => b[1] - a[1]))}</section>
        <section class="card"><h2>Community and mixes <small>${L}</small></h2>
          <ol class="bars"><li><span>Photos shared by visitors</span><b>${n(t.rows(cur.photos))}</b></li><li><span>…approved and published</span><b>${n(t.rows(cur.photos, x => x.status === 'approved'))}</b></li><li><span>Mixes started in stories</span><b>${n(t.stat('play'))}</b></li><li><span>Stories published</span><b>${n(cur.stories.length)}</b></li><li><span>Mixes online now</span><b>${n(d.mixes)}</b></li></ol></section>
      </div>
      <p class="note">The site’s own numbers keep daily totals only: no cookies, no IP addresses, nothing that identifies a person. A visitor is one browser’s first visit of the day; crawlers and link previews aren’t counted, and neither are staff pages. A story read is someone with the story open on screen for 10 seconds (once per person per story per day).</p>`;
  }

  // ---------- CSV: every daily number in the period, in one file ----------
  const cell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const save = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
  const KIND = {visit: 'website visitor', view: 'page view', ref: 'visitor came from', device: 'visitor device', click: 'tap on a link', play: 'mix started'};
  const fileRange = () => range.key === 'all' ? 'all-time' : `${range.from}-to-${range.to}`;
  async function csv() {
    const b = $('csv'); b.disabled = true;
    try {
      const [full, c] = await Promise.all([loadSite(range.key === 'all' ? null : range.from), loadCf(range.from, range.to)]);
      const d = clip(full, range.from, range.to);
      const rows = [
        ...d.stats.map(r => [r.day, KIND[r.kind] || r.kind, r.key, r.count]),
        ...d.reads.map(r => [r.day, 'story read', r.title || r.id, r.reads]),
        ...d.subscribers.map(r => [r.day, 'newsletter subscriber', r.status, r.n]),
        ...d.contact.map(r => [r.day, 'contact enquiry', r.type, r.n]),
        ...d.vendors.map(r => [r.day, 'vendor enquiry', r.type, r.n]),
        ...d.photos.map(r => [r.day, 'community photo', r.status, r.n]),
        ...d.stories.map(r => [r.day, 'story published', r.title, 1]),
        ...cfSum(c, range.from, range.to).days.flatMap(x => [
          [x.day, 'cloudflare unique visitors', '', x.uniques], [x.day, 'cloudflare page views', '', x.pageViews], [x.day, 'cloudflare requests', '', x.requests],
          [x.day, 'cloudflare data served (MB)', '', Math.round(x.bytes / 1e6)], [x.day, 'cloudflare threats blocked', '', x.threats],
          ...Object.entries(x.countries || {}).map(([k, v]) => [x.day, 'cloudflare requests by country', regionName(k), v])]),
      ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      save(`zahabu-numbers-${fileRange()}.csv`, [['day', 'what', 'detail', 'count'], ...rows].map(r => r.map(cell).join(',')).join('\n') + '\n', 'text/csv');
    } catch (e) { alert(e.message); }
    b.disabled = false;
  }

  // ---------- Report: printable, for partners and funding applications ----------
  async function report() {
    const win = window.open('', '_blank');
    if (!win) return alert('Allow pop-ups for this page to open the report.');
    win.document.write('<p style="font:16px Arial;padding:24px">Preparing the report…</p>');
    let full, c;
    try { [full, c] = await Promise.all([loadSite(range.key === 'all' ? null : range.from), loadCf(range.from, range.to)]); } catch (e) { win.document.body.innerHTML = `<p style="font:16px Arial;padding:24px">${esc(e.message)}</p>`; return; }
    const T = today();
    const d = clip(full, range.from, range.to), t = tools(d);
    const firstDay = range.key === 'all' ? (firstDayOf(d) || T) : range.from, lastDay = range.to;
    const countingFrom = full.stats.reduce((m, r) => (!m || r.day < m ? r.day : m), '');
    const enquiries = t.rows(d.contact) + t.rows(d.vendors);
    const photos = t.rows(d.photos), approved = t.rows(d.photos, r => r.status === 'approved');
    const phone = t.stat('device', 'phone'), computer = t.stat('device', 'computer');
    const cf = cfSum(c, range.from, range.to);
    const months = new Map(), month = k => months.get(k) || (months.set(k, {v: 0, p: 0, r: 0, s: 0, e: 0, ph: 0, cf: 0}), months.get(k));
    d.stats.forEach(r => { if (r.kind === 'visit') month(r.day.slice(0, 7)).v += r.count; if (r.kind === 'view') month(r.day.slice(0, 7)).p += r.count; });
    d.reads.forEach(r => { month(r.day.slice(0, 7)).r += r.reads; });
    d.subscribers.forEach(r => { if (r.status === 'confirmed' && r.day) month(r.day.slice(0, 7)).s += r.n; });
    [...d.contact, ...d.vendors].forEach(r => { month(r.day.slice(0, 7)).e += r.n; });
    d.photos.forEach(r => { month(r.day.slice(0, 7)).ph += r.n; });
    cf.days.forEach(x => { month(x.day.slice(0, 7)).cf += x.uniques; });
    const hasCf = cf.days.length > 0;
    const mName = k => new Date(k + '-15T12:00:00Z').toLocaleDateString('en-GB', {month: 'long', year: 'numeric'});
    const numCol = (rows, i) => rows.every(r => typeof r[i] === 'number');
    const table = (head, rows) => rows.length ? `<table><thead><tr>${head.map((h, i) => `<th${i && numCol(rows, i) ? ' class="num"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((v, i) => `<td${i && numCol(rows, i) ? ' class="num"' : ''}>${typeof v === 'number' ? n(v) : esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="none">Nothing recorded in this period.</p>';
    const tg = (rows, pick, val) => t.group(rows, pick, val);
    win.document.open();
    win.document.write(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Zahabu Culture Garden report ${firstDay} to ${lastDay}</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>@font-face{font-family:Futura;src:url("/admin/Futura-Regular.ttf") format("truetype")}body{font:15px/1.5 Futura,Arial,sans-serif;color:#141814;max-width:880px;margin:0 auto;padding:32px 24px}img{width:120px}h1{font-weight:normal;font-size:30px;text-transform:uppercase;letter-spacing:.02em;margin:14px 0 4px}h2{font-weight:normal;font-size:15px;text-transform:uppercase;letter-spacing:.12em;border-bottom:2px solid #2f5d3a;padding-bottom:6px;margin:30px 0 12px}.sub{color:#5f6a63;margin:0 0 18px}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.grid div{border:1px solid rgba(20,24,20,.2);border-radius:12px;padding:12px}.grid b{display:block;font-weight:normal;font-size:28px}.grid small{text-transform:uppercase;font-size:10px;letter-spacing:.12em;color:#5f6a63}table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid rgba(20,24,20,.15)}th{font-weight:normal;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#5f6a63;border-bottom:1px solid #141814}.num{text-align:right}.none,.notes{color:#5f6a63;font-size:13px}.bar{margin-bottom:18px}.bar button{font:13px Futura,Arial;text-transform:uppercase;letter-spacing:.1em;padding:10px 18px;border-radius:999px;border:0;background:#141814;color:#fff;cursor:pointer}@media print{.bar{display:none}body{padding:0}h2{break-after:avoid}tr{break-inside:avoid}}@media(max-width:640px){.grid{grid-template-columns:1fr 1fr}}</style></head><body>
<div class="bar"><button onclick="print()">Print or save as PDF</button></div>
<img src="/admin/logo.png" alt="Zahabu">
<h1>Audience and community</h1>
<p class="sub">Zahabu Culture Garden, Nairobi · zahabu.co.ke · ${esc(long(firstDay))} to ${esc(long(lastDay))} · prepared ${esc(long(T))}</p>
<h2>At a glance</h2>
<div class="grid">
<div><small>Website visitors</small><b>${n(t.stat('visit'))}</b></div><div><small>Pages viewed</small><b>${n(t.stat('view'))}</b></div><div><small>Story reads</small><b>${n(t.reads())}</b></div><div><small>Stories published</small><b>${n(d.stories.length)}</b></div>
<div><small>Newsletter subscribers</small><b>${n(confirmedAll(full))}</b></div><div><small>Enquiries received</small><b>${n(enquiries)}</b></div><div><small>Photos shared by visitors</small><b>${n(photos)}</b></div><div><small>Visitors on phones</small><b>${phone + computer ? Math.round(phone / (phone + computer) * 100) + '%' : '–'}</b></div>
${hasCf ? `<div><small>All traffic: unique visitors (Cloudflare)</small><b>${n(cf.uniques)}</b></div><div><small>Page views (Cloudflare)</small><b>${n(cf.pageViews)}</b></div><div><small>Countries reached</small><b>${n(cf.countries.size)}</b></div><div><small>Threats blocked</small><b>${n(cf.threats)}</b></div>` : ''}
</div>
<h2>Month by month</h2>
${table(['Month', 'Visitors', 'Pages viewed', 'Story reads', 'New subscribers', 'Enquiries', 'Photos shared', ...(hasCf ? ['All traffic (Cloudflare)'] : [])], [...months].sort((a, b) => a[0].localeCompare(b[0])).map(([k, m]) => [mName(k), m.v, m.p, m.r, m.s, m.e, m.ph, ...(hasCf ? [m.cf] : [])]))}
<h2>Most-read stories</h2>
${table(['Story', 'Reads'], tg(d.reads, r => r.title || 'A removed story', r => r.reads).slice(0, 12))}
<h2>How people find Zahabu</h2>
${table(['Came from', 'Visitors'], tg(d.stats.filter(r => r.kind === 'ref'), r => r.key === 'direct' ? 'Direct (typed in, apps, saved links)' : r.key).slice(0, 10))}
${hasCf ? `<h2>Where the audience is (Cloudflare)</h2>${table(['Country', 'Requests'], cf.topCountries.slice(0, 15).map(([k, v]) => [regionName(k), v]))}` : ''}
<h2>What visitors look for</h2>
${table(['Page', 'Views'], tg(d.stats.filter(r => r.kind === 'view'), r => PAGES[r.key] || r.key))}
${table(['Tapped', 'Times'], tg(d.stats.filter(r => r.kind === 'click'), r => r.key).slice(0, 12))}
<h2>Enquiries by type</h2>
${table(['Type', 'Enquiries'], [...tg(d.vendors, r => 'Vendor: ' + r.type, r => r.n), ...tg(d.contact, r => r.type, r => r.n)].sort((a, b) => b[1] - a[1]))}
<p class="notes">${n(approved)} of ${n(photos)} photos shared by visitors in this period were approved and published in the garden's community gallery. ${n(full.mixes)} mixes are online in the stories.</p>
<h2>How these numbers are counted</h2>
<p class="notes">Website numbers are counted by the Zahabu site itself as daily totals only: no cookies, no IP addresses and nothing that identifies a person. A visitor is one browser's first visit on a given day (someone who comes back on three days counts three times). Crawlers, link previews and staff pages are not counted. A story read is someone with a story open on screen for at least 10 seconds, counted once per person per story per day. Newsletter subscribers (all time) are people who confirmed their email address. Enquiries come from the contact and vendor forms on zahabu.co.ke. ${countingFrom ? `Website visit counting began on ${esc(long(countingFrom))}; story reads, subscribers, enquiries and photos go back further.` : 'Website visit counting has just begun.'}${hasCf ? ` Figures marked Cloudflare come from Cloudflare, which delivers zahabu.co.ke: they count every device that reached the site, including search engines and automated traffic, so they are higher than the site's own visitor count. Its unique visitors are counted per day and added up; countries are by requests; days follow UTC.` : ''}</p>
</body></html>`);
    win.document.close();
  }

  $('refresh').onclick = draw;
  $('csv').onclick = csv;
  $('report').onclick = report;
  drawRange();
  draw();
})();
