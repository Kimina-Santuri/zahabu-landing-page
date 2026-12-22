// Users tab (admin.zahabu.co.ke/users): approve outside people and choose None / View / Edit per tab. Server: access.mjs.
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const day = iso => iso ? new Date(iso).toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi'}) : '';
  let TABS = [];
  async function api(path, method = 'GET', body) {
    const r = await fetch(path, {method, credentials: 'same-origin', headers: body ? {'content-type': 'application/json'} : {}, body: body ? JSON.stringify(body) : undefined});
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
    return d;
  }
  const tabSelects = (tabs = {}) => TABS.map(([id, name]) => `<label>${esc(name)}<select data-tab="${id}" class="${tabs[id] || ''}"><option value="none">None</option><option value="view"${tabs[id] === 'view' ? ' selected' : ''}>View</option><option value="edit"${tabs[id] === 'edit' ? ' selected' : ''}>Edit</option></select></label>`).join('');
  const readTabs = el => Object.fromEntries([...el.querySelectorAll('select[data-tab]')].map(s => [s.dataset.tab, s.value]));
  const colour = el => el.querySelectorAll('select[data-tab]').forEach(s => { s.onchange = () => { s.className = s.value === 'none' ? '' : s.value; }; });
  const who = u => `<div class="top"><span class="name">${esc(u.name || u.email)}</span>${u.name ? `<span class="mail">${esc(u.email)}</span>` : ''}${u.organisation ? `<span class="meta">${esc(u.organisation)}</span>` : ''}</div>`;

  async function load() {
    $('err').textContent = '';
    let d;
    try { d = await api('/admin/api/users'); } catch (e) { $('err').textContent = e.message; return; }
    TABS = d.tabs;
    if ($('who')) $('who').textContent = d.email;
    const pending = d.users.filter(u => u.status === 'pending'), approved = d.users.filter(u => u.status === 'approved'), declined = d.users.filter(u => u.status === 'declined');
    $('nPending').textContent = pending.length ? `(${pending.length})` : ''; $('nApproved').textContent = approved.length ? `(${approved.length})` : ''; $('nDeclined').textContent = declined.length ? `(${declined.length})` : '';
    $('pending').innerHTML = pending.length ? pending.map(u => `<div class="person" data-email="${esc(u.email)}">${who(u)}<div class="meta">Asked ${esc(day(u.requestedAt))}</div>${u.reason ? `<div class="why">${esc(u.reason)}</div>` : ''}
      <div class="tabs">${tabSelects({})}</div><div class="acts"><button class="btn primary" data-do="approve">Approve</button><button class="btn danger" data-do="decline">Decline</button><span class="err"></span></div></div>`).join('') : '<p class="none">No one is waiting.</p>';
    $('approved').innerHTML = approved.length ? approved.map(u => `<div class="person" data-email="${esc(u.email)}">${who(u)}<div class="meta">Approved ${esc(day(u.decidedAt))}${u.decidedBy ? ' by ' + esc(u.decidedBy) : ''}${u.lastSeen ? ' · last here ' + esc(day(u.lastSeen)) : ' · not been in yet'}</div>
      <div class="tabs">${tabSelects(u.tabs)}</div><div class="acts"><button class="btn primary" data-do="save">Save</button><button class="btn danger" data-do="remove">Remove access</button><span class="err"></span><span class="ok"></span></div></div>`).join('') : '<p class="none">No outside people yet.</p>';
    $('declined').innerHTML = declined.length ? declined.map(u => `<div class="person" data-email="${esc(u.email)}">${who(u)}<div class="meta">Declined ${esc(day(u.decidedAt))}${u.decidedBy ? ' by ' + esc(u.decidedBy) : ''}</div>
      <div class="acts"><button class="btn" data-do="remove">Forget (lets them ask again)</button><span class="err"></span></div></div>`).join('') : '<p class="none">None.</p>';
    $('admins').innerHTML = d.admins.map(a => `<div class="adminrow"><span>${esc(a)}${a === d.email ? ' (you)' : ''}</span>${a === d.email ? '' : `<button class="btn danger" data-admin="${esc(a)}">Remove</button>`}</div>`).join('');
    $('addTabs').innerHTML = tabSelects({});
    document.querySelectorAll('.person, #addForm').forEach(colour);
    document.querySelectorAll('[data-do]').forEach(b => b.onclick = () => act(b));
    document.querySelectorAll('[data-admin]').forEach(b => b.onclick = async () => {
      if (!confirm(`Remove ${b.dataset.admin} as an admin? They keep their staff access.`)) return;
      try { await api(`/admin/api/admins/${encodeURIComponent(b.dataset.admin)}`, 'DELETE'); load(); } catch (e) { $('err').textContent = e.message; }
    });
  }
  async function act(b) {
    const box = b.closest('.person'), email = box.dataset.email, err = box.querySelector('.err'), ok = box.querySelector('.ok');
    err.textContent = ''; if (ok) ok.textContent = '';
    const path = `/admin/api/users/${encodeURIComponent(email)}`;
    b.disabled = true;
    try {
      if (b.dataset.do === 'approve' || b.dataset.do === 'save') {
        await api(path, 'PUT', {status: 'approved', tabs: readTabs(box)});
        if (b.dataset.do === 'save') { ok.textContent = 'Saved.'; b.disabled = false; return; }
      } else if (b.dataset.do === 'decline') {
        if (!confirm(`Decline ${email}? They won’t be able to ask again unless you forget them.`)) { b.disabled = false; return; }
        await api(path, 'PUT', {status: 'declined', tabs: {}});
      } else if (b.dataset.do === 'remove') {
        if (!confirm(`Remove ${email}? They lose access straight away and would have to ask again.`)) { b.disabled = false; return; }
        await api(path, 'DELETE');
      }
      load();
    } catch (e) { err.textContent = e.message; b.disabled = false; }
  }
  $('addForm').onsubmit = async e => {
    e.preventDefault(); $('addOk').textContent = ''; $('err').textContent = '';
    try {
      await api(`/admin/api/users/${encodeURIComponent($('addEmail').value.trim().toLowerCase())}`, 'PUT', {status: 'approved', name: $('addName').value, tabs: readTabs($('addForm'))});
      $('addEmail').value = ''; $('addName').value = ''; await load(); $('addOk').textContent = 'Added.';
    } catch (x) { $('err').textContent = x.message; }
  };
  $('adminForm').onsubmit = async e => {
    e.preventDefault(); $('err').textContent = '';
    try { await api('/admin/api/admins', 'POST', {email: $('adminEmail').value.trim()}); $('adminEmail').value = ''; load(); } catch (x) { $('err').textContent = x.message; }
  };
  load();
})();
