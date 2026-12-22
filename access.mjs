// Who may use which staff tab at admin.zahabu.co.ke (migration 0017). Zahabu staff (@zahabu.co.ke, Zoho sign-in) get
// every tab. Anyone else signs in with an email code (Cloudflare Access one-time PIN), asks for access, and an admin
// approves them with a level per tab: none, view (looking only: anything but GET/HEAD is refused) or edit.
// Admins (access_users.is_admin, Zahabu addresses only) manage this on the Users tab (/users).

export const TABS = [['overview', 'Overview'], ['calendar', 'Calendar'], ['stories', 'Stories'], ['photos', 'Photos'], ['messages', 'Messages'], ['tracker', 'Tracker'], ['inventory', 'Inventory']];
const TAB_IDS = TABS.map(t => t[0]);
const HOME = {overview: '/overview', calendar: '/calendar', stories: '/stories', photos: '/photos', messages: '/messages', tracker: '/tracker/', inventory: '/inventory/'};
const LEVELS = ['none', 'view', 'edit'];
const STAFF_DOMAIN = '@zahabu.co.ke';
const SHARED = new Set(['/start', '/admin/logo.png', '/admin/Futura-Regular.ttf', '/admin/favicon.ico', '/admin/staff-access.js', '/admin/api/me', '/admin/api/access-request']);

// The tab a path on admin.zahabu.co.ke belongs to; 'shared' for files every signed-in person needs; 'users' for the
// Users tab; null for anything not listed (Zahabu staff only).
export function tabFor(path) {
  if (SHARED.has(path)) return 'shared';
  if (path === '/users' || path === '/admin/users.js' || path.startsWith('/admin/api/users') || path.startsWith('/admin/api/admins')) return 'users';
  // The phone-calendar link is one private link for all staff: whoever has it keeps reading, so staff only.
  if (path.startsWith('/admin/api/calendar/feed')) return null;
  if (path.startsWith('/tracker/')) return 'tracker';
  if (path.startsWith('/inventory/')) return 'inventory';
  if (['/', '/overview', '/admin/overview', '/admin/overview.js', '/admin/api/overview', '/admin/api/cloudflare'].includes(path)) return 'overview';
  if (['/calendar', '/admin/calendar', '/admin/calendar.js'].includes(path) || path.startsWith('/admin/api/calendar')) return 'calendar';
  if (['/stories', '/admin/stories', '/admin/stories.js', '/admin/mix-encoder.js'].includes(path) || path.startsWith('/admin/stories/')
    || path.startsWith('/admin/api/stor') || path.startsWith('/admin/api/subscribers') || path.startsWith('/admin/api/mixes')) return 'stories';
  if (['/photos', '/admin', '/admin/', '/admin/index.html', '/admin/admin.js'].includes(path) || path.startsWith('/admin/api/photos') || path.startsWith('/admin/media/')) return 'photos';
  if (['/messages', '/admin/messages', '/admin/messages.js'].includes(path) || path.startsWith('/admin/api/messages') || path.startsWith('/admin/vendors/') || path.startsWith('/admin/vendor-media/')) return 'messages';
  return null;
}

const isStaff = (email, env) => email.endsWith(STAFF_DOMAIN) || (env.LOCAL_DEV && email === 'preview@localhost');
export function cleanTabs(t) {
  const out = {};
  if (t && typeof t === 'object') for (const id of TAB_IDS) if (LEVELS.includes(t[id]) && t[id] !== 'none') out[id] = t[id];
  return out;
}
const parseTabs = s => { try { return cleanTabs(JSON.parse(s || '{}')); } catch { return {}; } };

export async function who(env, email) {
  email = String(email || '').toLowerCase();
  const row = await env.DB.prepare('SELECT * FROM access_users WHERE email = ?').bind(email).first().catch(() => null);
  const staff = isStaff(email, env);
  const admin = Boolean(row?.is_admin && row.status === 'approved' && staff) || (env.LOCAL_DEV && email === 'preview@localhost');
  const status = staff ? 'approved' : row?.status || 'none';
  const tabs = staff ? Object.fromEntries(TAB_IDS.map(id => [id, 'edit'])) : status === 'approved' ? parseTabs(row.tabs) : {};
  return {email, staff, admin, status, tabs, row};
}
export const level = (user, tab) => user.tabs[tab] || 'none';
export const firstTab = user => TAB_IDS.find(id => level(user, id) !== 'none');
export const homeOf = user => HOME[firstTab(user)];
const now = () => new Date().toISOString();
const sameOrigin = (request, url) => request.headers.get('origin') === url.origin && request.headers.get('sec-fetch-site') !== 'cross-site';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const str = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const json = (v, status = 200) => Response.json(v, {status, headers: {'Cache-Control': 'no-store'}});
async function readJson(request) {
  if (!request.headers.get('content-type')?.includes('application/json')) return null;
  try { return JSON.parse(await request.text()); } catch { return null; }
}

