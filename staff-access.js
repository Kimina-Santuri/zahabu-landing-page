// Every staff page at admin.zahabu.co.ke loads this: it asks who's signed in (/admin/api/me), hides menu tabs they
// can't use, adds Users (with the number of people waiting) for admins, and on a view-only tab marks the page
// (class "viewonly" on <html>) and shows a note. The server enforces all of it; this only tidies the screen.
(async function () {
  const tabOf = path => path === '/' || path === '/overview' ? 'overview' : path.startsWith('/tracker') ? 'tracker' : path.startsWith('/inventory') ? 'inventory'
    : path.startsWith('/users') ? 'users' : (path.match(/^\/(calendar|stories|photos|messages)/) || [])[1] || null;
  let me;
  try { const r = await fetch('/admin/api/me', {credentials: 'same-origin'}); if (!r.ok) return; me = await r.json(); } catch { return; }
  window.zahabuMe = me;
  const nav = document.querySelector('nav.nav, nav.snav');
  if (nav) {
    nav.querySelectorAll('a').forEach(a => { let t; try { t = tabOf(new URL(a.href, location.href).pathname); } catch {} if (t && t !== 'users' && !me.tabs[t]) a.remove(); });
    if (me.admin && !nav.querySelector('a[href$="/users"]')) {
      const a = document.createElement('a');
      a.href = 'https://admin.zahabu.co.ke/users';
      a.textContent = 'Users';
      if (me.pending) { const b = document.createElement('span'); b.className = 'zbadge'; b.textContent = me.pending; b.title = `${me.pending} waiting for approval`; a.append(' ', b); }
      if (location.pathname.startsWith('/users')) a.setAttribute('aria-current', 'page');
      nav.append(a);
    }
  }
  if (!me.staff) document.documentElement.classList.add('outsider');
  const here = tabOf(location.pathname);
  if (here && here !== 'users' && me.tabs[here] === 'view') {
    document.documentElement.classList.add('viewonly');
    const note = document.createElement('p');
    note.className = 'zviewonly';
    note.textContent = 'View only: you can look around this tab, but not change anything.';
    (document.querySelector('main') || document.body).prepend(note);
    document.dispatchEvent(new Event('zahabu:viewonly'));
  }
  const st = document.createElement('style');
  st.textContent = '.zbadge{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#a3312b;color:#fff;font-size:11px;letter-spacing:0}'
    + '.zviewonly{background:#fff7e6;border:1px solid #e7c98b;color:#6b4e12;border-radius:12px;padding:10px 14px;margin:0 0 16px;font-size:14px}';
  document.head.append(st);
})();
