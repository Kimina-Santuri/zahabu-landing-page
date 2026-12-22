import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import worker from './dist/server/index.js';
import photosWorker from './dist/photos/index.js';
import inventoryWorker from './inventory-worker.mjs';
import { localD1, localR2 } from './local-bindings.mjs';
const db = new DatabaseSync('/private/tmp/zahabu-tracker-preview.sqlite');
db.exec('CREATE TABLE IF NOT EXISTS _local_migrations (name TEXT PRIMARY KEY)');
for(const file of (await readdir('drizzle')).filter(name=>name.endsWith('.sql')).sort()) {
  if (!db.prepare('SELECT name FROM _local_migrations WHERE name = ?').get(file)) {
    db.exec(await readFile(`drizzle/${file}`,'utf8'));
    db.prepare('INSERT INTO _local_migrations VALUES (?)').run(file);
  }
}
// drizzle/ only has the original work_dates columns; 0002 adds the rest (ALTER TABLE, so apply it once).
if (!db.prepare('SELECT name FROM _local_migrations WHERE name = ?').get('0002_entry_details.sql')) {
  db.exec(await readFile('migrations/0002_entry_details.sql','utf8'));
  db.prepare('INSERT INTO _local_migrations VALUES (?)').run('0002_entry_details.sql');
}
db.exec(await readFile('migrations/0003_community_photos.sql','utf8'));
db.exec(await readFile('migrations/0004_inventory.sql','utf8'));
db.exec(await readFile('migrations/0005_contact_messages.sql','utf8'));
db.exec(await readFile('migrations/0006_vendor_enquiries.sql','utf8'));
// 0007 is ALTER TABLE, so apply it once.
if (!db.prepare('SELECT name FROM _local_migrations WHERE name = ?').get('0007_message_status.sql')) {
  db.exec(await readFile('migrations/0007_message_status.sql','utf8'));
  db.prepare('INSERT INTO _local_migrations VALUES (?)').run('0007_message_status.sql');
}
db.exec(await readFile('migrations/0008_stories.sql','utf8'));
// 0009 has an ALTER TABLE, so apply it once.
if (!db.prepare('SELECT name FROM _local_migrations WHERE name = ?').get('0009_story_sections.sql')) {
  db.exec(await readFile('migrations/0009_story_sections.sql','utf8'));
  db.prepare('INSERT INTO _local_migrations VALUES (?)').run('0009_story_sections.sql');
}
// 0010: mixes (plain CREATE TABLE, safe to re-run).
db.exec(await readFile('migrations/0010_mixes.sql','utf8'));
db.exec(await readFile('migrations/0011_story_reads.sql','utf8'));
db.exec(await readFile('migrations/0012_site_stats.sql','utf8'));
db.exec(await readFile('migrations/0013_cloudflare_daily.sql','utf8'));
// 0015: calendar (has seed rows, so run once).
if (!db.prepare('SELECT name FROM _local_migrations WHERE name = ?').get('0015_calendar.sql')) {
  db.exec(await readFile('migrations/0015_calendar.sql','utf8'));
  db.prepare('INSERT INTO _local_migrations VALUES (?)').run('0015_calendar.sql');
}
// 0016: Google Calendar category (safe to re-run).
db.exec(await readFile('migrations/0016_calendar_google.sql','utf8'));
// 0017: who may use which tab (safe to re-run).
db.exec(await readFile('migrations/0017_access_users.sql','utf8'));
const env={DB:localD1(db)};
// Turnstile's published test secret always passes; LOCAL_DEV skips Cloudflare Access for /admin.
// CF_ANALYTICS_TOKEN in the environment (optional) shows real Cloudflare numbers on the local Overview.
// GOOGLE_CALENDAR_ICS in the environment (optional) reads a Google calendar into the local Calendar (Sync now).
// PREVIEW_EMAIL (optional) signs the local admin in as someone else, e.g. an outside person, to check access.
const photosEnv={...(process.env.PREVIEW_EMAIL?{PREVIEW_EMAIL:process.env.PREVIEW_EMAIL}:{}),...(process.env.GOOGLE_CALENDAR_ICS?{GOOGLE_CALENDAR_ICS:process.env.GOOGLE_CALENDAR_ICS}:{}),...(process.env.CF_ANALYTICS_TOKEN?{CF_ANALYTICS_TOKEN:process.env.CF_ANALYTICS_TOKEN,CF_ZONE_ID:'2618ce8e46c1052c45fc5a508026b58a'}:{}),DB:localD1(db),PHOTOS:localR2('/private/tmp/zahabu-photos-preview'),MIXES:localR2('/private/tmp/zahabu-mixes-preview'),LOCAL_DEV:true,TURNSTILE_SECRET:'1x0000000000000000000000000000000AA',ALLOWED_ORIGINS:'http://localhost:5173,http://localhost:8123',
  // Contact form emails are printed here instead of sent.
  CONTACT_FROM:'website@mail.zahabu.co.ke',CONTACT_EMAIL:{send:async message=>console.log('Contact email (not sent):',JSON.stringify(message,null,2))},
  // Stories: pages link to this server, and Brevo calls are printed (emails saved as HTML files to look at) instead of sent.
  SITE_ORIGIN:'http://localhost:5173',TURNSTILE_SITE_KEY:'1x00000000000000000000AA',NEWSLETTER_FROM:'stories@zahabu.co.ke',NEWSLETTER_FROM_NAME:'Zahabu',NEWSLETTER_REPLY_TO:'comms@zahabu.co.ke',BREVO_LIST_ID:'2',
  BREVO_FAKE:async(path,body)=>{
    const file=`/private/tmp/zahabu-brevo-${Date.now()}.html`;
    if(body?.htmlContent) await writeFile(file,body.htmlContent);
    console.log('Brevo call (not sent):',path,JSON.stringify({...body,htmlContent:body?.htmlContent?`saved to ${file}`:undefined}));
    return path==='/emailCampaigns'?{id:Math.floor(Math.random()*1000)}:{};
  }};
