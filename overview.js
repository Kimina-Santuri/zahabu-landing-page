// Staff Overview: site numbers (migration 0012) and what D1 already holds (story reads, subscribers, enquiries,
// community photos). Download report: a printable page (Print → Save as PDF). Download numbers: one CSV.
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const n = v => Number(v || 0).toLocaleString('en-GB');
  const nbo = d => new Date(d.getTime() + 3 * 3600000).toISOString().slice(0, 10);
  const today = () => nbo(new Date());
  const ago = k => nbo(new Date(Date.now() - k * 86400000));
  const short = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', {day: 'numeric', month: 'short'});
  const long = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric'});
  const PAGES = {home: 'Home', vendors: 'Vendors', gallery: 'Gallery', 'code-of-conduct': 'Code of conduct', stories: 'Stories list', story: 'A story', 'newsletter sign-up': 'Newsletter confirmation'};

  async function load(days) {
    const r = await fetch(`/admin/api/overview?days=${days}`, {credentials: 'same-origin'});
    if (!r.ok) throw new Error(r.status === 403 ? 'Please sign in again (reload the page).' : 'Couldn’t load the numbers.');
    return r.json();
  }

  // Shared sums over a loaded data set.
  function tools(d) {
    const inRange = (day, from, to) => day >= from && day <= (to || '9999');
    const stat = (kind, from, to, key) => d.stats.reduce((t, r) => t + (r.kind === kind && inRange(r.day, from, to) && (key === undefined || r.key === key) ? r.count : 0), 0);
    const group = (rows, from, pick, val = r => r.count) => { const m = new Map(); rows.forEach(r => { if (inRange(r.day, from)) { const k = pick(r); if (k) m.set(k, (m.get(k) || 0) + val(r)); } }); return [...m].sort((a, b) => b[1] - a[1]); };
    const reads = (from, to) => d.reads.reduce((t, r) => t + (inRange(r.day, from, to) ? r.reads : 0), 0);
    const rows = (list, from, to, test = () => true) => list.reduce((t, r) => t + (inRange(r.day, from, to) && test(r) ? r.n : 0), 0);
    const confirmed = d.subscribers.reduce((t, r) => t + (r.status === 'confirmed' ? r.n : 0), 0);
    return {stat, group, reads, rows, confirmed};
  }
  const change = (now, before) => !before ? (now ? '<span class="up">new</span>' : '') : `<span class="${now >= before ? 'up' : 'down'}">${now >= before ? '↑' : '↓'} ${Math.abs(Math.round((now - before) / before * 100))}%</span> on the week before`;
  const bars = list => list.length ? `<ol class="bars">${list.map(([k, v]) => `<li><span>${k}</span><b>${n(v)}</b><i style="width:${Math.max(3, Math.round(v / list[0][1] * 100))}%"></i></li>`).join('')}</ol>` : '<p class="none">Nothing yet.</p>';

  async function draw() {
    let d;
    try { d = await load(70); } catch (e) { $('out').innerHTML = `<p class="message error">${esc(e.message)}</p>`; return; }
    if (d.email) $('who').textContent = d.email;
    const t = tools(d), T = today(), from30 = ago(29);
    const days = Array.from({length: 30}, (_, i) => ago(29 - i));
    const perDay = days.map(x => t.stat('visit', x, x)), top = Math.max(1, ...perDay);
    const v7 = t.stat('visit', ago(6), T), v7b = t.stat('visit', ago(13), ago(7));
    const r7 = t.reads(ago(6), T), r7b = t.reads(ago(13), ago(7));
    const newSubs = t.rows(d.subscribers, ago(29), T, r => r.status === 'confirmed');
    const enq30 = t.rows(d.contact, from30, T) + t.rows(d.vendors, from30, T);
    const phone = t.stat('device', from30, T, 'phone'), computer = t.stat('device', from30, T, 'computer');
    $('out').innerHTML = `
      ${d.counting ? '' : '<div class="warn">Website visits aren’t being counted yet: the database update (migration 0012) hasn’t been applied. Everything else below works.</div>'}
      <div class="tiles">
        <div class="tile"><small>Visitors today</small><b>${n(t.stat('visit', T, T))}</b><span>${n(t.stat('view', T, T))} pages opened</span></div>
        <div class="tile"><small>Visitors, last 7 days</small><b>${n(v7)}</b><span>${change(v7, v7b)}</span></div>
        <div class="tile"><small>Story reads, last 7 days</small><b>${n(r7)}</b><span>${change(r7, r7b)}</span></div>
        <div class="tile"><small>Newsletter subscribers</small><b>${n(t.confirmed)}</b><span>${newSubs ? `+${n(newSubs)} in the last 30 days` : 'confirmed'}</span></div>
        <div class="tile"><small>Enquiries, last 30 days</small><b>${n(enq30)}</b><span>contact and vendor forms</span></div>
      </div>
      <section class="card"><h2>Visitors per day <small>last 30 days · ${n(t.stat('visit', from30, T))} visitors, ${n(t.stat('view', from30, T))} pages</small></h2>
        <div class="chart" role="img" aria-label="Visitors per day, last 30 days">${days.map((x, i) => `<span title="${short(x)}: ${perDay[i]}" style="height:${Math.max(perDay[i] ? 4 : 1, Math.round(perDay[i] / top * 100))}%"></span>`).join('')}</div>
        <div class="axis"><span>${short(days[0])}</span><span>Today</span></div></section>
      <div class="grid">
        <section class="card"><h2>Most visited pages <small>30 days</small></h2>${bars(t.group(d.stats.filter(r => r.kind === 'view'), from30, r => esc(PAGES[r.key] || r.key)))}</section>
        <section class="card"><h2>Where visitors come from <small>30 days</small></h2>${bars(t.group(d.stats.filter(r => r.kind === 'ref'), from30, r => esc(r.key === 'direct' ? 'Typed in, an app or a saved link' : r.key)).slice(0, 8))}
          ${phone + computer ? `<div class="split"><span style="width:${Math.round(phone / (phone + computer) * 100)}%"></span></div><p class="meta">${Math.round(phone / (phone + computer) * 100)}% on phones · ${Math.round(computer / (phone + computer) * 100)}% on computers</p>` : ''}</section>
        <section class="card"><h2>What people tap <small>30 days</small></h2>${bars(t.group(d.stats.filter(r => r.kind === 'click'), from30, r => esc(r.key)).slice(0, 10))}</section>
        <section class="card"><h2>Most-read stories <small>30 days</small></h2>${bars(t.group(d.reads, from30, r => esc(r.title || 'A removed story'), r => r.reads).slice(0, 8))}</section>
        <section class="card"><h2>Enquiries by type <small>30 days</small></h2>${bars([...t.group(d.vendors, from30, r => esc('Vendor: ' + r.type), r => r.n), ...t.group(d.contact, from30, r => esc(r.type), r => r.n)].sort((a, b) => b[1] - a[1]))}</section>
        <section class="card"><h2>Community and mixes <small>30 days</small></h2>
          <ol class="bars"><li><span>Photos shared by visitors</span><b>${n(t.rows(d.photos, from30, T))}</b></li><li><span>…approved and published</span><b>${n(t.rows(d.photos, from30, T, r => r.status === 'approved'))}</b></li><li><span>Mixes started in stories</span><b>${n(t.stat('play', from30, T))}</b></li><li><span>Stories published (all time)</span><b>${n(d.stories.length)}</b></li><li><span>Mixes online</span><b>${n(d.mixes)}</b></li></ol></section>
      </div>
      <p class="note">Only daily totals are kept: no cookies, no IP addresses, nothing that identifies a person. A visitor is one browser’s first visit of the day; crawlers and link previews aren’t counted, and neither are staff pages. A story read is someone with the story open on screen for 10 seconds (once per person per story per day).</p>`;
  }

  // ---------- CSV: every daily number in one file ----------
  const cell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const save = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
  const KIND = {visit: 'website visitor', view: 'page view', ref: 'visitor came from', device: 'visitor device', click: 'tap on a link', play: 'mix started'};
  async function csv() {
    const b = $('csv'); b.disabled = true;
    try {
      const d = await load('all');
      const rows = [
        ...d.stats.map(r => [r.day, KIND[r.kind] || r.kind, r.key, r.count]),
        ...d.reads.map(r => [r.day, 'story read', r.title || r.id, r.reads]),
        ...d.subscribers.map(r => [r.day, 'newsletter subscriber', r.status, r.n]),
        ...d.contact.map(r => [r.day, 'contact enquiry', r.type, r.n]),
        ...d.vendors.map(r => [r.day, 'vendor enquiry', r.type, r.n]),
        ...d.photos.map(r => [r.day, 'community photo', r.status, r.n]),
        ...d.stories.map(r => [r.day, 'story published', r.title, 1]),
      ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      save(`zahabu-numbers-${today()}.csv`, [['day', 'what', 'detail', 'count'], ...rows].map(r => r.map(cell).join(',')).join('\n') + '\n', 'text/csv');
    } catch (e) { alert(e.message); }
    b.disabled = false;
  }

  // ---------- Report: printable, for partners and funding applications ----------
  async function report() {
    const win = window.open('', '_blank');
    if (!win) return alert('Allow pop-ups for this page to open the report.');
    win.document.write('<p style="font:16px Arial;padding:24px">Preparing the report…</p>');
    let d;
    try { d = await load('all'); } catch (e) { win.document.body.innerHTML = `<p style="font:16px Arial;padding:24px">${esc(e.message)}</p>`; return; }
    const t = tools(d), T = today();
    const firstDay = [...d.stats, ...d.reads, ...d.subscribers, ...d.contact, ...d.vendors, ...d.photos, ...d.stories].reduce((m, r) => (r.day && (!m || r.day < m) ? r.day : m), '') || T;
    const countingFrom = d.stats.reduce((m, r) => (!m || r.day < m ? r.day : m), '');
    const enquiries = t.rows(d.contact, '2000') + t.rows(d.vendors, '2000');
    const photos = t.rows(d.photos, '2000'), approved = t.rows(d.photos, '2000', T, r => r.status === 'approved');
    const phone = t.stat('device', '2000', T, 'phone'), computer = t.stat('device', '2000', T, 'computer');
    const months = new Map(), month = k => months.get(k) || (months.set(k, {v: 0, p: 0, r: 0, s: 0, e: 0, ph: 0}), months.get(k));
    d.stats.forEach(r => { if (r.kind === 'visit') month(r.day.slice(0, 7)).v += r.count; if (r.kind === 'view') month(r.day.slice(0, 7)).p += r.count; });
    d.reads.forEach(r => { month(r.day.slice(0, 7)).r += r.reads; });
    d.subscribers.forEach(r => { if (r.status === 'confirmed' && r.day) month(r.day.slice(0, 7)).s += r.n; });
    [...d.contact, ...d.vendors].forEach(r => { month(r.day.slice(0, 7)).e += r.n; });
    d.photos.forEach(r => { month(r.day.slice(0, 7)).ph += r.n; });
    const mName = k => new Date(k + '-15T12:00:00Z').toLocaleDateString('en-GB', {month: 'long', year: 'numeric'});
    const numCol = (rows, i) => rows.every(r => typeof r[i] === 'number');
    const table = (head, rows) => rows.length ? `<table><thead><tr>${head.map((h, i) => `<th${i && numCol(rows, i) ? ' class="num"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((v, i) => `<td${i && numCol(rows, i) ? ' class="num"' : ''}>${typeof v === 'number' ? n(v) : esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="none">Nothing recorded yet.</p>';
    const tg = (rows, pick, val) => t.group(rows, '2000', pick, val);
    win.document.open();
    win.document.write(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Zahabu Culture Garden report ${T}</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>@font-face{font-family:Futura;src:url("/admin/Futura-Regular.ttf") format("truetype")}body{font:15px/1.5 Futura,Arial,sans-serif;color:#141814;max-width:880px;margin:0 auto;padding:32px 24px}img{width:120px}h1{font-weight:normal;font-size:30px;text-transform:uppercase;letter-spacing:.02em;margin:14px 0 4px}h2{font-weight:normal;font-size:15px;text-transform:uppercase;letter-spacing:.12em;border-bottom:2px solid #2f5d3a;padding-bottom:6px;margin:30px 0 12px}.sub{color:#5f6a63;margin:0 0 18px}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.grid div{border:1px solid rgba(20,24,20,.2);border-radius:12px;padding:12px}.grid b{display:block;font-weight:normal;font-size:28px}.grid small{text-transform:uppercase;font-size:10px;letter-spacing:.12em;color:#5f6a63}table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid rgba(20,24,20,.15)}th{font-weight:normal;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#5f6a63;border-bottom:1px solid #141814}.num{text-align:right}.none,.notes{color:#5f6a63;font-size:13px}.bar{margin-bottom:18px}.bar button{font:13px Futura,Arial;text-transform:uppercase;letter-spacing:.1em;padding:10px 18px;border-radius:999px;border:0;background:#141814;color:#fff;cursor:pointer}@media print{.bar{display:none}body{padding:0}h2{break-after:avoid}tr{break-inside:avoid}}@media(max-width:640px){.grid{grid-template-columns:1fr 1fr}}</style></head><body>
<div class="bar"><button onclick="print()">Print or save as PDF</button></div>
<img src="/admin/logo.png" alt="Zahabu">
<h1>Audience and community</h1>
<p class="sub">Zahabu Culture Garden, Nairobi · zahabu.co.ke · ${esc(long(firstDay))} to ${esc(long(T))} · prepared ${esc(long(T))}</p>
<h2>At a glance</h2>
<div class="grid">
<div><small>Website visitors</small><b>${n(t.stat('visit', '2000'))}</b></div><div><small>Pages viewed</small><b>${n(t.stat('view', '2000'))}</b></div><div><small>Story reads</small><b>${n(t.reads('2000'))}</b></div><div><small>Stories published</small><b>${n(d.stories.length)}</b></div>
<div><small>Newsletter subscribers</small><b>${n(t.confirmed)}</b></div><div><small>Enquiries received</small><b>${n(enquiries)}</b></div><div><small>Photos shared by visitors</small><b>${n(photos)}</b></div><div><small>Visitors on phones</small><b>${phone + computer ? Math.round(phone / (phone + computer) * 100) + '%' : '–'}</b></div>
</div>
<h2>Month by month</h2>
${table(['Month', 'Visitors', 'Pages viewed', 'Story reads', 'New subscribers', 'Enquiries', 'Photos shared'], [...months].sort((a, b) => a[0].localeCompare(b[0])).map(([k, m]) => [mName(k), m.v, m.p, m.r, m.s, m.e, m.ph]))}
<h2>Most-read stories</h2>
${table(['Story', 'Reads'], tg(d.reads, r => r.title || 'A removed story', r => r.reads).slice(0, 12))}
<h2>How people find Zahabu</h2>
${table(['Came from', 'Visitors'], tg(d.stats.filter(r => r.kind === 'ref'), r => r.key === 'direct' ? 'Direct (typed in, apps, saved links)' : r.key).slice(0, 10))}
<h2>What visitors look for</h2>
${table(['Page', 'Views'], tg(d.stats.filter(r => r.kind === 'view'), r => PAGES[r.key] || r.key))}
${table(['Tapped', 'Times'], tg(d.stats.filter(r => r.kind === 'click'), r => r.key).slice(0, 12))}
<h2>Enquiries by type</h2>
${table(['Type', 'Enquiries'], [...tg(d.vendors, r => 'Vendor: ' + r.type, r => r.n), ...tg(d.contact, r => r.type, r => r.n)].sort((a, b) => b[1] - a[1]))}
<p class="notes">${n(approved)} of ${n(photos)} photos shared by visitors were approved and published in the garden's community gallery. ${n(d.mixes)} mixes are online in the stories.</p>
<h2>How these numbers are counted</h2>
<p class="notes">Website numbers are counted by the Zahabu site itself as daily totals only: no cookies, no IP addresses and nothing that identifies a person. A visitor is one browser's first visit on a given day (someone who comes back on three days counts three times). Crawlers, link previews and staff pages are not counted. A story read is someone with a story open on screen for at least 10 seconds, counted once per person per story per day. Newsletter subscribers are people who confirmed their email address. Enquiries come from the contact and vendor forms on zahabu.co.ke. ${countingFrom ? `Website visit counting began on ${esc(long(countingFrom))}; story reads, subscribers, enquiries and photos go back further.` : 'Website visit counting has just begun.'}</p>
</body></html>`);
    win.document.close();
  }

  $('refresh').onclick = draw;
  $('csv').onclick = csv;
  $('report').onclick = report;
  draw();
})();