// ---------- Pages for people without (full) access ----------
function page(title, body, status = 200) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} · Zahabu</title><link rel="icon" href="/admin/favicon.ico">
<style>@font-face{font-family:Futura;src:url("/admin/Futura-Regular.ttf") format("truetype");font-display:swap}
*{box-sizing:border-box;margin:0;padding:0}body{font-family:Futura,Arial,sans-serif;color:#141814;background:#f3f5f2;line-height:1.5;min-height:100vh;display:grid;place-items:center;padding:24px}
.card{background:#fff;border:1px solid rgba(20,24,20,.16);border-radius:18px;padding:28px;width:min(640px,100%);display:grid;gap:14px}
img{width:110px}h1{font-weight:normal;font-size:24px;text-transform:uppercase;letter-spacing:.02em}p{color:#5f6a63;font-size:15px}
label{display:grid;gap:4px;font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#5f6a63}
input,textarea{font:inherit;font-size:16px;letter-spacing:0;text-transform:none;color:#141814;padding:10px 12px;border:1px solid rgba(20,24,20,.16);border-radius:10px;width:100%}
textarea{min-height:90px;resize:vertical}.btn{display:inline-flex;justify-content:center;padding:11px 18px;border-radius:999px;border:1px solid #141814;background:#141814;color:#fff;font:inherit;font-size:12px;letter-spacing:.1em;text-transform:uppercase;text-decoration:none;cursor:pointer}
.btn.plain{background:#fff;color:#141814}.row{display:flex;gap:8px;flex-wrap:wrap}.err{color:#a3312b;font-size:14px}.kicker{font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#2f5d3a}h2{font-weight:normal;font-size:14px;letter-spacing:.12em;text-transform:uppercase}form{display:grid;gap:12px}.box{border-top:1px solid rgba(20,24,20,.16);padding-top:16px;display:grid;gap:10px}.tools{list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(135px,1fr));gap:8px}.tools li{background:#f3f5f2;border-radius:10px;padding:9px 11px;display:grid;font-size:14px}.tools span{color:#5f6a63;font-size:13px}.links a{display:inline-block;margin:0 10px 6px 0;color:#141814}</style></head>
<body><main class="card"><img src="/admin/logo.png" alt="ZAHABU">${body}</main></body></html>`, {status, headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff'}});
}
const signOut = '<a class="btn plain" href="/cdn-cgi/access/logout">Sign out</a>';
export function waitingPage(user) {
  const r = user.row;
  if (user.status === 'pending') return page('Waiting for approval', `<h1>Waiting for approval</h1><p>Thanks${r?.name ? ', ' + esc(r.name) : ''}. Your request to use Zahabu’s staff tools (as ${esc(user.email)}) is with the team. You’ll be able to come in once it’s approved: try this page again later.</p><div class="row">${signOut}</div>`, 403);
  if (user.status === 'declined') return page('No access', `<h1>No access</h1><p>${esc(user.email)} hasn’t been given access to Zahabu’s staff tools. If you think that’s a mistake, contact the Zahabu team.</p><div class="row">${signOut}</div>`, 403);
  const tools = [['Calendar', 'Events, weekly nights and who’s working them'], ['Tracker', 'Crew work dates and tech details'], ['Inventory', 'Sound, light and stage gear'],
    ['Stories', 'Articles, mixes and the newsletter'], ['Photos', 'Event photos sent in by guests'], ['Messages', 'Enquiries from vendors and partners'], ['Overview', 'Visits, reads and sign-ups']];
  return page('Welcome', `<p class="kicker">Staff tools</p><h1>Welcome to Zahabu</h1>
<p>This is where the Zahabu team plans events, books crew, keeps track of gear and runs Stories. People working with us (sound and light crews, vendors, partners) can be given some of it.</p>
<ul class="tools">${tools.map(([n, d]) => `<li><b>${n}</b><span>${d}</span></li>`).join('')}</ul>
<div class="box"><h2>Working with us? Ask for access</h2><p>You’re signed in as <b>${esc(user.email)}</b>. Tell us who you are and what you need; the team will choose what you can see and let you in.</p>
<form id="f"><label>Your name<input name="name" maxlength="80" required autocomplete="name"></label><label>Organisation (optional)<input name="organisation" maxlength="120" autocomplete="organization"></label><label>What do you need access to, and why?<textarea name="reason" maxlength="1000" required placeholder="e.g. We run sound on Fridays and need the calendar and the Tracker."></textarea></label><p class="err" id="err" role="alert"></p><div class="row"><button class="btn">Send request</button></div></form></div>
<div class="box"><h2>On the Zahabu team?</h2><p>Sign out and sign in again with <b>Zoho</b> using your @zahabu.co.ke address. You’ll have everything straight away.</p><div class="row">${signOut}</div></div>
<script>document.getElementById('f').onsubmit=async e=>{e.preventDefault();const f=e.target,b=f.querySelector('button');b.disabled=true;document.getElementById('err').textContent='';
try{const r=await fetch('/admin/api/access-request',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:f.name.value,organisation:f.organisation.value,reason:f.reason.value})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Something went wrong. Please try again.');location.reload();}
catch(x){document.getElementById('err').textContent=x.message;b.disabled=false;}};</script>`, 403);
}
export function noTabPage(user, tab) {
  const label = Object.fromEntries(TABS)[tab] || 'this page';
  const links = TABS.filter(([id]) => level(user, id) !== 'none').map(([id, name]) => `<a href="${HOME[id]}">${esc(name)}</a>`).join('');
  return page('Not available', `<h1>Not available</h1><p>Your access (${esc(user.email)}) doesn’t include ${esc(label)}.${links ? ' You can use:' : ''}</p>${links ? `<p class="links">${links}</p>` : ''}<div class="row">${signOut}</div>`, 403);
}

// ---------- API ----------
// /admin/api/me and /admin/api/access-request: any signed-in person. /admin/api/users…, /admin/api/admins…: admins.
export async function accessRoute(request, env, url, user) {
  const p = url.pathname;
  if (p === '/admin/api/me' && request.method === 'GET') {
    let pending = 0;
    if (user.admin) pending = (await env.DB.prepare("SELECT COUNT(*) AS n FROM access_users WHERE status = 'pending'").first()).n;
    if (!user.staff && user.row && (!user.row.last_seen || Date.now() - Date.parse(user.row.last_seen) > 3600000))
      await env.DB.prepare('UPDATE access_users SET last_seen = ? WHERE email = ?').bind(now(), user.email).run();
    return json({email: user.email, staff: user.staff, admin: user.admin, status: user.status, tabs: user.tabs, pending});
  }
  if (p === '/admin/api/access-request') {
    if (request.method !== 'POST') return json({error: 'Method not allowed.'}, 405);
    if (!sameOrigin(request, url)) return json({error: 'Request blocked.'}, 403);
    if (user.staff) return json({error: 'Zahabu staff already have access.'}, 400);
    if (user.status === 'approved' || user.status === 'declined') return json({error: 'Your request has already been answered.'}, 409);
    const b = await readJson(request) || {};
    const name = str(b.name, 80), reason = str(b.reason, 1000);
    if (!name || !reason) return json({error: 'Please give your name and what you need.'}, 400);
    await env.DB.prepare(`INSERT INTO access_users (email, name, organisation, reason, status, requested_at) VALUES (?, ?, ?, ?, 'pending', ?)
      ON CONFLICT(email) DO UPDATE SET name = excluded.name, organisation = excluded.organisation, reason = excluded.reason, requested_at = excluded.requested_at WHERE access_users.status = 'pending'`)
      .bind(user.email, name, str(b.organisation, 120), reason, now()).run();
    return json({ok: true});
  }
  if (!user.admin) return json({error: 'Only admins can manage access.'}, 403);
  if (request.method !== 'GET' && !sameOrigin(request, url)) return json({error: 'Request blocked.'}, 403);

  if (p === '/admin/api/users' && request.method === 'GET') {
    const rows = (await env.DB.prepare('SELECT * FROM access_users ORDER BY requested_at DESC').all()).results;
    const shape = r => ({email: r.email, name: r.name, organisation: r.organisation, reason: r.reason, status: r.status, tabs: parseTabs(r.tabs),
      requestedAt: r.requested_at, decidedAt: r.decided_at, decidedBy: r.decided_by, lastSeen: r.last_seen});
    return json({email: user.email, tabs: TABS, users: rows.filter(r => !r.email.endsWith(STAFF_DOMAIN)).map(shape),
      admins: rows.filter(r => r.is_admin && r.email.endsWith(STAFF_DOMAIN)).map(r => r.email)});
  }
  const um = p.match(/^\/admin\/api\/users\/([^/]{3,254})$/);
  if (um) {
    const email = decodeURIComponent(um[1]).toLowerCase();
    if (email.endsWith(STAFF_DOMAIN)) return json({error: 'Zahabu staff always have every tab.'}, 400);
    const row = await env.DB.prepare('SELECT email FROM access_users WHERE email = ?').bind(email).first();
    if (request.method === 'PUT') {
      const b = await readJson(request) || {};
      if (!['approved', 'declined'].includes(b.status)) return json({error: 'Choose approve or decline.'}, 400);
      const tabs = cleanTabs(b.tabs);
      if (b.status === 'approved' && !Object.keys(tabs).length) return json({error: 'Give them at least one tab (view or edit).'}, 400);
      if (!row) {
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({error: 'That isn’t an email address.'}, 400);
        await env.DB.prepare('INSERT INTO access_users (email, name, status, tabs, requested_at, decided_at, decided_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .bind(email, str(b.name, 80), b.status, JSON.stringify(b.status === 'approved' ? tabs : {}), now(), now(), user.email).run();
      } else {
        await env.DB.prepare('UPDATE access_users SET status = ?, tabs = ?, decided_at = ?, decided_by = ? WHERE email = ?')
          .bind(b.status, JSON.stringify(b.status === 'approved' ? tabs : {}), now(), user.email, email).run();
      }
      return json({ok: true});
    }
    if (request.method === 'DELETE') {
      if (!row) return json({error: 'No one with that address.'}, 404);
      await env.DB.prepare('DELETE FROM access_users WHERE email = ?').bind(email).run();
      return json({ok: true});
    }
    return json({error: 'Method not allowed.'}, 405);
  }
  if (p === '/admin/api/admins' && request.method === 'POST') {
    const email = str((await readJson(request) || {}).email, 254).toLowerCase();
    if (!email.endsWith(STAFF_DOMAIN) || !/^[^@\s]+@zahabu\.co\.ke$/.test(email)) return json({error: 'Admins must have a @zahabu.co.ke address.'}, 400);
    await env.DB.prepare(`INSERT INTO access_users (email, status, is_admin, requested_at, decided_at, decided_by) VALUES (?, 'approved', 1, ?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET is_admin = 1, status = 'approved'`).bind(email, now(), now(), user.email).run();
    return json({ok: true});
  }
  const am = p.match(/^\/admin\/api\/admins\/([^/]{3,254})$/);
  if (am && request.method === 'DELETE') {
    const email = decodeURIComponent(am[1]).toLowerCase();
    if (email === user.email) return json({error: 'You can’t remove yourself as an admin.'}, 400);
    await env.DB.prepare('DELETE FROM access_users WHERE email = ? AND email LIKE ?').bind(email, '%' + STAFF_DOMAIN).run();
    return json({ok: true});
  }
  return json({error: 'Not found.'}, 404);
}

// ---------- Public front page (admin.zahabu.co.ke/ is left open in Cloudflare Access: "public path override") ----------
// Nothing private here: no data, no sign-in state. Both buttons go to /start, which is behind sign-in.
export function landingPage() {
  const tools = [['Calendar', 'Events, weekly nights and who’s working them'], ['Tracker', 'Crew work dates and tech details'], ['Inventory', 'Sound, light and stage gear'],
    ['Stories', 'Articles, mixes and the newsletter'], ['Photos', 'Guest photos from our nights'], ['Messages', 'Vendor and partner enquiries']];
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="#2f5d3a">
<title>Zahabu staff tools</title><link rel="icon" href="https://zahabu.co.ke/images/favicon.ico">
<style>@font-face{font-family:Futura;src:url("https://zahabu.co.ke/fonts/Futura-Regular.ttf") format("truetype");font-display:swap}
*{box-sizing:border-box;margin:0;padding:0}html,body{min-height:100%}
body{font-family:Futura,Arial,sans-serif;color:#141814;background:#f3f5f2;line-height:1.5;display:grid;grid-template-rows:auto 1fr auto;min-height:100vh}
header{padding:22px clamp(20px,5vw,56px);display:flex;justify-content:space-between;align-items:center}
header img{height:26px}header a{color:#5f6a63;font-size:12px;letter-spacing:.14em;text-transform:uppercase;text-decoration:none}
main{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);grid-template-areas:'intro doors' 'tools doors';column-gap:clamp(28px,5vw,72px);row-gap:28px;align-content:center;padding:clamp(20px,5vw,56px);max-width:1240px;width:100%;margin:0 auto}
.kicker{font-size:12px;letter-spacing:.18em;text-transform:uppercase;color:#2f5d3a;margin-bottom:14px}
h1{font-weight:normal;font-size:clamp(40px,6.4vw,84px);line-height:.98;text-transform:uppercase;letter-spacing:-.01em;margin-bottom:20px}
.lede{font-size:clamp(16px,1.6vw,19px);color:#3c463f;max-width:34em}
.intro{grid-area:intro;align-self:end}.doors{grid-area:doors;align-self:center}.tools{grid-area:tools;align-self:start;list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px}
.tools li{background:#fff;border:1px solid rgba(20,24,20,.12);border-radius:14px;padding:12px 14px;display:grid;font-size:15px}.tools span{color:#5f6a63;font-size:13px}
.doors{display:grid;gap:14px}
.door{display:grid;gap:10px;background:#fff;border:1px solid rgba(20,24,20,.14);border-radius:20px;padding:24px;text-decoration:none;color:inherit;transition:transform .15s,box-shadow .15s}
.door:hover{transform:translateY(-2px);box-shadow:0 10px 30px rgba(20,24,20,.08)}
.door.team{background:#2f5d3a;color:#fff;border-color:#2f5d3a}.door.team p{color:#d9e6dc}
.door small{font-size:11px;letter-spacing:.16em;text-transform:uppercase;opacity:.75}
.door b{font-weight:normal;font-size:24px;text-transform:uppercase;letter-spacing:.02em}
.door p{color:#5f6a63;font-size:15px}
.go{display:inline-flex;align-items:center;gap:8px;justify-self:start;margin-top:4px;padding:11px 18px;border-radius:999px;border:1px solid currentColor;font-size:12px;letter-spacing:.12em;text-transform:uppercase}
.team .go{background:#fff;color:#2f5d3a;border-color:#fff}.guest .go{background:#141814;color:#fff;border-color:#141814}
.how{font-size:13px;color:#5f6a63;padding:0 6px}
footer{padding:18px clamp(20px,5vw,56px);font-size:12px;color:#5f6a63;display:flex;gap:16px;flex-wrap:wrap;justify-content:space-between}footer a{color:inherit}
@media (max-width:820px){main{grid-template-columns:1fr;grid-template-areas:'intro' 'doors' 'tools';align-content:start}.tools{grid-template-columns:1fr 1fr}}
@media (prefers-reduced-motion:reduce){.door{transition:none}}</style></head>
<body><header><img src="https://zahabu.co.ke/images/logo-wordmark.png" alt="ZAHABU"><a href="https://zahabu.co.ke/">zahabu.co.ke →</a></header>
<main><section class="intro"><p class="kicker">Staff tools</p><h1>Behind the scenes at Zahabu</h1>
<p class="lede">Where the team plans the nights, books the crew, keeps track of the gear and runs Stories. Sound and light crews, vendors and partners can be given the parts they need.</p>
</section>
<section class="doors">
<a class="door team" href="/start"><small>On the Zahabu team</small><b>Staff sign-in</b><p>Use your @zahabu.co.ke address: on the next screen choose <strong>Zoho</strong>.</p><span class="go">Sign in with Zoho →</span></a>
<a class="door guest" href="/start"><small>Working with us</small><b>Get access</b><p>Type your email on the next screen and we’ll send you a sign-in code. First time? Tell us who you are and what you need; the team approves each person.</p><span class="go">Sign in with an email code →</span></a>
<p class="how">Already approved? Either button takes you straight in.</p></section>
<ul class="tools" aria-label="What’s inside">${tools.map(([n, d]) => `<li>${n}<span>${d}</span></li>`).join('')}</ul></main>
<footer><span>© Zahabu, Nairobi</span><a href="https://zahabu.co.ke/">Back to the Zahabu website</a></footer></body></html>`, {headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer'}});
}