const isPhotoRoute=path=>path==='/stories'||path.startsWith('/stories/')||path.startsWith('/api/photos')||path==='/api/contact'||path==='/api/vendors'||path.startsWith('/api/calendar/')||path.startsWith('/media/')||path==='/admin'||path.startsWith('/admin/');
http.createServer(async(req,res)=>{
  try {
    const chunks=[]; for await(const chunk of req) chunks.push(chunk);
    // http://admin.localhost:5173/ plays admin.zahabu.co.ke (its menu, tabs and access rules; PREVIEW_EMAIL to be someone else).
    if((req.headers.host||'').startsWith('admin.localhost')){
      const headers={...req.headers}; if(headers.origin) headers.origin='https://admin.zahabu.co.ke';
      const r=await photosWorker.fetch(new Request(`https://admin.zahabu.co.ke${req.url}`,{method:req.method,headers,redirect:'manual',...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks),duplex:'half'}:{})}),photosEnv);
      const h=Object.fromEntries(r.headers); if(h.location) h.location=h.location.replace('https://admin.zahabu.co.ke','http://admin.localhost:5173');
      res.writeHead(r.status,h); res.end(Buffer.from(await r.arrayBuffer())); return;
    }
    const request=new Request(`http://localhost:5173${req.url}`,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks),duplex:'half'}:{})});
    const path=new URL(request.url).pathname;
    const response=isPhotoRoute(path)?await photosWorker.fetch(request,photosEnv):await worker.fetch(request,env);
    res.writeHead(response.status,Object.fromEntries(response.headers)); res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {console.error(error);res.writeHead(500);res.end('Preview unavailable');}
}).listen(5173,'127.0.0.1',()=>console.log('Local: http://localhost:5173/ (site), /tracker.html, /admin (photo review), /admin/overview, /admin/messages, /admin/stories, /admin/calendar, /stories'));
// The inventory owns '/' on its own hostname, so it gets its own port. INVENTORY_ROLE=viewer previews the read-only view.
const inventoryEnv={DB:localD1(db),MEDIA:localR2('/private/tmp/zahabu-inventory-preview'),LOCAL_DEV:true,EDITOR_EMAILS:process.env.INVENTORY_ROLE==='viewer'?'':'preview@localhost'};
http.createServer(async(req,res)=>{
  try {
    const chunks=[]; for await(const chunk of req) chunks.push(chunk);
    const request=new Request(`http://localhost:5174${req.url}`,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks),duplex:'half'}:{})});
    const response=await inventoryWorker.fetch(request,inventoryEnv);
    res.writeHead(response.status,Object.fromEntries(response.headers)); res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {console.error(error);res.writeHead(500);res.end('Preview unavailable');}
}).listen(5174,'127.0.0.1',()=>console.log('Inventory: http://localhost:5174/'));
