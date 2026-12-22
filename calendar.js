// Staff calendar (admin.zahabu.co.ke/calendar). Server: calendar.mjs. Month / week / list views, category filters
// (remembered in this browser), event dialog with "this date only" for repeating events, categories, phone feed.
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const dow = d => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;  // Monday 0
  const fmt = (d, o) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', {timeZone: 'UTC', ...o});
  const nbo = () => new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  const COLOR = /^#[0-9a-f]{6}$/i;
  const CREW = 'crew';

  const saved = (() => { try { return JSON.parse(localStorage.getItem('zahabu.cal') || '{}'); } catch { return {}; } })();
  const state = {view: (saved.v === 2 && saved.view) || 'week', hidden: new Set(saved.hidden || []), anchor: nbo(), selected: nbo(),
    today: nbo(), categories: [], items: [], crew: [], tracker: [], from: '', to: ''};
  const remember = () => { try { localStorage.setItem('zahabu.cal', JSON.stringify({v: 2, view: state.view, hidden: [...state.hidden]})); } catch {} };

  async function api(path, method = 'GET', body) {
    const r = await fetch(path, {method, credentials: 'same-origin', headers: body ? {'content-type': 'application/json'} : {}, body: body ? JSON.stringify(body) : undefined});
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(r.status === 403 && !data.error ? 'Please sign in again (reload the page).' : data.error || 'Something went wrong. Please try again.');
    return data;
  }
  const catOf = id => state.categories.find(c => c.id === id);
  const color = id => { const c = catOf(id)?.color; return COLOR.test(c || '') ? c : '#5f6a63'; };
  const visible = it => !state.hidden.has(String(it.categoryId));
  const crewVisible = () => !state.hidden.has(CREW);
  const timeText = it => it.allDay ? (it.endDate ? `until ${fmt(it.endDate, {day: 'numeric', month: 'short'})}` : 'All day') : `${it.startTime}${it.endTime ? '–' + it.endTime : ''}`;
  const chip = p => `<span>${esc(p.name)}${p.role ? ' · ' + esc(p.role) : ''}</span>`;
  const crewColor = w => w.categoryId ? color(w.categoryId) : 'var(--crew)';

  // ---------- Range for the view ----------
  function range() {
    const a = state.anchor;
    if (state.view === 'month') {
      const first = a.slice(0, 8) + '01';
      const start = addDays(first, -dow(first));
      const nextMonth = new Date(Date.UTC(+a.slice(0, 4), +a.slice(5, 7), 1)).toISOString().slice(0, 10);
      const last = addDays(nextMonth, -1);
      return [start, addDays(last, 6 - dow(last))];
    }
    if (state.view === 'week') { const s = weekStart(); return [addDays(s, -1), addDays(s, 6)]; }
    return [a, addDays(a, 59)];
  }
  const weekStart = () => addDays(state.anchor, -dow(state.anchor));
  function title() {
    const [f, t] = range();
    if (state.view === 'month') return fmt(state.anchor, {month: 'long', year: 'numeric'});
    if (state.view === 'week') {
      const a = weekStart(), b = addDays(a, 6);
      if (a.slice(0, 7) === b.slice(0, 7)) return fmt(a, {month: 'long', year: 'numeric'});
      return a.slice(0, 4) === b.slice(0, 4) ? `${fmt(a, {month: 'short'})} – ${fmt(b, {month: 'short', year: 'numeric'})}` : `${fmt(a, {month: 'short', year: 'numeric'})} – ${fmt(b, {month: 'short', year: 'numeric'})}`;
    }
    return `${fmt(f, {day: 'numeric', month: 'short'})} – ${fmt(t, {day: 'numeric', month: 'short', year: 'numeric'})}`;
  }
  function move(step) {
    const a = state.anchor;
    if (state.view === 'month') { const d = new Date(Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1 + step, 1)); state.anchor = d.toISOString().slice(0, 10); }
    else state.anchor = addDays(a, step * (state.view === 'week' ? 7 : 60));
    load();
  }

  // ---------- Loading and drawing ----------
  async function load() {
    const [from, to] = range();
    state.from = from; state.to = to;
    $('title').textContent = title();
    try {
      const d = await api(`/admin/api/calendar?from=${from}&to=${to}`);
      if (state.from !== from) return;  // a newer request is on its way
      Object.assign(state, {categories: d.categories, items: d.items, crew: d.crew, tracker: d.tracker || [], today: d.today, google: d.google || {}});
      showGoogle();
      $('who').textContent = d.email || '';
      draw();
    } catch (e) { $('out').innerHTML = `<p class="message error">${esc(e.message)}</p>`; }
  }
  function byDay() {
    const m = new Map();
    const put = (d, x) => { if (!m.has(d)) m.set(d, []); m.get(d).push(x); };
    for (const it of state.items) {
      if (!visible(it)) continue;
      if (it.endDate) for (let d = it.date; d <= it.endDate; d = addDays(d, 1)) put(d, {kind: 'ev', it});
      else put(it.date, {kind: 'ev', it});
    }
    if (crewVisible()) for (const w of state.crew) put(w.date, {kind: 'crew', w});
    return m;
  }
  function draw() {
    document.querySelectorAll('#views button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === state.view)));
    $('chips').innerHTML = state.categories.map(c => `<button type="button" class="chip" data-k="${c.id}" style="--c:${color(c.id)}" aria-pressed="${!state.hidden.has(String(c.id))}"><i></i>${esc(c.name)}</button>`).join('')
      + `<button type="button" class="chip" data-k="${CREW}" style="--c:var(--crew)" aria-pressed="${crewVisible()}"><i></i>From the Tracker</button>`;
    $('chips').querySelectorAll('.chip').forEach(b => b.onclick = () => { const k = b.dataset.k; state.hidden.has(k) ? state.hidden.delete(k) : state.hidden.add(k); remember(); draw(); });
    const days = byDay();
    if (state.view === 'month') drawMonth(days); else if (state.view === 'week') drawWeek(days); else drawList(days);
  }
  // Month and the week's all-day row: all-day dates as filled bars; timed ones as dot + time + name (like Google).
  const people = it => it.crew.length + (it.tracker?.length || 0);
  const pill = x => {
    if (x.kind === 'crew') return `<button type="button" class="pill fill" data-crew="${x.w.date}" style="--c:${crewColor(x.w)}" title="${esc(`${x.w.eventName || 'Crew booked'} · from the Tracker`)}">${esc(x.w.eventName || 'Crew booked')}${x.w.people.length ? `<small>${x.w.people.length} crew</small>` : ''}</button>`;
    const it = x.it, n = people(it);
    const tip = `${it.title} · ${timeText(it)}${it.place ? ' · ' + it.place : ''}${n ? ` · ${n} working` : ''}`;
    return it.allDay
      ? `<button type="button" class="pill fill" data-ev="${esc(it.key)}" style="--c:${color(it.categoryId)}" title="${esc(tip)}">${esc(it.title)}${n ? `<small>${n} crew</small>` : ''}</button>`
      : `<button type="button" class="pill timed" data-ev="${esc(it.key)}" style="--c:${color(it.categoryId)}" title="${esc(tip)}"><i></i><b>${esc(it.startTime)}</b><span>${esc(it.title)}</span>${n ? `<small>${n} crew</small>` : ''}</button>`;
  };
  function itemRow(x, day) {
    if (x.kind === 'crew') {
      const w = x.w;
      return `<button type="button" class="item crew" data-crew="${w.date}" style="--c:${crewColor(w)}"><span class="t">${esc(w.workType || 'Event')}</span><span class="what"><strong>${esc(w.eventName || 'Crew booked')}</strong><span class="sub">From the Tracker${w.categoryId && catOf(w.categoryId) ? ' · ' + esc(catOf(w.categoryId).name) : ''}${w.status && w.status !== 'Completed' ? ' · ' + esc(w.status) : ''}</span>${w.people.length ? `<span class="work">${w.people.map(chip).join('')}</span>` : ''}</span></button>`;
    }
    const it = x.it, cat = catOf(it.categoryId);
    const multi = it.endDate ? ` · day ${Math.round((Date.parse(day) - Date.parse(it.date)) / 86400000) + 1}` : '';
    return `<button type="button" class="item" data-ev="${esc(it.key)}" style="--c:${color(it.categoryId)}"><span class="t">${esc(timeText(it))}</span><span class="what"><strong>${esc(it.title)}</strong><span class="sub">${esc(cat?.name || '')}${multi}${it.place ? ' · ' + esc(it.place) : ''}${it.repeat !== 'none' ? ' · repeats' : ''}${it.changed ? ' · changed for this date' : ''}</span>${it.crew.length || it.tracker?.length ? `<span class="work">${[...it.crew, ...(it.tracker || [])].map(chip).join('')}</span>` : ''}</span></button>`;
  }
  function dayBlock(d, list, withAdd = true) {
    return `<h2 class="${d === state.today ? 'today' : ''}"><button type="button" class="dayopen" data-open="${d}">${esc(fmt(d, {weekday: 'long', day: 'numeric', month: 'long'}))}</button>${d === state.today ? ' · today' : ''}${withAdd ? `<button class="btn" type="button" data-new="${d}">+ Add</button>` : ''}</h2>`
      + (list?.length ? list.map(x => itemRow(x, d)).join('') : '<p class="none">Nothing yet.</p>');
  }
  const monthOrder = list => list.slice().sort((a, b) => {
    const k = x => x.kind === 'crew' ? [1, ''] : x.it.allDay ? [0, ''] : [2, x.it.startTime || ''];
    const [ka, ta] = k(a), [kb, tb] = k(b); return ka - kb || ta.localeCompare(tb);
  });
  function drawMonth(days) {
    const [from, to] = range();
    const month = state.anchor.slice(0, 7);
    if (state.selected < from || state.selected > to) state.selected = state.today >= from && state.today <= to ? state.today : state.anchor.slice(0, 8) + '01';
    let html = '<div class="month">' + ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div class="dow">${d}</div>`).join('');
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const list = monthOrder(days.get(d) || []);
      const cls = ['day', d.slice(0, 7) !== month ? 'out' : '', d === state.today ? 'today' : '', d === state.selected ? 'sel' : ''].join(' ');
      html += `<div class="${cls}" role="button" tabindex="0" data-day="${d}" aria-label="${esc(fmt(d, {weekday: 'long', day: 'numeric', month: 'long'}))}, ${list.length} item${list.length === 1 ? '' : 's'}"><span class="n">${+d.slice(8)}</span>`
        + list.slice(0, 5).map(pill).join('') + (list.length > 5 ? `<button type="button" class="more" data-open="${d}">+${list.length - 5} more</button>` : '')
        + `<span class="dots">${list.slice(0, 6).map(x => `<i class="dot" style="--c:${x.kind === 'crew' ? crewColor(x.w) : color(x.it.categoryId)}"></i>`).join('')}</span></div>`;
    }
    html += '</div><div class="agenda" id="dayList">' + dayBlock(state.selected, days.get(state.selected)) + '</div>';
    $('out').innerHTML = html;
    $('out').querySelectorAll('[data-day]').forEach(el => {
      const pick = () => { state.selected = el.dataset.day; drawMonth(days); openDay(state.selected); };
      el.onclick = e => { if (!e.target.closest('.pill')) pick(); };
      el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
    });
    wire();
  }
  // Week: a time grid like Google Calendar. All-day dates, multi-day events and Tracker-only dates sit in the top row;
  // timed events are blocks placed by their times (overnight ones carry on into the next morning; no end time = 3 h).
  const HOUR = 44;
  const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const hhmm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  function segments(from, to) {
    const out = [];
    for (const it of state.items) {
      if (it.allDay || !visible(it) || !it.startTime) continue;
      const s = mins(it.startTime);
      let total = it.endTime ? mins(it.endTime) - s : 180;
      if (it.endTime && total <= 0) total += 1440;  // ends after midnight
      if (it.endDate) total = Math.round((Date.parse(it.endDate) - Date.parse(it.date)) / 60000) + (it.endTime ? mins(it.endTime) : 1440) - s;
      for (let day = it.date, start = s, left = total, first = true; left > 0 && day <= to; day = addDays(day, 1), start = 0, first = false) {
        const len = Math.min(left, 1440 - start);
        if (day >= from) out.push({it, day, start, end: start + len, first, last: len === left});
        left -= len;
      }
    }
    return out;
  }
  function packDay(list) {  // side-by-side columns for events that overlap
    list.sort((a, b) => a.start - b.start || b.end - a.end);
    let group = [], groupEnd = -1;
    const flush = () => { const n = Math.max(...group.map(g => g.col)) + 1; group.forEach(g => { g.cols = n; }); group = []; };
    for (const seg of list) {
      if (group.length && seg.start >= groupEnd) flush();
      const used = new Set(group.filter(g => g.end > seg.start).map(g => g.col));
      let c = 0; while (used.has(c)) c++;
      seg.col = c; group.push(seg); groupEnd = Math.max(groupEnd, seg.end);
    }
    if (group.length) flush();
    return list;
  }
  const nowMins = () => { const d = new Date(Date.now() + 3 * 3600000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
  function drawWeek(days) {
    const from = weekStart(), to = addDays(from, 6), dates = [...Array(7)].map((_, i) => addDays(from, i));
    const segs = segments(from, to);
    const allDay = d => (days.get(d) || []).filter(x => x.kind === 'crew' || x.it.allDay);
    let html = '<div class="wk"><div class="wkrow wkhead"><div class="wkgut"></div>' + dates.map(d =>
      `<button type="button" class="wkday${d === state.today ? ' today' : ''}" data-open="${d}"><span class="dn">${esc(fmt(d, {weekday: 'short'}))}</span><span class="dd">${+d.slice(8)}</span></button>`).join('') + '</div>'
      + '<div class="wkrow wkall"><div class="wkgut">All day</div>' + dates.map(d => `<div class="wkcell" data-allday="${d}">${allDay(d).map(pill).join('')}</div>`).join('') + '</div>'
      + `<div class="wkbody" id="wkBody"><div class="wkrow wkgrid" style="height:${24 * HOUR}px"><div class="wkgut">${[...Array(23)].map((_, h) => `<span style="top:${(h + 1) * HOUR}px">${String(h + 1).padStart(2, '0')}:00</span>`).join('')}</div>`;
    for (const d of dates) {
      html += `<div class="wkcol" data-slot="${d}">`;
      for (const g of packDay(segs.filter(x => x.day === d))) {
        const it = g.it, h = (g.end - g.start) * HOUR / 60, short = h < 40;
        const people = [...it.crew, ...(it.tracker || [])].map(p => p.name).join(', ');
        const when = g.first ? `${it.startTime}${it.endTime ? ' – ' + it.endTime : ''}` : `until ${hhmm(g.end)}`;
        html += `<button type="button" class="blk${short ? ' short' : ''}" data-ev="${esc(it.key)}" style="--c:${color(it.categoryId)};top:${g.start * HOUR / 60}px;height:${Math.max(h, 20) - 2}px;left:calc(${g.col / g.cols * 100}% + 1px);width:calc(${100 / g.cols}% - 4px)" title="${esc(`${it.title} · ${when}${it.place ? ' · ' + it.place : ''}`)}">`
          + (short ? `<strong>${esc(it.title)}</strong><span>, ${esc(when)}</span>`
            : `<strong>${esc(it.title)}</strong><span>${esc(when)}</span>${it.place ? `<span>${esc(it.place)}</span>` : ''}${people ? `<span class="ppl">${esc(people)}</span>` : ''}`) + '</button>';
      }
      if (d === state.today) html += `<i class="now" id="nowLine" style="top:${nowMins() * HOUR / 60}px"></i>`;
      html += '</div>';
    }
    $('out').innerHTML = html + '</div></div></div>';
    // Open at the evening's first event (or midday), like Google opens near the working day.
    const body = $('wkBody');
    const first = segs.filter(x => x.first).map(x => x.start);
    body.scrollTop = state.wkScroll ?? Math.max(0, (first.length ? Math.min(...first, 12 * 60) - 60 : 11 * 60) * HOUR / 60);
    body.onscroll = () => { state.wkScroll = body.scrollTop; };
    $('out').querySelectorAll('[data-slot]').forEach(col => col.onclick = e => {
      if (e.target.closest('.blk')) return;
      const r = col.getBoundingClientRect(), h = Math.min(23, Math.max(0, Math.floor((e.clientY - r.top) / HOUR)));
      openEvent(null, col.dataset.slot, `${String(h).padStart(2, '0')}:00`);
    });
    $('out').querySelectorAll('[data-allday]').forEach(c => c.onclick = e => { if (!e.target.closest('.pill')) openEvent(null, c.dataset.allday); });
    wire();
  }
  setInterval(() => { const n = $('nowLine'); if (n) n.style.top = `${nowMins() * HOUR / 60}px`; }, 60000);
  function drawList(days) {
    const keys = [...days.keys()].filter(d => d >= state.from && d <= state.to).sort();
    $('out').innerHTML = '<div class="agenda">' + (keys.length ? keys.map(d => dayBlock(d, days.get(d), false)).join('') : '<p class="message">Nothing in these 60 days.</p>') + '</div>';
    wire();
  }
  function wire() {
    $('out').querySelectorAll('[data-ev]').forEach(b => b.onclick = e => { e.stopPropagation(); const it = state.items.find(i => i.key === b.dataset.ev); it?.google ? openDay(it.date) : openEvent(it); });
    $('out').querySelectorAll('[data-crew]').forEach(b => b.onclick = e => { e.stopPropagation(); openDay(b.dataset.crew); });
    $('out').querySelectorAll('[data-open]').forEach(b => b.onclick = e => { e.stopPropagation(); openDay(b.dataset.open); });
    $('out').querySelectorAll('[data-new]').forEach(b => b.onclick = () => openEvent(null, b.dataset.new));
  }

  // ---------- Event dialog ----------
  let editing = null;  // {item, series} or null for new
  function crewRow(p = {name: '', role: ''}) {
    const row = document.createElement('div');
    row.className = 'crewrow';
    row.innerHTML = `<input maxlength="80" placeholder="Name" aria-label="Name" value="${esc(p.name)}"><input maxlength="60" placeholder="Role" aria-label="Role" list="roles" value="${esc(p.role)}"><button type="button" aria-label="Remove">×</button>`;
    row.querySelector('button').onclick = () => row.remove();
    $('crewRows').append(row);
  }
  const readCrew = () => [...$('crewRows').children].map(r => ({name: r.children[0].value.trim(), role: r.children[1].value.trim()})).filter(p => p.name || p.role);
  function syncForm() {
    const allDay = $('fAllDay').checked, rep = $('fRepeat').value, dateOnly = editing?.item && editing.series.repeat !== 'none' && scope() === 'date';
    $('timesWrap').hidden = allDay;
    $('untilWrap').hidden = rep === 'none';
    $('lastDayWrap').hidden = rep !== 'none';
    document.querySelectorAll('#evForm .series').forEach(el => { el.hidden = dateOnly; });
    $('fCat').disabled = Boolean(dateOnly);
    $('skips').hidden = dateOnly || !editing?.series?.skipped?.length;
    $('evUndo').hidden = !(dateOnly && editing.item.changed);
    $('evDelete').textContent = dateOnly ? 'Cancel this date' : editing?.series?.repeat !== 'none' ? 'Delete every date' : 'Delete';
  }
  const scope = () => document.querySelector('input[name=scope]:checked')?.value || 'all';
  function fill(v) {
    $('fTitle').value = v.title || ''; $('fPlace').value = v.place || ''; $('fNotes').value = v.notes || '';
    $('fDate').value = v.startDate || ''; $('fEnd').value = v.endDate || '';
    $('fAllDay').checked = v.allDay !== false; $('fStart').value = v.startTime || ''; $('fFinish').value = v.endTime || '';
    $('fRepeat').value = v.repeat || 'none'; $('fUntil').value = v.repeatUntil || '';
    $('crewRows').innerHTML = ''; (v.crew?.length ? v.crew : [{}]).forEach(crewRow);
  }
  async function openEvent(item, date, time) {
    if (document.documentElement.classList.contains('viewonly')) { if (item) openDay(item.date); return; }
    $('evErr').textContent = ''; $('evMeta').textContent = '';
    $('fCat').innerHTML = state.categories.filter(c => c.id !== state.google?.categoryId).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    if (!item) {
      editing = null;
      $('evHead').textContent = 'New event'; $('scope').hidden = true; $('evDelete').hidden = true;
      fill({startDate: date || state.selected || state.today});
      $('fCat').value = state.categories.find(c => c.id !== state.google?.categoryId)?.id ?? '';
      if (time) { $('fAllDay').checked = false; $('fStart').value = time; }
      syncForm(); $('evDialog').showModal(); $('fTitle').focus();
      return;
    }
    let series;
    try { series = (await api(`/admin/api/calendar/events/${encodeURIComponent(item.eventId)}`)).event; }
    catch (e) { alertBox(e.message); return; }
    editing = {item, series};
    $('evHead').textContent = item.title;
    $('scope').hidden = series.repeat === 'none';
    $('scopeDate').textContent = `This date only (${fmt(item.date, {weekday: 'short', day: 'numeric', month: 'short'})})`;
    document.querySelector('input[name=scope][value=date]').checked = true;
    $('evDelete').hidden = false;
    $('fCat').value = series.categoryId;
    showScope();
    $('evMeta').textContent = series.updatedBy ? `Last changed by ${series.updatedBy}${series.updatedAt ? ' on ' + fmt(series.updatedAt.slice(0, 10), {day: 'numeric', month: 'short', year: 'numeric'}) : ''}.` : '';
    $('skips').innerHTML = series.skipped?.length ? `<span class="fine">Cancelled dates:</span>` + series.skipped.map(d => `<button type="button" data-restore="${d}">${esc(fmt(d, {day: 'numeric', month: 'short'}))} · bring back</button>`).join('') : '';
    $('skips').querySelectorAll('[data-restore]').forEach(b => b.onclick = async () => {
      try { await api(`/admin/api/calendar/events/${encodeURIComponent(series.id)}/dates/${b.dataset.restore}`, 'DELETE'); b.remove(); load(); } catch (e) { $('evErr').textContent = e.message; }
    });
    $('evDialog').showModal();
  }
  function showScope() {
    const {item, series} = editing;
    // "This date only" shows the date's own details; "Every date" shows the series.
    if (series.repeat !== 'none' && scope() === 'date') fill({...series, title: item.title, allDay: item.allDay, startTime: item.startTime, endTime: item.endTime, place: item.place, notes: item.notes, crew: item.crew});
    else fill(series);
    syncForm();
  }
  document.querySelectorAll('input[name=scope]').forEach(r => r.onchange = showScope);
  $('fAllDay').onchange = syncForm; $('fRepeat').onchange = syncForm;
  $('addPerson').onclick = () => { crewRow(); $('crewRows').lastElementChild.firstElementChild.focus(); };
  $('evCancel').onclick = () => $('evDialog').close();
  function formValue() {
    return {title: $('fTitle').value, categoryId: Number($('fCat').value), place: $('fPlace').value, notes: $('fNotes').value,
      startDate: $('fDate').value, endDate: $('fRepeat').value === 'none' ? $('fEnd').value || null : null,
      allDay: $('fAllDay').checked, startTime: $('fStart').value, endTime: $('fFinish').value,
      repeat: $('fRepeat').value, repeatUntil: $('fRepeat').value === 'none' ? null : $('fUntil').value || null, crew: readCrew()};
  }
  async function busy(btn, fn) {
    btn.disabled = true; $('evErr').textContent = '';
    try { await fn(); } catch (e) { $('evErr').textContent = e.message; } finally { btn.disabled = false; }
  }
  $('evForm').onsubmit = e => {
    e.preventDefault();
    busy($('evSave'), async () => {
      const v = formValue();
      if (!v.title.trim()) throw new Error('Give the event a name.');
      if (!editing) await api('/admin/api/calendar/events', 'POST', v);
      else if (editing.series.repeat !== 'none' && scope() === 'date') {
        const {title, allDay, startTime, endTime, place, notes, crew} = v;
        await api(`/admin/api/calendar/events/${encodeURIComponent(editing.series.id)}/dates/${editing.item.date}`, 'PUT', {title, allDay, startTime, endTime, place, notes, crew});
      } else await api(`/admin/api/calendar/events/${encodeURIComponent(editing.series.id)}`, 'PUT', v);
      $('evDialog').close();
      if (!editing) { state.selected = v.startDate; if (v.startDate < state.from || v.startDate > state.to) state.anchor = v.startDate; }
      load();
    });
  };
  $('evDelete').onclick = () => busy($('evDelete'), async () => {
    const {item, series} = editing;
    if (series.repeat !== 'none' && scope() === 'date') {
      await api(`/admin/api/calendar/events/${encodeURIComponent(series.id)}/dates/${item.date}`, 'PUT', {skipped: true});
    } else {
      if (!confirm(series.repeat !== 'none' ? `Delete “${series.title}” on every date? This can’t be undone.` : `Delete “${series.title}”? This can’t be undone.`)) return;
      await api(`/admin/api/calendar/events/${encodeURIComponent(series.id)}`, 'DELETE');
    }
    $('evDialog').close(); load();
  });
  $('evUndo').onclick = () => busy($('evUndo'), async () => {
    await api(`/admin/api/calendar/events/${encodeURIComponent(editing.series.id)}/dates/${editing.item.date}`, 'DELETE');
    $('evDialog').close(); load();
  });

  // ---------- Day pop-up: the date's events (with details), then the Tracker's record ----------
  function openDay(d) {
    const covers = it => it.endDate ? it.date <= d && d <= it.endDate : it.date === d;
    const evs = state.items.filter(covers), loose = state.crew.filter(w => w.date === d), tech = state.tracker.filter(w => w.date === d);
    $('dayHead').textContent = fmt(d, {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}) + (d === state.today ? ' · today' : '');
    const card = it => {
      const cat = catOf(it.categoryId);
      const meta = [it.google ? 'From Google Calendar' : cat?.name, timeText(it), it.place, it.repeat !== 'none' ? `repeats ${it.repeat === 'monthly' ? 'monthly' : it.repeat === 'fortnightly' ? 'every 2 weeks' : 'weekly'}` : '', it.changed ? 'changed for this date' : ''].filter(Boolean);
      return `<div class="ev" style="--c:${color(it.categoryId)}"><div class="top"><strong>${esc(it.title)}</strong>${it.google ? '' : `<button class="btn" type="button" data-edit="${esc(it.key)}">Edit</button>`}</div>
        <div class="meta">${meta.map(esc).join(' · ')}</div>${it.notes ? `<div class="notes">${esc(it.notes)}</div>` : ''}
        ${it.crew.length ? `<div class="work"><b class="lbl">Working:</b> ${it.crew.map(chip).join('')}</div>` : ''}</div>`;
    };
    const trackerCard = w => `<div class="ev" style="--c:${crewColor(w)}"><div class="top"><strong>${esc(w.eventName || 'Crew booked')}</strong></div><div class="meta">From the Tracker · ${esc(w.workType || 'Event')}</div></div>`;
    $('dayEvents').innerHTML = evs.length || loose.length ? evs.map(card).join('') + loose.map(trackerCard).join('') : '<p class="none">Nothing on the calendar for this date.</p>';
    const lead = w => w.people.filter(p => p.role === 'Lead tech').map(p => p.name), sup = w => w.people.filter(p => p.role !== 'Lead tech').map(p => p.name);
    $('dayTech').innerHTML = tech.length ? tech.map(w => `<dl class="tk">
        <dt>Event</dt><dd>${esc(w.eventName || '—')}</dd>
        <dt>Type</dt><dd>${esc(w.workType || '—')}${w.status ? ' · ' + esc(w.status) : ''}</dd>
        <dt>Lead tech</dt><dd>${lead(w).map(esc).join(', ') || '—'}</dd>
        <dt>Support</dt><dd>${sup(w).map(esc).join(', ') || '—'}</dd>
        ${w.notes ? `<dt>Notes</dt><dd>${esc(w.notes)}</dd>` : ''}
        ${w.approvedBy ? `<dt>Approved by</dt><dd>${esc(w.approvedBy)}</dd>` : ''}</dl>`).join('')
      : `<p class="none">No crew logged in the Tracker for this date.</p>`;
    $('dayEvents').querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { $('dayDialog').close(); openEvent(state.items.find(i => i.key === b.dataset.edit)); });
    $('dayAdd').onclick = () => { $('dayDialog').close(); openEvent(null, d); };
    if (!$('dayDialog').open) $('dayDialog').showModal();
  }

  // ---------- Categories ----------
  function drawCats() {
    $('catRows').innerHTML = state.categories.map((c, i) => `<div class="catrow" data-id="${c.id}"><input type="color" value="${esc(color(c.id))}" aria-label="Colour"><input type="text" maxlength="40" value="${esc(c.name)}" aria-label="Name"><button type="button" data-mv="-1" aria-label="Move up" ${i ? '' : 'disabled'}>↑</button><button type="button" data-mv="1" aria-label="Move down" ${i < state.categories.length - 1 ? '' : 'disabled'}>↓</button><button type="button" data-del aria-label="Delete">×</button></div>`).join('');
    $('catRows').querySelectorAll('.catrow').forEach(row => {
      const id = Number(row.dataset.id), [col, name] = row.querySelectorAll('input');
      const save = async (extra = {}) => {
        $('catErr').textContent = '';
        try { state.categories = (await api(`/admin/api/calendar/categories/${id}`, 'PUT', {name: name.value, color: col.value, ...extra})).categories; draw(); return true; }
        catch (e) { $('catErr').textContent = e.message; return false; }
      };
      col.onchange = () => save(); name.onchange = () => save();
      row.querySelectorAll('[data-mv]').forEach(b => b.onclick = async () => {
        const list = state.categories.slice(), i = list.findIndex(c => c.id === id), j = i + Number(b.dataset.mv);
        if (j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
        $('catErr').textContent = '';
        try {
          for (const [k, c] of list.entries()) if (c.sort !== k + 1) state.categories = (await api(`/admin/api/calendar/categories/${c.id}`, 'PUT', {name: c.name, color: c.color, sort: k + 1})).categories;
        } catch (e) { $('catErr').textContent = e.message; }
        drawCats(); draw();
      });
      row.querySelector('[data-del]').onclick = async () => {
        $('catErr').textContent = '';
        try { state.categories = (await api(`/admin/api/calendar/categories/${id}`, 'DELETE')).categories; drawCats(); draw(); }
        catch (e) { $('catErr').textContent = e.message; }
      };
    });
  }
  $('catsBtn').onclick = () => { $('catErr').textContent = ''; drawCats(); $('catDialog').showModal(); };
  $('newCat').onclick = async () => {
    $('catErr').textContent = '';
    try { state.categories = (await api('/admin/api/calendar/categories', 'POST', {name: $('newName').value, color: $('newColor').value})).categories; $('newName').value = ''; drawCats(); draw(); }
    catch (e) { $('catErr').textContent = e.message; }
  };
  $('newName').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('newCat').click(); } };

  // ---------- Phone feed ----------
  function showFeed(url) { $('feedUrl').value = url; $('feedWebcal').href = url.replace(/^https?:/, 'webcal:'); }
  $('feedBtn').onclick = async () => {
    $('feedErr').textContent = ''; $('feedUrl').value = 'Loading…';
    $('feedDialog').showModal();
    try { showFeed((await api('/admin/api/calendar/feed')).url); } catch (e) { $('feedErr').textContent = e.message; }
  };
  $('feedCopy').onclick = async () => { try { await navigator.clipboard.writeText($('feedUrl').value); $('feedCopy').textContent = 'Copied'; setTimeout(() => { $('feedCopy').textContent = 'Copy'; }, 1500); } catch { $('feedUrl').select(); } };
  $('feedRenew').onclick = async () => {
    if (!confirm('Make a new link? The old one stops working, and everyone who added it has to add the new one.')) return;
    try { showFeed((await api('/admin/api/calendar/feed/renew', 'POST')).url); } catch (e) { $('feedErr').textContent = e.message; }
  };

  // ---------- Google Calendar ----------
  const ago = iso => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
  function googleText(g) {
    if (!g.connected) return 'Not connected yet.';
    const parts = [];
    if (g.syncedAt) parts.push(`Connected. ${g.count} date${g.count === 1 ? '' : 's'} from the last 90 days and the next 13 months. Last change picked up ${ago(g.syncedAt)}${g.checkedAt ? `, checked ${ago(g.checkedAt)}` : ''}.`);
    else parts.push('Connected, waiting for the first sync.');
    return parts.join(' ');
  }
  function showGoogle() {
    const g = state.google || {};
    const stale = g.connected && g.checkedAt && Date.now() - Date.parse(g.checkedAt) > 2 * 3600000;
    $('gWarn').hidden = !(g.connected && (g.error || stale));
    if (!$('gWarn').hidden) $('gWarn').textContent = `Google Calendar: ${g.error || `last checked ${ago(g.checkedAt)}`}. Open “Google Calendar” above and press Sync now.`;
    $('gState').textContent = googleText(g);
    $('gErr').textContent = g.connected && g.error ? g.error : '';
    $('gSync').hidden = !g.connected;
  }
  $('gBtn').onclick = () => { showGoogle(); $('gDialog').showModal(); };
  $('gSync').onclick = async () => {
    $('gSync').disabled = true; $('gErr').textContent = ''; $('gState').textContent = 'Reading Google Calendar…';
    try { state.google = (await api('/admin/api/calendar/google/sync', 'POST')).google; showGoogle(); load(); }
    catch (e) { $('gErr').textContent = e.message; showGoogle(); }
    finally { $('gSync').disabled = false; }
  };

  function alertBox(msg) { $('out').insertAdjacentHTML('afterbegin', `<p class="message error">${esc(msg)}</p>`); }

  // ---------- Toolbar ----------
  $('prev').onclick = () => { state.wkScroll = undefined; move(-1); }; $('next').onclick = () => { state.wkScroll = undefined; move(1); };
  $('todayBtn').onclick = () => { state.anchor = state.today; state.selected = state.today; load(); };
  document.querySelectorAll('#views button').forEach(b => b.onclick = () => { state.view = b.dataset.v; state.anchor = state.view === 'list' ? (state.selected || state.today) : state.anchor; remember(); load(); });
  $('add').onclick = () => openEvent(null);
  load();
})();
