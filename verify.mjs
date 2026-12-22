import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile, readdir } from 'node:fs/promises';
import worker from './dist/server/index.js';
import photosWorker, { sanitizeJpeg, storiesForTests as storiesForTestsModule } from './dist/photos/index.js';
import { localD1, localR2 } from './local-bindings.mjs';
import { rm } from 'node:fs/promises';
const db = new DatabaseSync(':memory:');
db.exec(await readFile('drizzle/0000_lying_thanos.sql','utf8'));
db.exec(await readFile('migrations/0002_entry_details.sql','utf8'));
const env = {DB:localD1(db)};
const origin = 'https://tracker.zahabu.co.ke';
const call = (method,body,path='/api/work-dates') => worker.fetch(new Request(origin+path,{method,headers:{origin,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);
const record={id:'test-1',date:'2026-09-15',eventName:'Test booking',workType:'Event',status:'Completed',lead:'Lead',supports:['Support A','Support B'],notes:'All clear',approvedBy:'Manager'};
assert.equal((await call('PUT',record)).status,200);
const saved = await (await call('GET')).json();
assert.equal(saved.length,1);
assert.deepEqual({...saved[0],createdAt:undefined,updatedAt:undefined}, {...record,createdAt:undefined,updatedAt:undefined});
assert.ok(saved[0].createdAt && saved[0].updatedAt);
assert.equal((await call('PUT',{...record,id:'test-2'})).status,409);
assert.equal((await call('PUT',{...record,supports:['Lead','Support B']})).status,400);
assert.equal((await call('PUT',{...record,lead:'',supports:[]})).status,400,'needs at least one person');
assert.equal((await call('PUT',{...record,lead:'Solo Lead',supports:[]})).status,200,'a lead on their own is fine');
assert.equal((await call('PUT',{...record,lead:'',supports:['Solo Support']})).status,200,'one support with no lead is fine');
assert.equal((await call('PUT',{...record,lead:'',supports:['Same','same']})).status,400,'still one person per role');
assert.equal((await call('PUT',{...record,date:'2026-02-30'})).status,400);
assert.equal((await call('PUT',{...record,lead:'Updated lead'})).status,200);
assert.equal((await (await call('GET')).json())[0].lead,'Updated lead');
const crossOrigin = new Request(origin+'/api/work-dates',{method:'DELETE',headers:{origin:'https://elsewhere.example'}});
assert.equal((await worker.fetch(crossOrigin,env)).status,403);
const publicOrigin = 'https://tracker-view.zahabu.co.ke';
const publicWrite = new Request(publicOrigin+'/api/work-dates',{method:'PUT',headers:{origin:publicOrigin,'content-type':'application/json'},body:JSON.stringify(record)});
assert.equal((await worker.fetch(publicWrite,env)).status,403);
assert.equal((await call('DELETE',null,'/api/work-dates?id=test-1')).status,200);
assert.deepEqual(await (await call('GET')).json(),[]);
for (const path of ['/','/tracker.html','/tracker.js','/tracker.css','/tracker-calendar.js','/viewer.html','/viewer.js','/images/logo.png','/fonts/Futura-Regular.ttf']) assert.equal((await call('GET',null,path)).status,200);
console.log('Verified save, reload, edit, delete, date uniqueness, crew validation, request origin, and page assets.');

// ---------- Community photos ----------

db.exec(await readFile('migrations/0003_community_photos.sql','utf8'));
const bucket = new Map();
const photoEnv = {
  DB:localD1(db),
  PHOTOS:{
    async put(key,value){ bucket.set(key,new Uint8Array(value)); },
    async get(key){ const bytes=bucket.get(key); return bytes ? {body:new Blob([bytes]).stream(),size:bytes.length} : null; },
    async delete(keys){ for (const key of [keys].flat()) bucket.delete(key); },
  },
  TURNSTILE_SECRET:'test-secret',
  ALLOWED_ORIGINS:'https://zahabu.co.ke',
};
const adminEnv = {...photoEnv, LOCAL_DEV:true};
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).includes('turnstile/v0/siteverify')) return Response.json({success:init.body.get('response') === 'good-token'});
  return realFetch(url, init);
};

const segment = (marker, payload) => [0xFF, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xFF, ...payload];
const ascii = text => [...text].map(char => char.charCodeAt(0));
const jpeg = (width, height) => new Uint8Array([
  0xFF, 0xD8,
  ...segment(0xE0, [...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
  ...segment(0xE1, [...ascii('Exif'), 0, 0, ...ascii('GPS -1.2641,36.8028')]),
  ...segment(0xFE, ascii('camera comment')),
  ...segment(0xC0, [8, height >> 8, height & 0xFF, width >> 8, width & 0xFF, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0]),
  ...segment(0xDA, [3, 1, 0, 2, 0, 3, 0, 0, 63, 0]), 0x12, 0x34, 0xFF, 0xD9,
]);
const hasText = (bytes, text) => new TextDecoder('latin1').decode(bytes).includes(text);

const cleaned = sanitizeJpeg(jpeg(1800, 1200));
assert.equal(cleaned.width, 1800);
assert.equal(cleaned.height, 1200);
assert.ok(!hasText(cleaned.bytes, 'Exif') && !hasText(cleaned.bytes, 'GPS') && !hasText(cleaned.bytes, 'camera comment'));
assert.ok(hasText(cleaned.bytes, 'JFIF'));
assert.equal(sanitizeJpeg(new TextEncoder().encode('<svg onload=alert(1)>')), null);

const photosOrigin = 'https://photos.zahabu.co.ke';
const submission = ({consent='yes', token='good-token', credit='Wanjiru K.', files=[[jpeg(1800,1200), jpeg(640,427)]]}={}) => {
  const form = new FormData();
  form.append('consent', consent);
  form.append('credit', credit);
  form.append('cf-turnstile-response', token);
  files.forEach(([full, thumb], i) => {
    form.append(`full_${i}`, new File([full], 'full.jpg', {type:'image/jpeg'}));
    form.append(`thumb_${i}`, new File([thumb], 'thumb.jpg', {type:'image/jpeg'}));
  });
  return form;
};
const upload = (form, origin='https://zahabu.co.ke', headers={}) => photosWorker.fetch(new Request(photosOrigin+'/api/photos',{method:'POST',headers:{origin,'cf-connecting-ip':'203.0.113.9',...headers},body:form}),photoEnv);
const getPhotos = async () => (await (await photosWorker.fetch(new Request(photosOrigin+'/api/photos',{headers:{origin:'https://zahabu.co.ke'}}),photoEnv)).json()).photos;
const admin = (path, method='GET', env=adminEnv) => photosWorker.fetch(new Request(photosOrigin+path,{method,headers:{origin:photosOrigin}}),env);

assert.equal((await upload(submission(), 'https://elsewhere.example')).status, 403);
assert.equal((await upload(submission({consent:''}))).status, 400);
assert.equal((await upload(submission({token:'bad-token'}))).status, 400);
assert.equal((await upload(submission({credit:'x'.repeat(61)}))).status, 400);
assert.equal((await upload(submission({files:[[new TextEncoder().encode('not a jpeg'), jpeg(640,427)]]}))).status, 400);
assert.equal((await upload(submission({files:Array.from({length:6},()=>[jpeg(1800,1200), jpeg(640,427)])}))).status, 400);
const accepted = await upload(submission());
assert.equal(accepted.status, 201);
assert.equal(accepted.headers.get('access-control-allow-origin'), 'https://zahabu.co.ke');
assert.equal(bucket.size, 2);
for (const bytes of bucket.values()) assert.ok(!hasText(bytes, 'GPS'));

assert.deepEqual(await getPhotos(), [], 'pending photos must not be public');
assert.equal((await admin('/admin/api/photos?status=pending','GET',photoEnv)).status, 403, 'admin must fail closed without Access config');
const pending = (await (await admin('/admin/api/photos?status=pending')).json()).photos;
assert.equal(pending.length, 1);
assert.equal(pending[0].credit, 'Wanjiru K.');
assert.equal(pending[0].width, 1800);
const id = pending[0].id;
assert.equal((await photosWorker.fetch(new Request(`${photosOrigin}/media/full/${id}.jpg`),photoEnv)).status, 404, 'pending media must not be public');
assert.equal((await admin(`/admin/media/full/${id}.jpg`)).status, 200);
const crossSiteApprove = new Request(`${photosOrigin}/admin/api/photos/${id}/approve`,{method:'POST',headers:{origin:'https://elsewhere.example'}});
assert.equal((await photosWorker.fetch(crossSiteApprove,adminEnv)).status, 403);

assert.equal((await admin(`/admin/api/photos/${id}/approve`,'POST')).status, 200);
const published = await getPhotos();
assert.equal(published.length, 1);
assert.equal(published[0].full, `${photosOrigin}/media/full/${id}.jpg`);
assert.equal((await photosWorker.fetch(new Request(published[0].full),photoEnv)).status, 200);

assert.equal((await admin(`/admin/api/photos/${id}/unpublish`,'POST')).status, 200);
assert.deepEqual(await getPhotos(), []);
assert.equal((await admin(`/admin/api/photos/${id}`,'DELETE')).status, 200);
assert.equal(bucket.size, 0);
assert.equal((await (await admin('/admin/api/photos?status=pending')).json()).photos.length, 0);
assert.equal((await admin('/admin')).status, 200);

for (let i = 0; i < 3; i++) assert.equal((await upload(submission({files:Array.from({length:5},()=>[jpeg(800,600), jpeg(640,480)])}))).status, 201);
assert.equal((await upload(submission())).status, 429, 'per-IP hourly limit');

// ---------- Contact form ----------

db.exec(await readFile('migrations/0005_contact_messages.sql','utf8'));
const sent = [];
const contactEnv = {...photoEnv, CONTACT_FROM:'website@mail.zahabu.co.ke', CONTACT_EMAIL:{async send(message){ if (message.subject.includes('FAIL')) throw Object.assign(new Error('nope'),{code:'E_DELIVERY_FAILED'}); sent.push(message); }}};
const words = n => Array.from({length:n},(_, i)=>`word${i}`).join(' ');
const longMessage = words(100);
const contactForm = (overrides={}) => {
  const form = new FormData();
  const values = {name:'Achieng O.', email:'achieng@example.com', phone:'+254 700 000000', reason:'Booking / private event', event_date:'2026-12-12', message:longMessage, 'cf-turnstile-response':'good-token', ...overrides};
  for (const [key, value] of Object.entries(values)) form.append(key, value);
  return form;
};
const contact = (form, env=contactEnv, origin='https://zahabu.co.ke', ip='198.51.100.7') => photosWorker.fetch(new Request(photosOrigin+'/api/contact',{method:'POST',headers:{origin,'cf-connecting-ip':ip},body:form}),env);
const contactRows = () => db.prepare('SELECT * FROM contact_messages').all();

assert.deepEqual(await (await photosWorker.fetch(new Request(photosOrigin+'/api/contact'),photoEnv)).json(), {ready:false}, 'hidden until the email binding exists');
assert.deepEqual(await (await photosWorker.fetch(new Request(photosOrigin+'/api/contact'),contactEnv)).json(), {ready:true});
assert.equal((await contact(contactForm(), photoEnv)).status, 503, 'no email binding');
assert.equal((await contact(contactForm(), contactEnv, 'https://elsewhere.example')).status, 403);
assert.equal((await contact(contactForm({message:words(24)}))).status, 400, 'needs 25 words');
assert.equal((await contact(contactForm({message:words(101)}))).status, 400, 'at most 100 words');
assert.equal((await contact(contactForm({email:'not-an-email'}))).status, 400);
assert.equal((await contact(contactForm({name:''}))).status, 400);
assert.equal((await contact(contactForm({reason:'Something else'}))).status, 400);
assert.equal((await contact(contactForm({event_date:'2026-02-30'}))).status, 400);
assert.equal((await contact(contactForm({phone:'call me maybe'}))).status, 400);
assert.equal((await contact(contactForm({'cf-turnstile-response':'bad-token'}))).status, 400);
assert.equal(contactRows().length, 0, 'rejected messages are not stored');
assert.equal((await contact(contactForm({website:'http://spam.example'}))).status, 201, 'honeypot looks like success');
assert.equal(sent.length + contactRows().length, 0, 'honeypot sends and stores nothing');

const contactOk = await contact(contactForm({name:'Achieng\r\nBcc: victim@example.com', event_date:''}));
assert.equal(contactOk.status, 201);
assert.equal(contactOk.headers.get('access-control-allow-origin'), 'https://zahabu.co.ke');
assert.equal(sent.length, 1);
assert.equal(sent[0].to, 'info@zahabu.co.ke');
assert.deepEqual(sent[0].replyTo, {email:'achieng@example.com', name:'Achieng Bcc: victim@example.com'});
assert.ok(!/[\r\n]/.test(sent[0].subject), 'no newlines in the subject');
assert.ok(sent[0].text.includes('Event date: -') && sent[0].text.includes(longMessage));
assert.ok(contactRows()[0].emailed_at && !contactRows()[0].email_error);
assert.ok(sent[0].text.endsWith(`All website messages (staff sign-in with Zoho): https://admin.zahabu.co.ke/messages\n`), 'contact email links to the Messages page');
assert.ok(sent[0].html.includes(`https://admin.zahabu.co.ke/messages`) && sent[0].html.includes('New website enquiry'), 'contact email has a styled HTML version');
assert.ok(sent[0].html.includes('https://wa.me/254700000000'), 'WhatsApp button uses the international number');

assert.equal((await contact(contactForm({name:'FAIL test'}), contactEnv, 'https://zahabu.co.ke', '198.51.100.8')).status, 502, 'email failure is reported');
const failedRow = contactRows().find(row => row.name === 'FAIL test');
assert.ok(failedRow && !failedRow.emailed_at && failedRow.email_error === 'E_DELIVERY_FAILED', 'kept in D1 when the email fails');

for (let i = 0; i < 4; i++) assert.equal((await contact(contactForm({message:words(25)}))).status, 201, 'exactly 25 words is fine');
assert.equal((await contact(contactForm())).status, 429, 'contact per-IP hourly limit');
console.log('Verified contact form: readiness flag, origin, validation (25 to 100 words), spam check, honeypot, header safety, saved before sending, email failure, and rate limiting.');

// ---------- Vendor enquiries ----------

db.exec(await readFile('migrations/0006_vendor_enquiries.sql','utf8'));
sent.length = 0;
const vendorForm = (overrides={}, photos=[]) => {
  const form = new FormData();
  const values = {vendor_type:'Market stall', business:'Mama Njeri Bites', name:'Njeri W.', email:'njeri@example.com', phone:'+254 711 000000', links:'@mamanjeri', power:'Yes', message:words(40), 'cf-turnstile-response':'good-token', ...overrides};
  for (const [key, value] of Object.entries(values)) if (value !== undefined) form.append(key, value);
  for (const night of overrides.nightsList || ['Sundays']) form.append('nights', night);
  photos.forEach((bytes, i) => form.append(`photo_${i}`, new File([bytes], `p${i}.jpg`, {type:'image/jpeg'})));
  return form;
};
const vendor = (form, env=contactEnv, origin='https://zahabu.co.ke', ip='198.51.100.20') => photosWorker.fetch(new Request(photosOrigin+'/api/vendors',{method:'POST',headers:{origin,'cf-connecting-ip':ip},body:form}),env);
const vendorRows = () => db.prepare('SELECT * FROM vendor_enquiries').all();

assert.equal((await vendor(vendorForm(), photoEnv)).status, 503, 'vendor form needs the email binding');
assert.equal((await vendor(vendorForm(), contactEnv, 'https://elsewhere.example')).status, 403);
assert.equal((await vendor(vendorForm({vendor_type:'Caterer'}))).status, 400, 'unknown vendor type');
assert.equal((await vendor(vendorForm({business:''}))).status, 400);
assert.equal((await vendor(vendorForm({phone:''}))).status, 400, 'phone is required for vendors');
assert.equal((await vendor(vendorForm({power:undefined}))).status, 400, 'stalls must answer the electricity question');
assert.equal((await vendor(vendorForm({nightsList:['Mon: Nothing']}))).status, 400, 'unknown night');
assert.equal((await vendor(vendorForm({nightsList:['Fri: Zahabu Sundowner']}))).status, 400, 'market stalls are Sundays only');
assert.equal((await vendor(vendorForm({vendor_type:'Food & drink stall'}))).status, 400, 'food stalls are no longer offered');
assert.equal((await vendor(vendorForm({vendor_type:'Sponsor / brand partner'}))).status, 400, 'old partnership name is refused');
assert.equal((await vendor(vendorForm({message:words(24)}))).status, 400);
assert.equal((await vendor(vendorForm({message:words(101)}))).status, 400);
assert.equal((await vendor(vendorForm({}, [new TextEncoder().encode('<svg>')]))).status, 400, 'photos must be JPEG');
assert.equal((await vendor(vendorForm({}, Array.from({length:4},()=>jpeg(800,600))))).status, 400, 'at most 3 photos');
assert.equal((await vendor(vendorForm({'cf-turnstile-response':'bad-token'}))).status, 400);
assert.equal((await vendor(vendorForm({website:'spam'}))).status, 201, 'vendor honeypot looks like success');
assert.equal(vendorRows().length + sent.length, 0, 'nothing stored or sent for rejected vendor enquiries');

const bucketBefore = bucket.size;
const vendorOk = await vendor(vendorForm({business:'Mama Njeri\r\nBites'}, [jpeg(1600,1200), jpeg(1200,1600)]));
assert.equal(vendorOk.status, 201);
assert.equal(sent.length, 1);
assert.ok(sent[0].subject.startsWith('Vendor: Market stall - Mama Njeri Bites') && !/[\r\n]/.test(sent[0].subject));
assert.deepEqual(sent[0].replyTo, {email:'njeri@example.com', name:'Njeri W.'});
const [vendorRow] = vendorRows();
assert.equal(vendorRow.photo_count, 2);
assert.equal(vendorRow.nights, 'Sundays');
assert.ok(sent[0].text.includes('Days: Sundays'));
assert.ok(vendorRow.emailed_at && !vendorRow.email_error);
assert.ok(sent[0].text.includes(`https://admin.zahabu.co.ke/admin/vendors/${vendorRow.id}`) && sent[0].text.includes('Needs electricity: Yes'));
assert.equal(bucket.size, bucketBefore + 2);
assert.ok(sent[0].text.endsWith(`https://admin.zahabu.co.ke/messages\n`), 'vendor email links to the Messages page');
assert.ok(sent[0].html.includes(`https://admin.zahabu.co.ke/admin/vendors/${vendorRow.id}`) && sent[0].html.includes('View 2 photos'), 'vendor HTML email links to its photos');
assert.ok(!hasText(bucket.get(`vendors/${vendorRow.id}/0.jpg`), 'GPS'), 'vendor photos are stripped of metadata');

const sponsorOk = await vendor(vendorForm({vendor_type:'Partnership', power:'Yes', nightsList:['Sundays']}));
assert.equal(sponsorOk.status, 201);
const partnerRow = vendorRows().find(row => row.vendor_type === 'Partnership');
assert.equal(partnerRow.power, '', 'partnerships have no electricity answer');
assert.equal(partnerRow.nights, '', 'partnerships have no dates');
assert.ok(!sent[1].text.includes('Needs electricity'));

// Staff view: behind Access, escapes what vendors typed, and serves the photos only under /admin.
assert.equal((await photosWorker.fetch(new Request(`${photosOrigin}/admin/vendors/${vendorRow.id}`),photoEnv)).status, 403, 'vendor page needs staff sign-in');
assert.equal((await photosWorker.fetch(new Request(`${photosOrigin}/media/full/${vendorRow.id}.jpg`),photoEnv)).status, 404, 'vendor photos are not public');
await vendor(vendorForm({business:'<script>alert(1)</script>', message:`<img src=x onerror=alert(1)> ${words(30)}`}), contactEnv, 'https://zahabu.co.ke', '198.51.100.21');
const xssRow = vendorRows().find(row => row.business.startsWith('<script>'));
const xssMail = sent.find(m => m.subject.includes('<script>'));
assert.ok(xssMail && !xssMail.html.includes('<script>alert') && !xssMail.html.includes('<img src=x') && xssMail.html.includes('&lt;script&gt;'), 'HTML email escapes what vendors typed');
const vendorHtml = await (await admin(`/admin/vendors/${xssRow.id}`)).text();
assert.ok(!vendorHtml.includes('<script>alert') && !vendorHtml.includes('<img src=x') && vendorHtml.includes('&lt;script&gt;'), 'vendor page escapes input');
const vendorPageHtml = await (await admin(`/admin/vendors/${vendorRow.id}`)).text();
assert.ok(vendorPageHtml.includes(`/admin/vendor-media/${vendorRow.id}/1.jpg`) && !vendorPageHtml.includes('/2.jpg'));
assert.equal((await admin(`/admin/vendor-media/${vendorRow.id}/0.jpg`)).status, 200);
assert.equal((await admin(`/admin/vendor-media/${vendorRow.id}/2.jpg`)).status, 404);
assert.equal((await admin('/admin/vendors/00000000-0000-0000-0000-000000000000')).status, 404);

assert.equal((await vendor(vendorForm({name:'FAIL vendor'}), contactEnv, 'https://zahabu.co.ke', '198.51.100.22')).status, 502);
assert.equal(vendorRows().find(row => row.name === 'FAIL vendor').email_error, 'E_DELIVERY_FAILED', 'vendor enquiry kept when the email fails');
for (let i = 0; i < 3; i++) assert.equal((await vendor(vendorForm())).status, 201);
assert.equal((await vendor(vendorForm())).status, 429, 'vendor per-IP hourly limit');
console.log('Verified vendor form: origin, validation, photos (JPEG only, max 3, metadata stripped, staff-only), staff page escaping, email failure, and rate limiting.');

// ---------- Staff Messages page ----------

db.exec(await readFile('migrations/0007_message_status.sql','utf8'));
assert.equal((await photosWorker.fetch(new Request(photosOrigin+'/admin/api/messages'),photoEnv)).status, 403, 'messages need staff sign-in');
assert.equal((await admin('/admin/messages')).status, 200, 'messages page is served');
const inbox = await (await admin('/admin/api/messages')).json();
const contactCount = contactRows().length, vendorCount = vendorRows().length;
assert.equal(inbox.messages.length, contactCount + vendorCount, 'both forms in one list');
assert.deepEqual(inbox.open, {contact:contactCount, vendor:vendorCount});
assert.ok(inbox.messages.every((m, i, all) => i === 0 || all[i - 1].createdAt >= m.createdAt), 'newest first');
const inboxVendor = inbox.messages.find(m => m.id === vendorRow.id);
assert.equal(inboxVendor.kind, 'vendor');
assert.deepEqual(inboxVendor.photos, [`/admin/vendor-media/${vendorRow.id}/0.jpg`, `/admin/vendor-media/${vendorRow.id}/1.jpg`]);
assert.equal(inbox.messages.find(m => m.name === 'FAIL test').emailFailed, true, 'failed emails are flagged');
assert.equal((await admin(`/admin/api/messages/vendor/${vendorRow.id}/done`, 'POST')).status, 200);
assert.equal(vendorRows().find(r => r.id === vendorRow.id).done_by, 'preview@localhost');
const afterDone = await (await admin('/admin/api/messages')).json();
assert.ok(!afterDone.messages.some(m => m.id === vendorRow.id) && afterDone.open.vendor === vendorCount - 1, 'done leaves the open list');
assert.ok((await (await admin('/admin/api/messages?status=done')).json()).messages.some(m => m.id === vendorRow.id), 'and shows under Done');
assert.equal((await admin(`/admin/api/messages/vendor/${vendorRow.id}/reopen`, 'POST')).status, 200);
assert.equal(vendorRows().find(r => r.id === vendorRow.id).done_at, null, 'reopen clears it');
assert.equal((await photosWorker.fetch(new Request(`${photosOrigin}/admin/api/messages/vendor/${vendorRow.id}/done`,{method:'POST',headers:{origin:'https://elsewhere.example'}}),adminEnv)).status, 403, 'cross-site mark-done blocked');
assert.equal((await admin('/admin/api/messages/contact/00000000-0000-0000-0000-000000000000/done', 'POST')).status, 404);
assert.equal((await admin(`/admin/api/messages/vendor/${vendorRow.id}/done`)).status, 405);
console.log('Verified Messages page: staff-only, both forms listed newest first, photos and failed emails shown, mark done / reopen, cross-site blocked.');

// Cloudflare Access tokens: signed by the team's key, right audience, not expired
const keyPair = await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const publicJwk = {...await crypto.subtle.exportKey('jwk',keyPair.publicKey),kid:'test-kid'};
globalThis.fetch = async (url, init) => String(url) === 'https://zahabu.cloudflareaccess.com/cdn-cgi/access/certs' ? Response.json({keys:[publicJwk]}) : realFetch(url, init);
const b64url = bytes => Buffer.from(bytes).toString('base64url');
const signToken = async (claims, key=keyPair.privateKey) => {
  const head = b64url(JSON.stringify({alg:'RS256',kid:'test-kid'}));
  const body = b64url(JSON.stringify(claims));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
};
const accessEnv = {...photoEnv, ACCESS_TEAM_DOMAIN:'zahabu.cloudflareaccess.com', ACCESS_AUD:'aud-123'};
const good = {aud:['aud-123'],iss:'https://zahabu.cloudflareaccess.com',exp:Math.floor(Date.now()/1000)+600,email:'staff@zahabu.co.ke'};
const withToken = token => photosWorker.fetch(new Request(photosOrigin+'/admin/api/photos?status=pending',{headers:{'cf-access-jwt-assertion':token}}),accessEnv);
const okResponse = await withToken(await signToken(good));
assert.equal(okResponse.status, 200);
assert.equal((await okResponse.json()).email, 'staff@zahabu.co.ke');
assert.equal((await withToken(await signToken({...good,aud:['other-app']}))).status, 403);
assert.equal((await withToken(await signToken({...good,exp:Math.floor(Date.now()/1000)-10}))).status, 403);
assert.equal((await withToken(await signToken({...good,iss:'https://evil.cloudflareaccess.com'}))).status, 403);
const otherKey = await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
assert.equal((await withToken(await signToken(good, otherKey.privateKey))).status, 403, 'forged signature');
const [h,,sig] = (await signToken(good)).split('.');
assert.equal((await withToken(`${h}.${b64url(JSON.stringify({...good,email:'attacker@example.com'}))}.${sig}`)).status, 403, 'tampered payload');
assert.equal((await photosWorker.fetch(new Request(photosOrigin+'/admin'),accessEnv)).status, 403, 'no token');

globalThis.fetch = realFetch;
console.log('Verified community photos: metadata stripping, consent, spam check, origin, size limits, moderation, Access fail-closed, publish/unpublish/delete, rate limiting, and Access token checks.');

// ---------- Equipment inventory ----------

const { default: inventoryWorker, canEdit } = await import('./inventory-worker.mjs');
db.exec(await readFile('migrations/0004_inventory.sql','utf8'));
const media = new Map();
const inventoryEnv = {
  DB:localD1(db),
  MEDIA:{
    async put(key,value){ media.set(key,new Uint8Array(value)); },
    async get(key){ const bytes=media.get(key); return bytes ? {body:new Blob([bytes]).stream(),size:bytes.length} : null; },
    async delete(keys){ for (const key of [keys].flat()) media.delete(key); },
  },
  LOCAL_DEV:true,
  EDITOR_EMAILS:'preview@localhost',
};
const viewerEnv = {...inventoryEnv, EDITOR_EMAILS:'@zahabu.co.ke'};
const invOrigin = 'https://inventory.zahabu.co.ke';
const inv = (path, {method='GET', body, env=inventoryEnv, origin=invOrigin}={}) => inventoryWorker.fetch(new Request(invOrigin+path,{method,headers:{origin,...(body && !(body instanceof FormData)?{'content-type':'application/json'}:{})},...(body?{body:body instanceof FormData?body:JSON.stringify(body)}:{})}),env);

assert.ok(canEdit('Tech@Zahabu.co.ke',{EDITOR_EMAILS:'@zahabu.co.ke'}));
assert.ok(!canEdit('tech@notzahabu.co.ke.evil.com',{EDITOR_EMAILS:'@zahabu.co.ke'}));
assert.ok(!canEdit('staff',{EDITOR_EMAILS:'staff'}), 'service tokens without an email never edit');
assert.equal((await inventoryWorker.fetch(new Request(invOrigin+'/api/items'),{...inventoryEnv, LOCAL_DEV:false})).status, 403, 'inventory must fail closed without Access config');

const mixer = {name:'Yamaha MG16XU mixer', category:'Audio', brand:'Yamaha', model:'MG16XU', serialNumber:'ABC123', quantity:1, location:'Store room', condition:'working', lastTested:'2026-09-01', checkEveryDays:30};
assert.equal((await inv('/api/items',{method:'POST',body:{...mixer,name:''}})).status, 400);
assert.equal((await inv('/api/items',{method:'POST',body:{...mixer,condition:'fine'}})).status, 400);
assert.equal((await inv('/api/items',{method:'POST',body:{...mixer,lastTested:'2026-02-30'}})).status, 400);
assert.equal((await inv('/api/items',{method:'POST',body:{...mixer,quantity:1.5}})).status, 400);
assert.equal((await inv('/api/items',{method:'POST',body:mixer,origin:'https://elsewhere.example'})).status, 403);
assert.equal((await inv('/api/items',{method:'POST',body:mixer,env:viewerEnv})).status, 403, 'viewers cannot add');
const created = await inv('/api/items',{method:'POST',body:mixer});
assert.equal(created.status, 201);
const itemId = (await created.json()).item.id;
assert.equal((await (await inv('/api/items',{env:viewerEnv})).json()).items.length, 1, 'viewers can list');
assert.equal((await (await inv('/api/me',{env:viewerEnv})).json()).canEdit, false);

assert.equal((await inv(`/api/items/${itemId}`,{method:'PUT',body:{...mixer,condition:'needs-attention'}})).status, 200);
const logged = await inv(`/api/items/${itemId}/log`,{method:'POST',body:{kind:'tested',date:'2026-10-01',note:'Channel 3 crackles',condition:'in-repair'}});
assert.equal(logged.status, 200);
const detail = await logged.json();
assert.equal(detail.item.lastTested, '2026-10-01');
assert.equal(detail.item.condition, 'in-repair');
assert.deepEqual(detail.log.map(entry => entry.kind).sort(), ['condition','condition','created','tested']);
await inv(`/api/items/${itemId}/log`,{method:'POST',body:{kind:'tested',date:'2026-09-15'}});
assert.equal((await (await inv(`/api/items/${itemId}`)).json()).item.lastTested, '2026-10-01', 'older checks never move the date back');
assert.equal((await inv(`/api/items/${itemId}/log`,{method:'POST',body:{kind:'tested',date:'2999-01-01'}})).status, 400);
assert.equal((await inv(`/api/items/${itemId}/log`,{method:'POST',body:{kind:'tested'},env:viewerEnv})).status, 403);

const photoForm = (full=jpeg(1800,1200), thumb=jpeg(640,427)) => { const f=new FormData(); f.append('full',new File([full],'f.jpg')); f.append('thumb',new File([thumb],'t.jpg')); return f; };
assert.equal((await inv(`/api/items/${itemId}/photos`,{method:'POST',body:photoForm(new TextEncoder().encode('nope'))})).status, 400);
const firstPhoto = (await (await inv(`/api/items/${itemId}/photos`,{method:'POST',body:photoForm()})).json()).photo.id;
const secondPhoto = (await (await inv(`/api/items/${itemId}/photos`,{method:'POST',body:photoForm()})).json()).photo.id;
for (const bytes of media.values()) assert.ok(!hasText(bytes, 'GPS'));
assert.equal((await (await inv(`/api/items/${itemId}`)).json()).item.coverPhotoId, firstPhoto, 'first photo becomes the cover');
assert.equal((await inv(`/media/thumb/${firstPhoto}.jpg`,{env:viewerEnv})).status, 200);
assert.equal((await inv(`/api/items/${itemId}/photos/${firstPhoto}`,{method:'DELETE'})).status, 200);
assert.equal((await (await inv(`/api/items/${itemId}`)).json()).item.coverPhotoId, secondPhoto, 'cover moves on when deleted');
assert.equal(media.size, 2);

assert.equal((await inv(`/api/items/${itemId}`,{method:'DELETE'})).status, 200);
assert.equal(media.size, 0);
assert.equal((await (await inv('/api/items')).json()).items.length, 0);
for (const path of ['/','/inventory.js','/logo.png']) assert.equal((await inv(path)).status, 200);
console.log('Verified equipment inventory: Access fail-closed, editor vs viewer roles, origin check, validation, check logging, photos and cover, delete cleanup.');

// ---------- Stories (editorial + newsletter) ----------
{

db.exec(await readFile('migrations/0008_stories.sql','utf8'));
db.exec(await readFile('migrations/0009_story_sections.sql','utf8'));
db.exec(await readFile('migrations/0010_mixes.sql','utf8'));
db.exec(await readFile('migrations/0011_story_reads.sql','utf8'));
db.exec(await readFile('migrations/0012_site_stats.sql','utf8'));
db.exec(await readFile('migrations/0013_cloudflare_daily.sql','utf8'));
db.exec(await readFile('migrations/0014_hit_limits.sql','utf8'));
db.exec(await readFile('migrations/0014_hit_limits.sql','utf8'));
const mixDir = `/private/tmp/zahabu-verify-mixes-${process.pid}`;
const brevoCalls = [];
let brevoFail = null;
const storiesEnv = {...photoEnv, MIXES:localR2(mixDir), LOCAL_DEV:true, SITE_ORIGIN:'https://zahabu.co.ke', ALLOWED_ORIGINS:'https://zahabu.co.ke', TURNSTILE_SITE_KEY:'site-key',
  NEWSLETTER_FROM:'stories@zahabu.co.ke', BREVO_LIST_ID:'7',
  BREVO_FAKE:async (path, body, method) => { if (path.startsWith('/contacts/')) { const email = decodeURIComponent(path.slice(10)); if (email === 'gone@example.com') throw Object.assign(new Error('Contact not found'), {code:'document_not_found'}); return email === 'fan@example.com' ? {emailBlacklisted:true, listIds:[7]} : {emailBlacklisted:false, listIds:[7], listUnsubscribed:[]}; } if (brevoFail && path.includes(brevoFail)) throw Object.assign(new Error('Sender not valid'), {code:'invalid_parameter'}); brevoCalls.push({path, body}); return path === '/emailCampaigns' ? {id:42} : {}; }};
const publicEnv = {...storiesEnv, LOCAL_DEV:false};
globalThis.fetch = async (url, init) => String(url).includes('turnstile/v0/siteverify') ? Response.json({success:init.body.get('response') === 'good-token'}) : realFetch(url, init);
const staff = (path, {method='GET', json, body, origin=photosOrigin}={}) => photosWorker.fetch(new Request(photosOrigin+path, {method,
  headers:{origin, ...(json ? {'content-type':'application/json'} : {})}, ...(json ? {body:JSON.stringify(json)} : body ? {body} : {})}), storiesEnv);
const site = (path, init={}, env=publicEnv) => photosWorker.fetch(new Request('https://zahabu.co.ke'+path, init), env);

// Staff only, same-origin writes
assert.equal((await photosWorker.fetch(new Request(photosOrigin+'/admin/api/stories'), {...storiesEnv, LOCAL_DEV:false})).status, 403, 'stories API needs sign-in');
assert.equal((await staff('/admin/api/stories', {method:'POST', json:{title:'x'}, origin:'https://evil.example'})).status, 403, 'cross-site write blocked');
const editorRedirect = await staff('/admin/stories');
assert.equal(editorRedirect.status, 302, 'photos.zahabu.co.ke/admin/stories moves to comms.zahabu.co.ke');
assert.equal(editorRedirect.headers.get('location'), 'https://comms.zahabu.co.ke/');
const comms = (path, env=storiesEnv) => photosWorker.fetch(new Request('https://comms.zahabu.co.ke'+path), env);
const commsHome = await comms('/');
assert.equal(commsHome.status, 200, 'editor served at the root of comms.zahabu.co.ke');
assert.match(await commsHome.text(), /stories\.js/);
assert.equal((await comms('/', {...storiesEnv, LOCAL_DEV:false})).status, 403, 'comms.zahabu.co.ke needs staff sign-in');
assert.equal((await comms('/admin/api/stories', {...storiesEnv, LOCAL_DEV:false})).status, 403);
assert.equal((await comms('/admin/api/stories')).status, 200);
assert.equal((await comms('/admin/messages')).headers.get('location'), 'https://photos.zahabu.co.ke/admin/messages');
assert.equal((await comms('/random')).status, 404);
assert.equal((await staff('/admin/stories.js')).status, 200);

// Body is checked block by block: no HTML, no javascript: links, unknown embeds and block types dropped
const body = [
  {t:'p', c:[{text:'Hello <script>alert(1)</script> '}, {text:'bold', b:true}, {text:' and a ', i:true}, {text:'bad link', href:'javascript:alert(1)'}, {text:' good link', href:'https://zahabu.co.ke/#visit'}]},
  {t:'h2', c:[{text:'A heading'}]},
  {t:'quote', c:[{text:'Line one\nLine two'}]},
  {t:'ul', items:[[{text:'One'}], [{text:''}], [{text:'Two'}]]},
  {t:'embed', url:'https://www.youtube.com/watch?v=dQw4w9WgXcQ'},
  {t:'embed', url:'https://evil.example/player'},
  {t:'embed', url:'https://soundcloud.com/zahabu/sundowner-mix'},
  {t:'img', id:'../../etc/passwd'},
  {t:'script', c:[{text:'nope'}]},
  {t:'hr'}, {t:'hr'},
  {t:'p', c:[{text:'   '}]},
];
const {blocks} = storiesForTestsModule.cleanBody(body);
assert.deepEqual(blocks.map(b => b.t), ['p', 'h2', 'quote', 'ul', 'embed', 'embed', 'hr']);
assert.equal(blocks[0].c.find(r => r.text === 'bad link').href, undefined, 'javascript: link dropped');
assert.equal(blocks[3].items.length, 2, 'empty list item dropped');

// Create, conflict check, publish
let created = await staff('/admin/api/stories', {method:'POST', json:{title:'Sundowner season & <more>', subtitle:'Every Friday', author:'Comms', body}});
assert.equal(created.status, 201);
let story = (await created.json()).story;
assert.equal(story.status, 'draft');
assert.equal(story.createdBy, 'preview@localhost');
assert.equal((await site('/stories/sundowner-season-and-more')).status, 404, 'drafts are not public');
const firstSave = story.updatedAt;
await new Promise(resolve => setTimeout(resolve, 5));
let saved = await staff(`/admin/api/stories/${story.id}`, {method:'PUT', json:{...story, body, baseUpdatedAt:firstSave}});
assert.equal(saved.status, 200);
story = (await saved.json()).story;
const stale = await staff(`/admin/api/stories/${story.id}`, {method:'PUT', json:{...story, body, title:'Older copy', baseUpdatedAt:firstSave}});
assert.equal(stale.status, 409, 'a stale save is refused');
const staleBody = await stale.json();
assert.ok(staleBody.conflict && staleBody.updatedBy === 'preview@localhost' && staleBody.updatedAt === story.updatedAt, 'says who saved and when');
const forced = await staff(`/admin/api/stories/${story.id}`, {method:'PUT', json:{...story, body, title:'Older copy', baseUpdatedAt:firstSave, force:true}});
assert.equal(forced.status, 200, '"Keep mine" overrides');
assert.equal((await forced.json()).story.title, 'Older copy');
story = (await (await staff(`/admin/api/stories/${story.id}`, {method:'PUT', json:{...story, body, title:'Sundowner season & <more>'}})).json()).story;
const preview = await staff(`/admin/stories/${story.id}/preview`);
assert.equal(preview.status, 200);
assert.match(await preview.text(), /not published yet/);
assert.equal((await staff(`/admin/api/stories/${story.id}/send`, {method:'POST'})).status, 400, 'cannot email a draft');
const empty = (await (await staff('/admin/api/stories', {method:'POST', json:{}})).json()).story;
assert.equal((await staff(`/admin/api/stories/${empty.id}/publish`, {method:'POST'})).status, 400, 'needs a title and text');
assert.equal((await staff(`/admin/api/stories/${empty.id}`, {method:'DELETE'})).status, 200, 'drafts can be deleted');

let published = await staff(`/admin/api/stories/${story.id}/publish`, {method:'POST'});
assert.equal(published.status, 200);
story = (await published.json()).story;
assert.equal(story.slug, 'sundowner-season-and-more');
assert.ok(story.publishedAt);
assert.equal((await staff(`/admin/api/stories/${story.id}`, {method:'DELETE'})).status, 400, 'published stories must be unpublished first');
const twin = (await (await staff('/admin/api/stories', {method:'POST', json:{title:'Sundowner season & more', body}})).json()).story;
assert.equal((await (await staff(`/admin/api/stories/${twin.id}/publish`, {method:'POST'})).json()).story.slug, 'sundowner-season-and-more-2', 'slugs stay unique');
const reserved = (await (await staff('/admin/api/stories', {method:'POST', json:{title:'Media', body}})).json()).story;
assert.equal((await (await staff(`/admin/api/stories/${reserved.id}/publish`, {method:'POST'})).json()).story.slug, 'media-story', 'reserved paths are not used as slugs');

// Public pages
const page = await site('/stories/sundowner-season-and-more');
assert.equal(page.status, 200);
const html = await page.text();
assert.ok(html.includes('Sundowner season &amp; &lt;more&gt;'), 'title escaped');
assert.ok(!html.includes('<script>alert(1)</script>') && html.includes('Hello &lt;script&gt;'), 'body text escaped');
assert.ok(!html.includes('javascript:'), 'no javascript: links');
assert.ok(html.includes('href="https://zahabu.co.ke/#visit"'));
assert.ok(html.includes('data-src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'YouTube player waits for a tap');
assert.ok(html.includes('w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fzahabu%2Fsundowner-mix'));
assert.ok(!html.includes('evil.example'));
assert.ok(html.includes('Line one<br>Line two'));
assert.ok(html.includes('"@type":"Article"'));
assert.ok(html.includes('wa.me/?text='), 'WhatsApp share');
assert.ok(html.includes('class="subscribe"'), 'subscribe box shows once Brevo is set up');
const csp = page.headers.get('content-security-policy');
assert.match(csp, /script-src 'nonce-[0-9a-f]+' https:\/\/challenges\.cloudflare\.com/);
assert.ok(!/script-src[^;]*unsafe-inline/.test(csp));
const index = await (await site('/stories')).text();
assert.ok(index.includes('/stories/sundowner-season-and-more') && index.includes('card lead'));
assert.equal((await site('/stories/sundowner-season-and-more/')).status, 301, 'trailing slash redirects');
assert.equal((await site('/stories/no-such-story')).status, 404);
assert.equal(new URL((await photosWorker.fetch(new Request('https://www.zahabu.co.ke/stories'), publicEnv)).headers.get('location')).host, 'zahabu.co.ke', 'www redirects');
assert.equal((await photosWorker.fetch(new Request('https://zahabu.co.ke/admin/api/stories'), storiesEnv)).status, 404, 'staff area is only on photos.zahabu.co.ke');
const feedXml = await (await site('/stories/feed.xml')).text();
assert.ok(feedXml.includes('<link>https://zahabu.co.ke/stories/sundowner-season-and-more</link>') && feedXml.includes('<content:encoded><![CDATA['));
assert.ok((await (await site('/stories/sitemap.xml')).text()).includes('<loc>https://zahabu.co.ke/stories/sundowner-season-and-more</loc>'));
const latest = await (await site('/stories/api/latest?limit=2')).json();
assert.equal(latest.stories.length, 2);
assert.equal(latest.stories[0].url.startsWith('https://zahabu.co.ke/stories/'), true);
assert.equal((await (await site('/stories', {}, {...publicEnv, BREVO_LIST_ID:''})).text()).includes('class="subscribe"'), false, 'no subscribe box without Brevo');

// Photos: re-stripped server-side, public only by id
const upload = new FormData();
upload.append('large', new Blob([jpeg(1600, 1067)], {type:'image/jpeg'}), 'large.jpg');
upload.append('small', new Blob([jpeg(800, 533)], {type:'image/jpeg'}), 'small.jpg');
const uploaded = await staff('/admin/api/story-images', {method:'POST', body:upload});
assert.equal(uploaded.status, 201);
const image = await uploaded.json();
assert.equal(image.width, 1600);
assert.ok(!hasText(bucket.get(`stories/${image.id}-1600.jpg`), 'GPS'), 'location data stripped');
const mediaResponse = await site(`/stories/media/${image.id}-800.jpg`);
assert.equal(mediaResponse.status, 200);
assert.match(mediaResponse.headers.get('cache-control'), /immutable/);
const badUpload = new FormData();
badUpload.append('large', new Blob(['<svg onload=alert(1)>']), 'x.jpg');
badUpload.append('small', new Blob(['<svg>']), 'y.jpg');
assert.equal((await staff('/admin/api/story-images', {method:'POST', body:badUpload})).status, 400);

// Subscribing: Turnstile, double opt-in by button, same answer for everyone, rate limit
const subscribeForm = (email, token='good-token') => { const form = new FormData(); form.append('email', email); form.append('cf-turnstile-response', token); return form; };
const subscribeCall = (email, token, ip='10.0.0.1') => site('/stories/api/subscribe', {method:'POST', headers:{origin:'https://zahabu.co.ke', 'cf-connecting-ip':ip}, body:subscribeForm(email, token)});
assert.equal((await subscribeCall('fan@example.com', 'bad-token')).status, 400, 'spam check');
assert.equal((await site('/stories/api/subscribe', {method:'POST', headers:{origin:'https://evil.example'}, body:subscribeForm('fan@example.com')})).status, 403);
assert.equal((await subscribeCall('not-an-email')).status, 400);
brevoCalls.length = 0;
const joined = await subscribeCall('Fan@Example.com');
assert.equal(joined.status, 201);
const confirmMail = brevoCalls.find(call => call.path === '/smtp/email');
assert.equal(confirmMail.body.to[0].email, 'fan@example.com');
const token = confirmMail.body.htmlContent.match(/confirm\?t=([0-9a-f]{48})/)[1];
let subscriber = db.prepare('SELECT status FROM subscribers WHERE email = ?').get('fan@example.com');
assert.equal(subscriber.status, 'pending');
const confirmPage = await (await site(`/stories/confirm?t=${token}`)).text();
assert.ok(confirmPage.includes('method="post"') && db.prepare('SELECT status FROM subscribers WHERE email = ?').get('fan@example.com').status === 'pending', 'opening the link alone does not confirm (email scanners)');
brevoCalls.length = 0;
const confirmForm = new FormData(); confirmForm.append('t', token);
const confirmed = await site('/stories/api/confirm', {method:'POST', headers:{origin:'https://zahabu.co.ke'}, body:confirmForm});
assert.equal(confirmed.status, 200);
assert.equal(db.prepare('SELECT status FROM subscribers WHERE email = ?').get('fan@example.com').status, 'confirmed');
assert.deepEqual(brevoCalls[0], {path:'/contacts', body:{email:'fan@example.com', listIds:[7], updateEnabled:true, emailBlacklisted:false}});
brevoCalls.length = 0;
const again = await subscribeCall('fan@example.com');
assert.equal(again.status, 201, 'same answer for someone already subscribed');
assert.equal(brevoCalls.length, 0, 'and no second email');
for (let n = 0; n < 4; n++) await subscribeCall(`person${n}@example.com`, 'good-token', '10.0.0.9');
assert.equal((await subscribeCall('person9@example.com', 'good-token', '10.0.0.9')).status, 201);
assert.equal((await subscribeCall('person10@example.com', 'good-token', '10.0.0.9')).status, 429, 'rate limited per connection');
assert.equal((await site('/stories/api/subscribe', {method:'POST', headers:{origin:'https://zahabu.co.ke'}, body:subscribeForm('x@example.com')}, {...publicEnv, BREVO_LIST_ID:''})).status, 503);

// Newsletter: test email, send once, failures free the story for another try
brevoCalls.length = 0;
assert.equal((await staff(`/admin/api/stories/${story.id}/test-email`, {method:'POST', json:{to:'me@zahabu.co.ke'}})).status, 200);
assert.match(brevoCalls[0].body.htmlContent, /Test email: only you got this/);
assert.equal(brevoCalls[0].body.to[0].email, 'me@zahabu.co.ke');
brevoFail = 'sendNow';
const failed = await staff(`/admin/api/stories/${story.id}/send`, {method:'POST'});
assert.equal(failed.status, 502);
assert.match((await (await staff(`/admin/api/stories/${story.id}`)).json()).story.newsletterError, /Sender not valid/);
brevoFail = null;
brevoCalls.length = 0;
assert.equal((await staff(`/admin/api/stories/${story.id}/send`, {method:'POST'})).status, 200);
const campaign = brevoCalls.find(call => call.path === '/emailCampaigns').body;
assert.deepEqual(campaign.recipients, {listIds:[7]});
assert.equal(campaign.tag, undefined, 'no campaign tag (refused on Brevo free plan)');
assert.equal(campaign.subject, 'Sundowner season & <more>');
assert.ok(campaign.htmlContent.includes('{{ unsubscribe }}'), 'Brevo unsubscribe link');
assert.ok(campaign.htmlContent.includes('Sundowner season &amp; &lt;more&gt;'), 'email escapes the title');
assert.ok(!campaign.htmlContent.includes('<script>alert'), 'email escapes the body');
assert.ok(brevoCalls.some(call => call.path === '/emailCampaigns/42/sendNow'));
assert.equal((await staff(`/admin/api/stories/${story.id}/send`, {method:'POST'})).status, 409, 'never sent twice');
const listing = await (await staff('/admin/api/stories')).json();
assert.equal(listing.subscribers.confirmed, 1);
assert.ok(listing.stories.find(s => s.id === story.id).newsletterSentAt);

// Brevo webhook: public address, so every event is checked back with Brevo before anyone is marked unsubscribed
const hook = events => site('/stories/api/brevo-webhook', {method:'POST', body:JSON.stringify(events)});
db.prepare("UPDATE subscribers SET status = 'confirmed' WHERE email IN ('person0@example.com', 'person1@example.com')").run();
db.prepare("INSERT INTO subscribers (id, email, status, token, created_at) VALUES ('g1', 'gone@example.com', 'confirmed', 't', '2026-01-01')").run();
assert.equal((await (await hook({event:'unsubscribed', email:'person0@example.com'})).json()).marked, 0, 'a fake event for someone still on the list changes nothing');
assert.equal(db.prepare('SELECT status FROM subscribers WHERE email = ?').get('person0@example.com').status, 'confirmed');
assert.equal((await (await hook([{event:'unsubscribed', email:'Fan@example.com'}, {event:'hard_bounce', email:'gone@example.com'}, {event:'opened', email:'person1@example.com'}])).json()).marked, 2);
assert.equal(db.prepare('SELECT status FROM subscribers WHERE email = ?').get('fan@example.com').status, 'unsubscribed');
assert.equal(db.prepare('SELECT status FROM subscribers WHERE email = ?').get('gone@example.com').status, 'unsubscribed');
assert.equal(db.prepare('SELECT status FROM subscribers WHERE email = ?').get('person1@example.com').status, 'confirmed', 'other events ignored');

// Sections: seeded four, staff can add/rename/reorder/delete-if-empty; stories show their section
let sectionList = (await (await staff('/admin/api/story-sections')).json()).sections;
assert.deepEqual(sectionList.map(x => x.name), ['News', 'Features', 'Interviews', 'Mixes & music']);
assert.equal((await staff('/admin/api/story-sections', {method:'POST', json:{name:'Food'}, origin:'https://evil.example'})).status, 403);
sectionList = (await (await staff('/admin/api/story-sections', {method:'POST', json:{name:'Food & drink'}})).json()).sections;
const food = sectionList.find(x => x.name === 'Food & drink');
assert.equal(food.slug, 'food-and-drink');
sectionList = (await (await staff(`/admin/api/story-sections/${food.id}`, {method:'PUT', json:{name:'Food', description:'From the kitchen'}})).json()).sections;
assert.equal(sectionList.find(x => x.id === food.id).slug, 'food-and-drink', 'renaming keeps the address');
sectionList = (await (await staff('/admin/api/story-sections/order', {method:'POST', json:{ids:[food.id, ...sectionList.filter(x => x.id !== food.id).map(x => x.id)]}})).json()).sections;
assert.equal(sectionList[0].id, food.id, 'reordered');
assert.equal((await staff(`/admin/api/stories/${story.id}`, {method:'PUT', json:{...story, body, sectionId:'no-such-section'}})).status, 400);
story = (await (await staff(`/admin/api/stories/${story.id}`, {method:'PUT', json:{...story, body, sectionId:'sec-features'}})).json()).story;
assert.equal(story.sectionId, 'sec-features');
assert.equal((await staff('/admin/api/story-sections/sec-features', {method:'DELETE'})).status, 400, 'sections with stories cannot be deleted');
assert.equal((await staff(`/admin/api/story-sections/${food.id}`, {method:'DELETE'})).status, 200, 'empty sections can');
const featuresPage = await site('/stories/section/features');
assert.equal(featuresPage.status, 200);
const featuresHtml = await featuresPage.text();
assert.ok(featuresHtml.includes('sundowner-season-and-more') && !featuresHtml.includes('media-story'), 'section page lists only its stories');
assert.ok(featuresHtml.includes('aria-current="page">Features</a>'), 'section tab marked');
assert.equal((await site('/stories/section/interviews')).status, 200, 'empty section page still answers');
assert.equal((await site('/stories/section/nope')).status, 404);
const allHtml = await (await site('/stories')).text();
assert.ok(allHtml.includes('href="https://zahabu.co.ke/stories/section/features"') && !allHtml.includes('/stories/section/interviews'), 'tabs only for sections with stories');
assert.ok(allHtml.includes('Features · '), 'card shows its section');
const storyHtml = await (await site('/stories/sundowner-season-and-more')).text();
assert.ok(storyHtml.includes('class="eyebrow" href="https://zahabu.co.ke/stories/section/features">Features</a>') && storyHtml.includes('"articleSection":"Features"'));
assert.ok((await (await site('/stories/sitemap.xml')).text()).includes('/stories/section/features'));
assert.equal((await (await site('/stories/api/latest')).json()).stories.find(x => x.slug === 'sundowner-season-and-more').section, 'Features');

// Card blurbs: the story's opening lines (longer on the big first card), also in /stories/api/latest
const blurbIndex = await (await site('/stories')).text();
assert.ok(blurbIndex.includes('class="blurb">Hello &lt;script&gt;alert(1)&lt;/script&gt; bold and a bad link good link Line one Line two</p>'), 'escaped blurb from the opening lines');
assert.ok(blurbIndex.includes('Read the story'), 'big first card has a Read button');
const latestBlurb = (await (await site('/stories/api/latest')).json()).stories[0];
assert.ok(latestBlurb.excerpt.startsWith('Hello <script>'), 'raw text in JSON (the page sets it with textContent)');
const longStory = storiesForTestsModule.cleanBody([{t:'p', c:[{text:Array.from({length:80}, (_, i) => `word${i}`).join(' ')}]}]).blocks;
assert.ok(storiesForTestsModule.excerpt(longStory, 10).endsWith('word9…'));

// Home page: newest story per section, in section order; falls back to newest overall
const twinStory = (await (await staff(`/admin/api/stories/${twin.id}`)).json()).story;
await staff(`/admin/api/stories/${twin.id}`, {method:'PUT', json:{...twinStory, sectionId:'sec-news'}});
const perSection = (await (await site('/stories/api/latest?by=section&limit=8')).json()).stories;
assert.deepEqual(perSection.map(x => x.section), ['News', 'Features'], 'one per section, in section order');
assert.equal(perSection[0].slug, 'sundowner-season-and-more-2');
assert.equal(perSection[1].sectionSlug, 'features');
await staff(`/admin/api/stories/${twin.id}`, {method:'PUT', json:{...twinStory, sectionId:null}});

// Layout blocks: gallery, photo + text, highlighted note, event card
const imageA = image.id;
const richBody = [...body,
  {t:'callout', text:'Doors at 4pm.\nTickets: https://tickets.example/zahabu <script>x</script>\n\nSecond line'},
  {t:'gallery', images:[{id:imageA}, {id:'bad'}, {id:imageA}], alt:'The garden', caption:'Friday night'},
  {t:'split', id:imageA, alt:'DJ booth', text:'Words beside the photo', side:'right'},
  {t:'split', id:'not-an-id', text:'dropped'},
  {t:'event', title:'Zahabu Sundowner', date:'2026-12-05', time:'4pm till late', place:'The Mall rooftop', link:'javascript:alert(1)', label:'Tickets'},
  {t:'event', title:'Bad date', date:'2026-02-30', link:'https://tickets.example/x'},
  {t:'event', title:''},
];
const richClean = storiesForTestsModule.cleanBody(richBody).blocks.slice(blocks.length);
assert.deepEqual(richClean.map(b => b.t), ['callout', 'gallery', 'split', 'event', 'event']);
assert.equal(richClean[1].images.length, 2, 'bad gallery ids dropped');
assert.equal(richClean[3].link, '', 'javascript: event link dropped');
assert.equal(richClean[4].date, '', 'impossible date dropped');
story = (await (await staff(`/admin/api/stories/${story.id}`, {method:'PUT', json:{...story, body:richBody, sectionId:'sec-features'}})).json()).story;
const richHtml = await (await site('/stories/sundowner-season-and-more')).text();
assert.ok(richHtml.includes('<aside class="callout"><p>Doors at 4pm.<br>Tickets: <a href="https://tickets.example/zahabu">https://tickets.example/zahabu</a> &lt;script&gt;x&lt;/script&gt;</p><p>Second line</p></aside>'), 'callout escaped, links clickable');
assert.ok(richHtml.includes('class="gallery two"') && richHtml.includes('alt="The garden"'));
assert.ok(richHtml.includes('class="split right"') && richHtml.includes('Words beside the photo'));
assert.ok(richHtml.includes('class="event-card"') && richHtml.includes('<span>Dec</span><b>5</b><span>Sat</span>') && richHtml.includes('Saturday, 5 December 2026 · 4pm till late · The Mall rooftop'));
assert.ok(!richHtml.includes('javascript:'));
brevoCalls.length = 0;
assert.equal((await staff(`/admin/api/stories/${story.id}/test-email`, {method:'POST', json:{to:'me@zahabu.co.ke'}})).status, 200);
const richEmail = brevoCalls[0].body.htmlContent;
assert.ok(richEmail.includes('Zahabu Stories · Features'), 'email shows the section');
assert.ok(richEmail.includes('Zahabu Sundowner') && richEmail.includes('Doors at 4pm.') && richEmail.includes('Friday night') && richEmail.includes('Words beside the photo'));
assert.ok(!richEmail.includes('<script>x'));
assert.ok(richEmail.includes("font-family:'Zahabu Futura'") || richEmail.includes("'Zahabu Futura'"), 'email uses the site font');
assert.ok(!/font-family:Futura/.test(richEmail), 'never the built-in Futura');
const richFeed = await (await site('/stories/feed.xml')).text();
assert.ok(richFeed.includes('<category>Features</category>'));

// Mixes: upload in 8 MB parts, stream with Range, Mix block on web/email/feed, library, delete rules
const mixBytes = new Uint8Array(20 * 1024 * 1024).map((_, i) => i % 251);
assert.equal((await staff('/admin/api/mixes', {method:'POST', json:{size:mixBytes.length}, origin:'https://evil.example'})).status, 403);
assert.equal((await staff('/admin/api/mixes', {method:'POST', json:{size:400 * 1024 * 1024}})).status, 413, 'too big');
const createdMix = await (await staff('/admin/api/mixes', {method:'POST', json:{size:mixBytes.length, title:'Sundowner <session>', artist:'DJ Test', recorded:'Live, 4 Dec', durationSeconds:3725, bitrateKbps:128, originalName:'set.wav', artworkId:image.id}})).json();
assert.equal(createdMix.parts, 3);
assert.equal((await site(`/stories/mixes/${createdMix.id}.mp3`)).status, 404, 'not playable until the upload finishes');
assert.equal((await staff(`/admin/api/mixes/${createdMix.id}/parts/1`, {method:'PUT', body:new Uint8Array(createdMix.partBytes + 1)})).status, 400, 'oversized part refused');
const mixParts = [];
for (let n = 1; n <= createdMix.parts; n++) {
  const piece = mixBytes.subarray((n - 1) * createdMix.partBytes, n * createdMix.partBytes);
  const res = await photosWorker.fetch(new Request(`${photosOrigin}/admin/api/mixes/${createdMix.id}/parts/${n}`, {method:'PUT', headers:{origin:photosOrigin, 'content-length':String(piece.length)}, body:piece}), storiesEnv);
  assert.equal(res.status, 200);
  mixParts.push(await res.json());
}
assert.equal((await staff(`/admin/api/mixes/${createdMix.id}/complete`, {method:'POST', json:{parts:mixParts.slice(0, 2)}})).status, 400, 'missing parts');
const readyMix = (await (await staff(`/admin/api/mixes/${createdMix.id}/complete`, {method:'POST', json:{parts:mixParts}})).json()).mix;
assert.equal(readyMix.status, 'ready');
assert.equal(readyMix.sizeBytes, mixBytes.length);
const fullStream = await site(`/stories/mixes/${createdMix.id}.mp3`);
assert.equal(fullStream.status, 200);
assert.equal(fullStream.headers.get('content-type'), 'audio/mpeg');
assert.equal(fullStream.headers.get('accept-ranges'), 'bytes');
assert.deepEqual(new Uint8Array(await fullStream.arrayBuffer()).subarray(8388600, 8388620), mixBytes.subarray(8388600, 8388620), 'parts joined in order');
const ranged = await site(`/stories/mixes/${createdMix.id}.mp3`, {headers:{range:'bytes=100-199'}});
assert.equal(ranged.status, 206);
assert.equal(ranged.headers.get('content-range'), `bytes 100-199/${mixBytes.length}`);
assert.deepEqual(new Uint8Array(await ranged.arrayBuffer()), mixBytes.subarray(100, 200));
const tail = await site(`/stories/mixes/${createdMix.id}.mp3`, {headers:{range:'bytes=-50'}});
assert.equal(tail.headers.get('content-range'), `bytes ${mixBytes.length - 50}-${mixBytes.length - 1}/${mixBytes.length}`);
assert.equal((await site(`/stories/mixes/${createdMix.id}.mp3`, {method:'HEAD'})).headers.get('content-length'), String(mixBytes.length));
const openEnded = await site(`/stories/mixes/${createdMix.id}.mp3`, {headers:{range:'bytes=0-'}});
assert.equal(openEnded.status, 206, 'browsers start playback with bytes=0-');
assert.equal(openEnded.headers.get('content-range'), `bytes 0-${mixBytes.length - 1}/${mixBytes.length}`);
assert.equal(openEnded.headers.get('content-length'), String(mixBytes.length));
const seekTo = await site(`/stories/mixes/${createdMix.id}.mp3`, {headers:{range:`bytes=${mixBytes.length - 10}-`}});
assert.equal(seekTo.headers.get('content-range'), `bytes ${mixBytes.length - 10}-${mixBytes.length - 1}/${mixBytes.length}`);
assert.deepEqual(new Uint8Array(await seekTo.arrayBuffer()), mixBytes.subarray(mixBytes.length - 10));
assert.equal((await site(`/stories/mixes/${createdMix.id}.mp3`, {headers:{range:`bytes=${mixBytes.length}-`}})).status, 416, 'past the end');
assert.equal((await site(`/stories/mixes/${createdMix.id}.mp3`, {headers:{range:'bytes=0-1,5-9'}})).status, 200, 'multi-range: whole file');
for (const res of [ranged, tail, openEnded, seekTo]) assert.ok(!/NaN/.test(res.headers.get('content-range')), 'never NaN');
let mixLib = await (await staff('/admin/api/mixes')).json();
assert.equal(mixLib.usedBytes, mixBytes.length);
assert.equal(mixLib.mixes[0].usedIn, 0);
// In a story
const mixBlock = {t:'mix', id:createdMix.id, title:'Sundowner <session>', artist:'DJ Test', recorded:'Live, 4 Dec', artworkId:image.id};
assert.deepEqual(storiesForTestsModule.cleanBody([mixBlock, {t:'mix', id:'nope'}]).blocks, [mixBlock], 'bad mix ids dropped');
story = (await (await staff(`/admin/api/stories/${story.id}`, {method:'PUT', json:{...story, body:[...body, mixBlock]}})).json()).story;
const mixPage = await (await site('/stories/sundowner-season-and-more')).text();
assert.ok(mixPage.includes(`<audio class="mix-audio" controls preload="none" controlsList="nodownload" src="/stories/mixes/${createdMix.id}.mp3?v=2">`), 'player, nothing preloaded, no download button');
assert.ok(mixPage.includes('Sundowner &lt;session&gt;') && mixPage.includes('DJ Test · Live, 4 Dec') && mixPage.includes('/ 1:02:05'), 'details and duration');
assert.ok(!mixPage.includes('<session>'));
brevoCalls.length = 0;
await staff(`/admin/api/stories/${story.id}/test-email`, {method:'POST', json:{to:'me@zahabu.co.ke'}});
assert.ok(brevoCalls[0].body.htmlContent.includes(`https://zahabu.co.ke/stories/sundowner-season-and-more#mix-${createdMix.id}`), 'email Listen button opens the story at the mix');
assert.ok((await (await site('/stories/feed.xml')).text()).includes(`/stories/sundowner-season-and-more#mix-${createdMix.id}`));
mixLib = await (await staff('/admin/api/mixes')).json();
assert.equal(mixLib.mixes[0].usedIn, 1);
assert.equal((await staff(`/admin/api/mixes/${createdMix.id}`, {method:'DELETE'})).status, 400, 'a mix in a story cannot be deleted');
story = (await (await staff(`/admin/api/stories/${story.id}`, {method:'PUT', json:{...story, body}})).json()).story;
assert.equal((await staff(`/admin/api/mixes/${createdMix.id}`, {method:'DELETE'})).status, 200);
assert.equal((await site(`/stories/mixes/${createdMix.id}.mp3`)).status, 404, 'gone from storage');
await rm(mixDir, {recursive:true, force:true});

// Read counter: staff-only numbers, one per visitor per story per day, no bots
{
  const reader = {'user-agent':'Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile', 'cf-connecting-ip':'198.51.100.7', origin:'https://zahabu.co.ke'};
  const read = (headers=reader, body=story.id) => site('/stories/api/read', {method:'POST', headers, body});
  const livePage = await (await site('/stories/sundowner-season-and-more')).text();
  assert.ok(livePage.includes(`data-read="${story.id}"`) && livePage.includes("/stories/api/read"), 'story page pings the counter');
  assert.ok(!/\d+ reads?/i.test(livePage), 'count never shown publicly');
  assert.ok(!(await (await staff(`/admin/stories/${story.id}/preview`)).text()).includes('data-read='), 'staff previews are not counted');
  assert.equal((await read()).status, 204);
  assert.equal((await read()).status, 204, 'same visitor again');
  await read({...reader, 'cf-connecting-ip':'198.51.100.8'});
  await read({...reader, 'user-agent':'WhatsApp/2.23 A'});
  await read({...reader, 'user-agent':'Googlebot/2.1'});
  await read({...reader, 'user-agent':''});
  assert.equal((await read({...reader, origin:'https://evil.example'})).status, 403, 'other sites cannot count');
  assert.equal((await read(reader, 'not-an-id')).status, 400);
  assert.equal((await site('/stories/api/read')).status, 405);
  let row = (await (await staff('/admin/api/stories')).json()).stories.find(item => item.id === story.id);
  assert.equal(row.reads, 2, 'two people, each counted once; bots and previews skipped');
  assert.equal(row.readsWeek, 2);
  // Older days add to the total but not to "this week"; visitor hashes from before yesterday are cleared.
  db.prepare('INSERT INTO story_reads (story_id, day, reads) VALUES (?, ?, ?)').run(story.id, '2026-01-01', 5);
  db.prepare('INSERT INTO story_read_seen (key, day) VALUES (?, ?)').run('old', '2026-01-01');
  await read({...reader, 'cf-connecting-ip':'198.51.100.9'});
  row = (await (await staff('/admin/api/stories')).json()).stories.find(item => item.id === story.id);
  assert.equal(row.reads, 8);
  assert.equal(row.readsWeek, 3);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM story_read_seen WHERE key = 'old'").get().n, 0, 'old visitor hashes deleted');
  assert.ok(!db.prepare('SELECT key FROM story_read_seen').all().some(r => r.key.includes('198.51')), 'no IPs stored');
}

// Unpublish takes it off the site
assert.equal((await staff(`/admin/api/stories/${story.id}/unpublish`, {method:'POST'})).status, 200);
assert.equal((await site('/stories/sundowner-season-and-more')).status, 404);
assert.equal((await site('/stories/api/read', {method:'POST', headers:{'user-agent':'Mozilla/5.0', 'cf-connecting-ip':'198.51.100.10', origin:'https://zahabu.co.ke'}, body:story.id})).status, 204);
assert.equal((await (await staff('/admin/api/stories')).json()).stories.find(item => item.id === story.id).reads, 8, 'unpublished stories stop counting');
// Site numbers (0012) and the staff Overview
{
  const browser = {'user-agent':'Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile', origin:'https://zahabu.co.ke', 'content-type':'text/plain'};
  const hit = (body, headers=browser) => site('/stories/api/hit', {method:'POST', headers, body:JSON.stringify(body)});
  assert.equal((await hit([{k:'view', v:'home'}, {k:'visit'}, {k:'device', v:'phone'}, {k:'ref', v:'instagram.com'}, {k:'nonsense', v:'x'}])).status, 204);
  assert.equal((await hit([{k:'view', v:'home'}, {k:'click', v:'WhatsApp<script>'}])).status, 204);
  assert.equal((await hit([{k:'view', v:'home'}], {...browser, 'user-agent':'facebookexternalhit/1.1'})).status, 204, 'bots get a quiet 204');
  assert.equal((await hit([{k:'view', v:'home'}], {...browser, origin:'https://evil.example'})).status, 403, 'other sites refused');
  assert.equal((await site('/stories/api/hit')).status, 405);
  assert.equal((await site('/stories/api/hit', {method:'POST', headers:browser, body:'not json'})).status, 400);
  const rows = db.prepare('SELECT kind, key, count FROM site_stats ORDER BY kind, key').all().map(r => ({...r}));
  assert.deepEqual(rows, [{kind:'click', key:'WhatsAppscript', count:1}, {kind:'device', key:'phone', count:1}, {kind:'ref', key:'instagram.com', count:1}, {kind:'view', key:'home', count:2}, {kind:'visit', key:'', count:1}], 'counts kept, bots and unknown kinds skipped, markup stripped');
  assert.equal((await photosWorker.fetch(new Request(photosOrigin+'/admin/api/overview'), {...storiesEnv, LOCAL_DEV:false})).status, 403, 'overview needs sign-in');
  const ov = await (await staff('/admin/api/overview?days=all')).json();
  assert.equal(ov.counting, true);
  assert.equal(ov.stats.find(r => r.kind === 'view' && r.key === 'home').count, 2);
  assert.ok(Array.isArray(ov.reads) && ov.reads.length > 0 && 'title' in ov.reads[0], 'story reads come with titles');
  assert.ok(Array.isArray(ov.subscribers) && Array.isArray(ov.contact) && Array.isArray(ov.vendors) && Array.isArray(ov.photos));
  const page = await staff('/admin/overview');
  assert.equal(page.status, 200); assert.match(await page.text(), /overview\.js/);
  assert.equal((await comms('/admin/overview')).headers.get('location'), 'https://photos.zahabu.co.ke/admin/overview', 'comms host sends Overview to photos host');
  const storyHtml = await (await site('/stories')).text();
  assert.match(storyHtml, /<script nonce="[^"]+" src="https:\/\/zahabu\.co\.ke\/zahabu-stats\.js" defer><\/script>/, 'stories pages load the counter with the CSP nonce');
}
// Count limits (0014): 500 counts and 50 visits per connection a day; other connections unaffected; no addresses kept
{
  const from = ip => ({'user-agent':'Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile', origin:'https://zahabu.co.ke', 'content-type':'text/plain', 'cf-connecting-ip':ip});
  const hit = (body, ip) => site('/stories/api/hit', {method:'POST', headers:from(ip), body:JSON.stringify(body)});
  const n = (kind, key) => db.prepare('SELECT COALESCE(SUM(count), 0) AS n FROM site_stats WHERE kind = ? AND key = ?').get(kind, key).n;
  const v0 = n('visit', '');
  for (let i = 0; i < 15; i++) assert.equal((await hit(Array(4).fill({k:'visit'}), '203.0.113.7')).status, 204);   // 60 visit attempts
  assert.equal(n('visit', '') - v0, 50, '50 visits a day for one connection');
  for (let i = 0; i < 60; i++) await hit(Array(8).fill({k:'play', v:'limit-test'}), '203.0.113.7');                    // 480 play attempts
  const visitsBefore = n('visit', '');
  await hit([{k:'visit'}, {k:'play', v:'limit-test'}], '198.51.100.2');
  assert.equal(n('visit', '') - visitsBefore, 1, 'another connection still counts');
  assert.equal(n('play', 'limit-test'), 441, '500 counts a day for one connection: 60 went on visit attempts, so 440 plays, + 1 from elsewhere');
  const kept = db.prepare('SELECT who FROM hit_allowance').all().map(r => r.who);
  assert.ok(kept.length === 2 && kept.every(w => /^[0-9a-f]{64}$/.test(w)), 'only scrambled codes are kept');
  db.prepare("INSERT INTO hit_allowance (day, who, hits) VALUES ('2000-01-01', 'old', 1)").run();
  await hit([{k:'view', v:'limit-test'}], '192.0.2.9');
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM hit_allowance WHERE day = '2000-01-01'").get().c, 0, 'old days are cleared');
}
// admin.zahabu.co.ke: every staff tool at one address
{
  const adminEnv2 = {...storiesEnv, TRACKER:{fetch:req => worker.fetch(req, env)}, INVENTORY:{fetch:req => inventoryWorker.fetch(req, inventoryEnv)}};
  const A = 'https://admin.zahabu.co.ke';
  const adm = (path, init={}, e=adminEnv2) => photosWorker.fetch(new Request(A+path, init), e);
  for (const [path, script] of [['/overview', 'overview.js'], ['/stories', 'stories.js'], ['/photos', 'admin.js'], ['/messages', 'messages.js']]) {
    const r = await adm(path); assert.equal(r.status, 200, path); assert.match(await r.text(), new RegExp(script.replace('.', '\\.')), path);
  }
  assert.equal((await adm('/admin/api/overview')).status, 200, 'APIs keep their /admin/ paths');
  assert.equal((await adm('/tracker')).headers.get('location'), A+'/tracker/');
  const trackerPage = await adm('/tracker/'); assert.equal(trackerPage.status, 200); assert.match(await trackerPage.text(), /tracker\.js/);
  assert.equal((await adm('/tracker/tracker.js')).status, 200, 'tracker assets load under the prefix');
  assert.match(await (await adm('/tracker/tracker.js')).text(), /fetch\(`api\/work-dates/, 'tracker calls its API relative to the page');
  const crew = {id:'admin-host-1', date:'2026-12-20', eventName:'Admin host check', workType:'Event', status:'Planned', lead:'Lead', supports:[], notes:'', approvedBy:''};
  assert.equal((await adm('/tracker/api/work-dates', {method:'PUT', headers:{origin:A, 'content-type':'application/json'}, body:JSON.stringify(crew)})).status, 200, 'tracker edits work at the admin address');
  assert.ok((await (await adm('/tracker/api/work-dates')).json()).some(r => r.id === 'admin-host-1'));
  assert.equal((await adm('/tracker/api/work-dates', {method:'PUT', headers:{origin:'https://evil.example', 'content-type':'application/json'}, body:JSON.stringify(crew)})).status, 403, 'cross-site tracker writes still blocked');
  await adm('/tracker/api/work-dates?id=admin-host-1', {method:'DELETE', headers:{origin:A}});
  const invPage = await adm('/inventory/'); assert.equal(invPage.status, 200); assert.match(await invPage.text(), /src="inventory\.js"/);
  assert.equal((await adm('/inventory/inventory.js')).status, 200);
  assert.equal((await adm('/inventory/api/me')).status, 200, 'inventory API under the prefix');
  // Signed out: nothing at the admin address, including the passed-through tools
  const out = {...adminEnv2, LOCAL_DEV:false};
  for (const path of ['/overview', '/start', '/stories', '/tracker/', '/tracker/api/work-dates', '/inventory/', '/admin/api/overview']) assert.equal((await adm(path, {}, out)).status, 403, `${path} needs sign-in`);
  // The front page is public: a landing page with the two ways in, nothing private, same for everyone
  for (const e of [out, adminEnv2]) {
    const r = await adm('/', {}, e); assert.equal(r.status, 200, 'front page open');
    const html = await r.text();
    assert.match(html, /Staff sign-in[\s\S]*Get access/); assert.match(html, /href="\/start"/);
    assert.doesNotMatch(html, /preview@localhost|api\/me|staff-access/, 'no sign-in state or data on the public page');
  }
  assert.equal((await adm('/', {method:'POST', headers:{origin:A}}, out)).status, 403, 'only GET is public');
  assert.equal((await adm('/start')).headers.get('location'), A+'/overview', 'staff: /start → Overview');
  // Old addresses forward only once ADMIN_LIVE = "1"
  assert.equal((await staff('/admin/messages')).status, 200, 'no forwarding before ADMIN_LIVE');
  const live = {...storiesEnv, ADMIN_LIVE:'1'};
  const old = (u, e=live) => photosWorker.fetch(new Request(u), e);
  assert.equal((await old(photosOrigin+'/admin/messages')).headers.get('location'), A+'/messages');
  assert.equal((await old(photosOrigin+'/admin')).headers.get('location'), A+'/photos');
  assert.equal((await old(photosOrigin+'/admin/overview')).headers.get('location'), A+'/overview');
  assert.equal((await old('https://comms.zahabu.co.ke/')).headers.get('location'), A+'/stories');
  const vid = '11111111-2222-3333-4444-555555555555';
  assert.equal((await old(photosOrigin+'/admin/vendors/'+vid)).headers.get('location'), A+'/admin/vendors/'+vid, 'links in old emails still work');
  assert.equal((await old(photosOrigin+'/admin/api/overview')).status, 200, 'APIs on the old host are not forwarded');
  assert.equal((await worker.fetch(new Request('https://tracker.zahabu.co.ke/tracker.html'), {...env, ADMIN_LIVE:'1'})).headers.get('location'), A+'/tracker/');
  assert.equal((await worker.fetch(new Request('https://tracker.zahabu.co.ke/tracker.html'), env)).status, 200, 'tracker unchanged before ADMIN_LIVE');
  assert.equal((await worker.fetch(new Request('https://tracker-view.zahabu.co.ke/'), {...env, ADMIN_LIVE:'1'})).status, 200, 'public viewer stays');
  assert.equal((await inventoryWorker.fetch(new Request(invOrigin+'/'), {...inventoryEnv, ADMIN_LIVE:'1'})).headers.get('location'), A+'/inventory/');
  // The public site now calls zahabu.co.ke/api/* and /media/* (same origin)
  const site = (path, init={}) => photosWorker.fetch(new Request('https://zahabu.co.ke'+path, init), storiesEnv);
  assert.equal((await site('/api/contact')).status, 200, 'contact readiness on zahabu.co.ke');
  assert.equal((await site('/api/photos')).status, 200, 'gallery on zahabu.co.ke');
  assert.match((await (await site('/api/photos')).text()), /"photos"/);
  assert.equal((await site('/media/thumb/00000000-0000-0000-0000-000000000000.jpg')).status, 404, 'unknown photo 404s');
  assert.equal((await site('/admin/messages')).status, 404, 'no staff pages on zahabu.co.ke');
  assert.equal((await site('/api/vendors', {method:'POST', headers:{origin:'https://evil.example'}, body:new FormData()})).status, 403, 'other sites still refused');
}
// Cloudflare numbers and the date filter
{
  const {cloudflareNightly} = await import('./photos-worker.mjs');
  const A = 'https://admin.zahabu.co.ke';
  const cfGet = (q, e) => photosWorker.fetch(new Request(A + '/admin/api/cloudflare' + q), e);
  let r = await (await cfGet('?from=2026-01-01', storiesEnv)).json();
  assert.equal(r.configured, false); assert.deepEqual(r.days, [], 'nothing without a token');
  const today = new Date().toISOString().slice(0, 10), yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
  let calls = [], fail = false;
  globalThis.fetch = async (u, init) => {
    if (String(u) !== 'https://api.cloudflare.com/client/v4/graphql') return realFetch(u, init);
    calls.push(JSON.parse(init.body)); assert.equal(init.headers.authorization, 'Bearer test-token');
    if (fail) return new Response('{"errors":[{"message":"down"}]}', {status:500});
    return Response.json({data:{viewer:{zones:[{httpRequests1dGroups:[
      {dimensions:{date:yesterday}, sum:{requests:1000, pageViews:120, bytes:5e8, cachedRequests:600, threats:4, countryMap:[{clientCountryName:'KE', requests:700}, {clientCountryName:'US', requests:300}, {clientCountryName:'<b>', requests:1}]}, uniq:{uniques:150}},
      {dimensions:{date:today}, sum:{requests:200, pageViews:30, bytes:1e8, cachedRequests:100, threats:0, countryMap:[{clientCountryName:'KE', requests:200}]}, uniq:{uniques:40}}]}]}}});
  };
  const cfEnv = {...storiesEnv, CF_ANALYTICS_TOKEN:'test-token', CF_ZONE_ID:'zone1'};
  r = await (await cfGet('?from=2000-01-01', cfEnv)).json();
  assert.equal(r.configured, true); assert.equal(r.days.length, 2); assert.equal(r.days[0].uniques, 150);
  assert.deepEqual(r.days[0].countries, {KE:700, US:300}, 'odd country codes dropped');
  assert.ok(calls[0].variables.a >= new Date(Date.now() - 364 * 86400_000).toISOString().slice(0, 10), 'asks no further back than Cloudflare allows');
  assert.equal(calls[0].variables.z, 'zone1');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cf_daily').get().n, 2, 'copied into D1');
  fail = true;
  r = await (await cfGet('?from=2000-01-01', cfEnv)).json();
  assert.equal(r.days.length, 2, 'saved copy used when Cloudflare fails'); assert.ok(r.error);
  r = await (await cfGet(`?from=${today}&to=${today}`, {...storiesEnv})).json();
  assert.equal(r.days.length, 1, 'range filter on the saved copy');
  fail = false; calls = [];
  db.exec('DELETE FROM cf_daily');
  await cloudflareNightly(cfEnv);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cf_daily').get().n, 2, 'nightly copy fills the table');
  await cloudflareNightly(storiesEnv); // no token: does nothing
  assert.equal((await cfGet('', {...cfEnv, LOCAL_DEV:false})).status, 403, 'Cloudflare numbers need sign-in');
  // overview ?from= limits site numbers
  const ov = await (await photosWorker.fetch(new Request(A + `/admin/api/overview?from=${today}`), storiesEnv)).json();
  assert.equal(ov.since, today); assert.ok(ov.stats.every(x => x.day >= today));
  assert.equal((await photosWorker.fetch(new Request(A + '/admin/api/overview?from=bad'), storiesEnv)).status, 200, 'bad dates ignored');
  const page = await (await photosWorker.fetch(new Request(A + '/overview'), storiesEnv)).text();
  assert.match(page, /id="range"/, 'Overview has the range filter');
  db.exec('DELETE FROM cf_daily');
}
globalThis.fetch = realFetch;
console.log('Verified stories: staff-only editor API, body checks and escaping, conflicts, publish/unpublish/slugs, public pages, feed, sitemap, photos, double opt-in subscribe, rate limit, newsletter send-once, Brevo webhook, read counter, site numbers, Overview, range filter, Cloudflare numbers and admin.zahabu.co.ke.');
}

// ---------- Staff calendar (calendar.mjs, migration 0015) ----------
{
  const { seriesDates, expand, buildIcs, cleanEvent } = await import('./calendar.mjs');
  db.exec(await readFile('migrations/0015_calendar.sql','utf8'));
  const A = 'https://admin.zahabu.co.ke';
  const calEnv = {DB:localD1(db), LOCAL_DEV:true, SITE_ORIGIN:'https://zahabu.co.ke'};
  const cal = (path, method = 'GET', body, env = calEnv, headers = {}) => photosWorker.fetch(new Request(A + path, {method,
    headers:{...(method === 'GET' ? {} : {origin:A}), ...(body ? {'content-type':'application/json'} : {}), ...headers}, ...(body ? {body:JSON.stringify(body)} : {})}), env);
  const get = async (from, to) => (await cal(`/admin/api/calendar?from=${from}&to=${to}`)).json();

  // Repeat rules
  assert.deepEqual(seriesDates({repeat:'weekly', start_date:'2026-12-22'}, '2027-01-01', '2027-01-15'), ['2027-01-05', '2027-01-12'], 'weekly lands on the same weekday');
  assert.deepEqual(seriesDates({repeat:'fortnightly', start_date:'2026-12-22'}, '2026-12-22', '2027-01-20'), ['2026-12-22', '2027-01-05', '2027-01-19'], 'every two weeks');
  assert.deepEqual(seriesDates({repeat:'monthly', start_date:'2026-01-31'}, '2026-01-01', '2026-05-31'), ['2026-01-31', '2026-03-31', '2026-05-31'], 'monthly skips months without that day');
  assert.deepEqual(seriesDates({repeat:'weekly', start_date:'2026-12-22', repeat_until:'2027-01-05'}, '2026-12-01', '2027-02-01'), ['2026-12-22', '2026-12-29', '2027-01-05'], 'repeat until');
  assert.deepEqual(seriesDates({repeat:'none', start_date:'2026-12-30', end_date:'2027-01-02'}, '2027-01-01', '2027-01-31'), ['2026-12-30'], 'a multi-day event shows when it overlaps');
  assert.equal(expand([{id:'x', repeat:'weekly', start_date:'2026-12-22', title:'T', category_id:1, all_day:1, crew:'[]'}], [{event_id:'x', date:'2026-12-29', skipped:1}], '2026-12-22', '2027-01-05').length, 2, 'skipped dates left out');
  assert.equal(cleanEvent({title:'x', categoryId:1, startDate:'2026-02-30'}, [1]).error, 'Choose a real date.');
  assert.ok(cleanEvent({title:'x', categoryId:1, startDate:'2026-12-22', allDay:false}, [1]).error, 'timed events need a start time');
  assert.ok(cleanEvent({title:'x', categoryId:1, startDate:'2026-12-22', crew:[{role:'Sound'}]}, [1]).error, 'a role needs a name');

  // Seeded categories and weekly nights
  let d = await get('2026-12-21', '2027-01-03');
  assert.equal(d.categories.length, 6);
  const titles = d.items.map(i => `${i.date} ${i.title}`);
  for (const t of ['2026-12-22 Textures / Interlude', '2026-12-23 Jirani', '2026-12-24 RnB Live', '2026-12-25 Zahabu Sundowner', '2026-12-27 Sunday market', '2026-12-29 Textures / Interlude']) assert.ok(titles.includes(t), t);

  // Staff only, same-origin writes, bad ranges
  assert.equal((await cal('/admin/api/calendar?from=2026-12-01&to=2026-12-31', 'GET', null, {...calEnv, LOCAL_DEV:false})).status, 403, 'needs sign-in');
  assert.equal((await cal('/admin/api/calendar?from=2026-01-01&to=2028-01-01')).status, 400, 'at most a year at a time');
  assert.equal((await cal('/admin/api/calendar/events', 'POST', {title:'x'}, calEnv, {origin:'https://evil.example'})).status, 403, 'other sites can’t write');

  // Create, read, edit, delete
  const cat = d.categories.find(c => c.name === 'Special event').id;
  let r = await cal('/admin/api/calendar/events', 'POST', {title:'New Year’s Eve', categoryId:cat, startDate:'2026-12-31', allDay:false, startTime:'20:00', endTime:'04:00', place:'Garden', notes:'Private note', crew:[{name:'Wanjiru', role:'Sound'}, {name:'Otieno', role:'Lights'}]});
  assert.equal(r.status, 200); const nye = (await r.json()).id;
  d = await get('2026-12-31', '2026-12-31');
  const ev = d.items.find(i => i.eventId === nye);
  assert.equal(ev.startTime, '20:00'); assert.equal(ev.crew.length, 2); assert.equal(ev.place, 'Garden');
  assert.equal((await (await cal(`/admin/api/calendar/events/${nye}`)).json()).event.updatedBy, 'preview@localhost');
  assert.equal((await cal(`/admin/api/calendar/events/${nye}`, 'PUT', {title:'NYE', categoryId:cat, startDate:'2026-12-31', crew:[]})).status, 200);
  assert.equal((await get('2026-12-31', '2026-12-31')).items.find(i => i.eventId === nye).title, 'NYE');
  assert.equal((await cal('/admin/api/calendar/events', 'POST', {title:'Bad', categoryId:999, startDate:'2026-12-31'})).status, 400, 'unknown category');

  // "This date only" on a repeating event: change, skip, undo
  const tue = 'seed-tuesday';
  assert.equal((await cal(`/admin/api/calendar/events/${tue}/dates/2026-12-29`, 'PUT', {title:'Interlude', allDay:false, startTime:'19:00', crew:[{name:'DJ A', role:'DJ'}]})).status, 200);
  d = await get('2026-12-22', '2027-01-05');
  const tues = d.items.filter(i => i.eventId === tue);
  assert.deepEqual(tues.map(i => i.title), ['Textures / Interlude', 'Interlude', 'Textures / Interlude'], 'only that date changed');
  assert.ok(tues[1].changed && tues[1].startTime === '19:00' && tues[1].crew[0].name === 'DJ A');
  assert.equal((await cal(`/admin/api/calendar/events/${tue}/dates/2026-12-30`, 'PUT', {skipped:true})).status, 400, 'not a date it happens on');
  assert.equal((await cal(`/admin/api/calendar/events/${tue}/dates/2027-01-05`, 'PUT', {skipped:true})).status, 200);
  assert.equal((await get('2026-12-22', '2027-01-05')).items.filter(i => i.eventId === tue).length, 2, 'skipped date gone');
  assert.deepEqual((await (await cal(`/admin/api/calendar/events/${tue}`)).json()).event.skipped, ['2027-01-05']);
  assert.equal((await cal(`/admin/api/calendar/events/${tue}/dates/2027-01-05`, 'DELETE')).status, 200);
  assert.equal((await get('2026-12-22', '2027-01-05')).items.filter(i => i.eventId === tue).length, 3, 'brought back');

  // Crew dates from the Tracker appear read-only
  db.prepare("INSERT INTO work_dates (id, date, lead, supports, event_name, work_type, status) VALUES ('cal-crew', '2026-12-31', 'Lead Tech', '[\"Helper\"]', 'NYE', 'Event', 'Planned')").run();
  d = await get('2026-12-31', '2026-12-31');
  assert.equal(d.crew.length, 0, 'a Tracker date matching an event joins it');
  assert.deepEqual(d.tracker.map(w => [w.eventName, w.status, w.people.length, typeof w.notes, typeof w.approvedBy]), [['NYE', 'Planned', 2, 'string', 'string']], 'full Tracker record for the day pop-up');
  assert.deepEqual(d.items.find(i => i.eventId === nye).tracker, [{name:'Lead Tech', role:'Lead tech'}, {name:'Helper', role:'Support'}]);
  db.prepare("INSERT INTO work_dates (id, date, lead, supports, event_name, work_type, status) VALUES ('cal-crew2', '2026-11-26', 'Nicole', '[\"Sam\"]', 'RNB LIVE', 'Event', 'Completed'), ('cal-crew3', '2026-11-22', 'N/A', '[]', 'Umoja Sunday Dub Club', 'Event', 'Completed')").run();
  d = await get('2026-11-20', '2026-11-30');
  const rnb = d.crew.find(w => w.date === '2026-11-26'), dub = d.crew.find(w => w.date === '2026-11-22');
  assert.equal(rnb.eventName, 'RNB LIVE'); assert.deepEqual(rnb.people.map(p => p.name), ['Nicole', 'Sam']);
  assert.equal(rnb.categoryId, d.categories.find(c => c.name === 'Weekly night').id, 'past RnB Live coloured as a weekly night');
  assert.equal(dub.categoryId, null); assert.deepEqual(dub.people, [], '"N/A" is not a name');
  const { sameName } = await import('./calendar.mjs');
  for (const [a, b, want] of [['RnB Live', 'RNB LIVE', true], ['Textures / Interlude', 'Interludes', true], ['Jirani', 'Jirani + Munyu', true], ['Sunday market', 'Moov Sunday Service', false], ['Zahabu Sundowner', 'Sunset Groove', false]]) assert.equal(sameName(a, b), want, `${a} ~ ${b}`);

  // Categories: add, rename/colour, no duplicates, delete only when unused
  r = await (await cal('/admin/api/calendar/categories', 'POST', {name:'Rehearsal', color:'#123456'})).json();
  const reh = r.categories.find(c => c.name === 'Rehearsal');
  assert.ok(reh && reh.sort === 7);
  assert.equal((await cal('/admin/api/calendar/categories', 'POST', {name:'rehearsal', color:'#123456'})).status, 409);
  assert.equal((await cal('/admin/api/calendar/categories', 'POST', {name:'X', color:'red'})).status, 400, 'colours are #rrggbb');
  assert.equal((await (await cal(`/admin/api/calendar/categories/${reh.id}`, 'PUT', {name:'Rehearsals', color:'#abcdef', sort:0})).json()).categories[0].name, 'Rehearsals', 'reorder');
  assert.equal((await cal(`/admin/api/calendar/categories/${cat}`, 'DELETE')).status, 409, 'in use');
  assert.equal((await cal(`/admin/api/calendar/categories/${reh.id}`, 'DELETE')).status, 200);

  // Phone feed: private link, renewing kills the old one, no notes, crew included
  const feed = (await (await cal('/admin/api/calendar/feed')).json()).url;
  assert.match(feed, /^https:\/\/zahabu\.co\.ke\/api\/calendar\/[0-9a-f]{64}\.ics$/);
  assert.equal((await (await cal('/admin/api/calendar/feed')).json()).url, feed, 'same link until renewed');
  const pub = path => photosWorker.fetch(new Request('https://zahabu.co.ke' + path), {...calEnv, LOCAL_DEV:false});
  db.prepare("INSERT INTO cal_events (id, title, category_id, start_date, all_day, start_time, end_time, place, notes, crew, created_at, updated_at) VALUES ('feed-test', 'Late; show, test', ?, date('now', '+3 hours', '+5 days'), 0, '22:00', '02:00', 'Garden', 'SECRET NOTE', '[{\"name\":\"Wanjiru\",\"role\":\"Sound\"}]', '', '')").run(cat);
  r = await pub(new URL(feed).pathname);
  assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/calendar/);
  const ics = await r.text();
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.includes('SUMMARY:Late\\; show\\, test') && ics.includes('LOCATION:Garden') && ics.includes('Wanjiru (Sound)'));
  assert.ok(!ics.includes('SECRET NOTE'), 'notes stay private');
  assert.ok(/DTSTART:\d{8}T190000Z/.test(ics) && /DTEND:\d{8}T230000Z/.test(ics), '22:00–02:00 Nairobi = 19:00–23:00 UTC');
  assert.ok(ics.includes('SUMMARY:Textures / Interlude') && ics.includes('DTSTART;VALUE=DATE:'), 'weekly nights as all-day');
  assert.ok(ics.includes('SUMMARY:RNB LIVE') && ics.includes('Nicole (lead)\\, Sam (support)'), 'Tracker dates named after the event, with crew');
  assert.ok(ics.split('\r\n').every(l => new TextEncoder().encode(l).length <= 75), 'lines folded');
  assert.equal((await pub('/api/calendar/' + '0'.repeat(64) + '.ics')).status, 404, 'wrong key');
  assert.equal((await pub('/api/calendar/nope')).status, 404);
  const renewed = (await (await cal('/admin/api/calendar/feed/renew', 'POST')).json()).url;
  assert.notEqual(renewed, feed);
  assert.equal((await pub(new URL(feed).pathname)).status, 404, 'old link stops working');
  assert.equal((await pub(new URL(renewed).pathname)).status, 200);
  assert.equal((await cal('/admin/api/calendar/feed/renew', 'POST', null, calEnv, {origin:'https://evil.example'})).status, 403);
  assert.ok(buildIcs([], [], []).includes('X-WR-CALNAME:Zahabu staff'));

  // Delete a whole series (and its date changes)
  assert.equal((await cal(`/admin/api/calendar/events/${tue}`, 'DELETE')).status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM cal_changes WHERE event_id = 'seed-tuesday'").get().n, 0);
  assert.equal((await cal(`/admin/api/calendar/events/${tue}`)).status, 404);

  // Page and menu
  const page = await (await photosWorker.fetch(new Request(A + '/calendar'), calEnv)).text();
  assert.match(page, /<h1>Calendar<\/h1>/); assert.match(page, /calendar" aria-current="page">Calendar/);
  assert.equal((await photosWorker.fetch(new Request(A + '/admin/calendar.js'), calEnv)).status, 200);
  for (const f of ['overview.html', 'messages.html', 'stories.html', 'admin.html', 'tracker.html', 'inventory.html']) assert.ok((await readFile(f, 'utf8')).includes('admin.zahabu.co.ke/calendar">Calendar'), `${f} menu has Calendar`);
  console.log('Verified calendar: repeats (weekly, fortnightly, monthly, until), this-date-only changes and skips, events CRUD, staff-only and same-origin, Tracker crew dates, categories, private phone feed (.ics) and the page.');
}

// ---------- Google Calendar → staff calendar (google-ics.mjs, calendar.mjs, migration 0016) ----------
{
  const { parseIcs, expandIcs } = await import('./google-ics.mjs');
  const { nairobiToday, addDays } = await import('./calendar.mjs');
  const { GOOGLE_CRON } = await import('./dist/photos/index.js');
  // Reader: time zones, repeats, skipped dates, one-off changes, cancellations, all-day, multi-day, text clean-up
  const sample = ['BEGIN:VCALENDAR', 'X-WR-TIMEZONE:Africa/Nairobi',
    'BEGIN:VEVENT', 'DTSTART;TZID=Africa/Nairobi:20261201T190000', 'DTEND;TZID=Africa/Nairobi:20261201T230000', 'RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261231T205959Z',
    'EXDATE;TZID=Africa/Nairobi:20261208T190000', 'UID:weekly1@google.com', 'SUMMARY:Textures\\, live', 'LOCATION:Garden', 'DESCRIPTION:Bring <b>cables</b><br>and mics &amp\\; stands',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:ignore me', 'END:VALARM', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;TZID=Africa/Nairobi:20261215T200000', 'DTEND;TZID=Africa/Nairobi:20261215T235000', 'RECURRENCE-ID;TZID=Africa/Nairobi:20261215T190000', 'UID:weekly1@google.com', 'SUMMARY:Textures (late)', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;TZID=Africa/Nairobi:20261217T190000', 'RECURRENCE-ID;TZID=Africa/Nairobi:20261217T190000', 'UID:weekly1@google.com', 'STATUS:CANCELLED', 'SUMMARY:Textures', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART:20261218T170000Z', 'DTEND:20261218T230000Z', 'UID:utc@google.com', 'SUMMARY:Late show', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;TZID=Europe/London:20260701T190000', 'DTEND;TZID=Europe/London:20260701T200000', 'UID:bst@google.com', 'SUMMARY:London summer', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;TZID=Europe/London:20261201T190000', 'DTEND;TZID=Europe/London:20261201T200000', 'UID:gmt@google.com', 'SUMMARY:London winter', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20261226', 'DTEND;VALUE=DATE:20261229', 'UID:fest@google.com', 'SUMMARY:Boxing day', '  festival', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20261030', 'DTEND;VALUE=DATE:20261031', 'RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=4', 'UID:lastfri@google.com', 'SUMMARY:Staff meeting', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;TZID=Africa/Nairobi:20261231T200000', 'DURATION:PT8H', 'RRULE:FREQ=YEARLY', 'UID:nye@google.com', 'SUMMARY:NYE', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;TZID=Africa/Nairobi:20261205T100000', 'UID:gone@google.com', 'STATUS:CANCELLED', 'SUMMARY:Cancelled', 'END:VEVENT',
    'END:VCALENDAR'].join('\r\n');
  const occ = expandIcs(parseIcs(sample), '2026-06-01', '2027-12-31');
  const line = o => `${o.date}${o.endDate ? '..' + o.endDate : ''} ${o.allDay ? 'all-day' : o.startTime + '-' + (o.endTime || '')} ${o.title}`;
  assert.deepEqual(occ.map(line), ['2026-07-01 21:00-22:00 London summer', '2026-10-30 all-day Staff meeting', '2026-11-27 all-day Staff meeting',
    '2026-12-01 19:00-23:00 Textures, live', '2026-12-01 22:00-23:00 London winter', '2026-12-03 19:00-23:00 Textures, live', '2026-12-10 19:00-23:00 Textures, live',
    '2026-12-15 20:00-23:50 Textures (late)', '2026-12-18 20:00-02:00 Late show', '2026-12-22 19:00-23:00 Textures, live', '2026-12-24 19:00-23:00 Textures, live',
    '2026-12-25 all-day Staff meeting', '2026-12-26..2026-12-28 all-day Boxing day festival', '2026-12-29 19:00-23:00 Textures, live', '2026-12-31 19:00-23:00 Textures, live',
    '2026-12-31 20:00-04:00 NYE', '2027-01-29 all-day Staff meeting', '2027-12-31 20:00-04:00 NYE'],
    'Google events: zones (incl. summer time), repeats, skips, changes, cancellations, all-day, last Friday, count, duration');
  assert.equal(occ.find(o => o.title === 'Textures, live').notes, 'Bring cables\nand mics & stands', 'description: HTML removed, alarms ignored');
  assert.equal(occ.find(o => o.title === 'Textures, live').place, 'Garden');
  assert.equal(expandIcs(parseIcs(sample), '2026-12-02', '2026-12-02').length, 0, 'window respected');

  // Through the Worker: a fake Google answering with dates around today
  const today = nairobiToday(), day = n => addDays(today, n).replace(/-/g, '');
  let googleBody, googleStatus = 200, fetches = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://calendar.google.com/')) { fetches++; return new Response(googleBody, {status: googleStatus, headers: {'content-type': 'text/calendar'}}); }
    return realFetch(url, init);
  };
  const gCal = events => ['BEGIN:VCALENDAR', 'X-WR-TIMEZONE:Africa/Nairobi', ...events.flatMap(([uid, title, start, extra = []]) =>
    ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${title}`, `DTSTART;TZID=Africa/Nairobi:${start}`, ...extra, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
  db.exec(await readFile('migrations/0016_calendar_google.sql','utf8'));
  db.exec(await readFile('migrations/0016_calendar_google.sql','utf8'));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM cal_categories WHERE name = 'Google Calendar'").get().n, 1, '0016 is safe to run twice');
  const gCat = Number(db.prepare("SELECT value FROM cal_settings WHERE key = 'google_category'").get().value);
  assert.equal(db.prepare('SELECT name FROM cal_categories WHERE id = ?').get(gCat).name, 'Google Calendar');

  const A = 'https://admin.zahabu.co.ke';
  const off = {DB:localD1(db), LOCAL_DEV:true, SITE_ORIGIN:'https://zahabu.co.ke'};
  const on = {...off, GOOGLE_CALENDAR_ICS:'webcal://calendar.google.com/calendar/ical/x%40group.calendar.google.com/private-abc/basic.ics'};
  const cal = (path, method = 'GET', body, env = on, headers = {}) => photosWorker.fetch(new Request(A + path, {method,
    headers:{...(method === 'GET' ? {} : {origin:A}), ...(body ? {'content-type':'application/json'} : {}), ...headers}, ...(body ? {body:JSON.stringify(body)} : {})}), env);
  const from = addDays(today, -7), to = addDays(today, 30);
  const get = async (env = on) => (await cal(`/admin/api/calendar?from=${from}&to=${to}`, 'GET', null, env)).json();

  let d = await get(off);
  assert.equal(d.google.connected, false, 'not connected without the secret');
  assert.equal((await cal('/admin/api/calendar/google/sync', 'POST', null, off)).status, 400);
  assert.equal((await cal('/admin/api/calendar/google/sync', 'POST', null, on, {origin:'https://evil.example'})).status, 403, 'other sites can’t start a sync');

  googleBody = gCal([['a@google.com', 'Album launch', `${day(3)}T190000`, [`DTEND;TZID=Africa/Nairobi:${day(3)}T230000`, 'LOCATION:Main stage', 'DESCRIPTION:Sound check 4pm']],
    ['b@google.com', 'Weekly rehearsal', `${day(-14)}T100000`, ['RRULE:FREQ=WEEKLY', `DTEND;TZID=Africa/Nairobi:${day(-14)}T120000`]],
    ['c@google.com', 'Way back', '20200101T100000']]);
  let r = await (await cal('/admin/api/calendar/google/sync', 'POST')).json();
  assert.ok(r.ok && r.google.connected && !r.google.error && r.google.syncedAt, 'synced');
  assert.equal(fetches, 1, 'webcal:// read as https://');
  d = await get();
  const g = d.items.filter(i => i.google);
  assert.ok(g.some(i => i.title === 'Album launch' && i.date === addDays(today, 3) && i.startTime === '19:00' && i.endTime === '23:00' && i.place === 'Main stage' && i.notes === 'Sound check 4pm'), 'Google event with details');
  assert.ok(g.filter(i => i.title === 'Weekly rehearsal').length >= 5, 'repeating Google event');
  assert.ok(!g.some(i => i.title === 'Way back'), 'old dates not kept');
  assert.ok(g.every(i => i.categoryId === gCat && i.eventId.startsWith('g-') && i.crew.length === 0), 'in the Google category, read-only');
  assert.ok(d.items.some(i => !i.google), 'staff events still there');

  // Read-only: no editing, no filing own events under Google, category can't be deleted
  assert.equal((await cal(`/admin/api/calendar/events/${g[0].eventId}`, 'PUT', {title:'x', categoryId:1, startDate:today})).status, 404);
  assert.equal((await cal('/admin/api/calendar/events', 'POST', {title:'Mine', categoryId:gCat, startDate:today})).status, 400, 'Google category is for Google dates');
  assert.equal((await cal(`/admin/api/calendar/categories/${gCat}`, 'DELETE')).status, 409, 'Google category kept');
  assert.equal((await cal(`/admin/api/calendar/categories/${gCat}`, 'PUT', {name:'Old Google calendar', color:'#336699'})).status, 200, 'but it can be renamed');

  // Unchanged file: checked, not read again
  const before = db.prepare("SELECT value FROM cal_settings WHERE key = 'google_data'").get().value;
  r = await (await cal('/admin/api/calendar/google/sync', 'POST')).json();
  assert.equal(db.prepare("SELECT value FROM cal_settings WHERE key = 'google_data'").get().value, before);
  assert.ok(r.google.checkedAt >= r.google.syncedAt);

  // Changes in Google show up; deleted events go
  googleBody = gCal([['a@google.com', 'Album launch (moved)', `${day(4)}T200000`], ['d@google.com', 'Private hire', `${day(5)}T180000`]]);
  await cal('/admin/api/calendar/google/sync', 'POST');
  const g2 = (await get()).items.filter(i => i.google).map(i => `${i.date} ${i.title}`);
  assert.deepEqual(g2, [`${addDays(today, 4)} Album launch (moved)`, `${addDays(today, 5)} Private hire`], 'follows Google: moved, added, removed');

  // Google errors: kept as they were, error shown
  googleStatus = 404;
  r = await (await cal('/admin/api/calendar/google/sync', 'POST')).json();
  assert.match(r.google.error, /isn’t valid \(404\)/);
  assert.equal((await get()).items.filter(i => i.google).length, 2, 'last good copy kept');
  googleStatus = 200; googleBody = '<html>Sign in</html>';
  r = await (await cal('/admin/api/calendar/google/sync', 'POST')).json();
  assert.match(r.google.error, /didn’t return a calendar/);
  googleBody = gCal([['a@google.com', 'RNB LIVE special', `${day(4)}T200000`]]);
  r = await (await cal('/admin/api/calendar/google/sync', 'POST')).json();
  assert.equal(r.google.error, '', 'error cleared once it works again');

  // Tracker crew join Google events by name; phone feed carries them
  db.prepare("INSERT INTO work_dates (id, date, event_name, lead, supports, work_type, status) VALUES ('g-crew', ?, 'RnB Live', 'Nicole', '[]', 'Event', 'Planned')").run(addDays(today, 4));
  d = await get();
  assert.deepEqual(d.items.find(i => i.google && i.title === 'RNB LIVE special').tracker, [{name:'Nicole', role:'Lead tech'}], 'Tracker crew on a Google event');
  db.prepare('DELETE FROM work_dates WHERE date = ?').run(addDays(today, 4));
  const token = db.prepare("SELECT value FROM cal_settings WHERE key = 'feed_token'").get()?.value || (await (await cal('/admin/api/calendar/feed')).json()).url.match(/([0-9a-f]{64})/)[1];
  const ics = await (await photosWorker.fetch(new Request(`https://zahabu.co.ke/api/calendar/${token}.ics`), on)).text();
  assert.ok(ics.includes('SUMMARY:RNB LIVE special') && ics.includes('CATEGORIES:Old Google calendar'), 'Google dates in the phone feed');

  // Every 15 minutes from the cron; the nightly cron doesn't touch it
  googleBody = gCal([['e@google.com', 'From the cron', `${day(6)}T200000`]]);
  const waits = [], ctx = {waitUntil: p => waits.push(p)};
  await photosWorker.scheduled({cron: '15 21 * * *'}, {...on, CF_ANALYTICS_TOKEN: undefined}, ctx); await Promise.allSettled(waits);
  assert.ok(!(await get()).items.some(i => i.title === 'From the cron'));
  waits.length = 0;
  await photosWorker.scheduled({cron: GOOGLE_CRON}, on, ctx); await Promise.all(waits);
  assert.ok((await get()).items.some(i => i.google && i.title === 'From the cron'), 'cron syncs');
  assert.ok((await readFile('wrangler.photos.toml', 'utf8')).includes(`"${GOOGLE_CRON}"`), 'cron in wrangler.photos.toml');

  // Page
  const page = await (await photosWorker.fetch(new Request(A + '/calendar'), on)).text();
  assert.match(page, /id="gBtn"/); assert.match(page, /GOOGLE_CALENDAR_ICS/);
  globalThis.fetch = realFetch;
  console.log('Verified Google Calendar: reader (zones, repeats, changes, cancellations, all-day), sync, unchanged check, follows changes, errors keep the last copy, read-only, category kept, Tracker join, phone feed, cron.');
}

// ---------- Outside people: sign-up, approval, tabs with view/edit (access.mjs, migration 0017) ----------
{
  const { tabFor } = await import('./access.mjs');
  db.exec(await readFile('migrations/0017_access_users.sql','utf8'));
  db.exec(await readFile('migrations/0017_access_users.sql','utf8'));
  const A = 'https://admin.zahabu.co.ke';
  const base = {...photoEnv, LOCAL_DEV:true, TRACKER:{fetch:req => worker.fetch(req, env)}, INVENTORY:{fetch:req => inventoryWorker.fetch(req, inventoryEnv)}};
  const as = email => ({...base, PREVIEW_EMAIL:email});
  const go = (email, path, method = 'GET', body, headers = {}) => photosWorker.fetch(new Request(A + path, {method, redirect:'manual',
    headers:{...(method === 'GET' ? {} : {origin:A}), ...(body ? {'content-type':'application/json'} : {}), ...headers}, ...(body ? {body:JSON.stringify(body)} : {})}), as(email));
  const boss = 'superadmin@zahabu.co.ke', staffer = 'wanjiru@zahabu.co.ke', guest = 'guest@gmail.com', other = 'other@yahoo.com';

  // Every page and API belongs to a tab (unknown /admin paths stay staff-only)
  for (const [path, tab] of [['/overview', 'overview'], ['/start', 'shared'], ['/admin/api/cloudflare', 'overview'], ['/calendar', 'calendar'], ['/admin/api/calendar/events', 'calendar'], ['/stories', 'stories'],
    ['/admin/api/story-images', 'stories'], ['/admin/api/subscribers', 'stories'], ['/admin/api/mixes/x', 'stories'], ['/admin/stories/x/preview', 'stories'], ['/photos', 'photos'], ['/admin/media/full/x.jpg', 'photos'],
    ['/messages', 'messages'], ['/admin/vendors/x', 'messages'], ['/admin/vendor-media/x/0.jpg', 'messages'], ['/tracker/api/work-dates', 'tracker'], ['/inventory/api/items', 'inventory'],
    ['/users', 'users'], ['/admin/api/users', 'users'], ['/admin/api/me', 'shared'], ['/admin/logo.png', 'shared'], ['/admin/something-new', null], ['/admin/api/whatever', null]]) assert.equal(tabFor(path), tab, path);

  // Staff: everything, as before; only admins see Users
  let me = await (await go(staffer, '/admin/api/me')).json();
  assert.ok(me.staff && !me.admin && me.tabs.calendar === 'edit' && me.tabs.inventory === 'edit');
  assert.equal((await go(staffer, '/users')).status, 403, 'staff who aren’t admins don’t get Users');
  assert.equal((await go(staffer, '/admin/api/users')).status, 403);
  assert.equal((await go(staffer, '/stories')).status, 200);
  me = await (await go(boss, '/admin/api/me')).json();
  assert.ok(me.admin, 'Kimina is an admin');
  assert.equal((await go(boss, '/users')).status, 200);

  // Outsider: asks for access; nothing else until approved
  let r = await go(guest, '/start');
  assert.equal(r.status, 403); assert.match(await r.text(), /Welcome to Zahabu[\s\S]*Ask for access/);
  assert.equal((await go(guest, '/calendar')).status, 403);
  assert.equal((await go(guest, '/admin/api/calendar?from=2026-12-01&to=2026-12-31')).status, 403);
  assert.equal((await go(guest, '/tracker/api/work-dates')).status, 403, 'Tracker data hidden too');
  assert.equal((await go(guest, '/admin/logo.png')).status, 200, 'logo for the request page');
  assert.equal((await go(guest, '/admin/api/access-request', 'POST', {name:'Guest', reason:'Help with the calendar'}, {origin:'https://evil.example'})).status, 403, 'other sites can’t ask for people');
  assert.equal((await go(guest, '/admin/api/access-request', 'POST', {name:'', reason:''})).status, 400);
  assert.equal((await go(guest, '/admin/api/access-request', 'POST', {name:'Guest <b>', organisation:'Sound Co', reason:'Help with the calendar'})).status, 200);
  r = await go(guest, '/start'); assert.match(await r.text(), /Waiting for approval/); assert.doesNotMatch(await (await go(guest, '/start')).text(), /<b>,/, 'names escaped');
  assert.equal((await go(staffer, '/admin/api/access-request', 'POST', {name:'x', reason:'y'})).status, 400, 'staff needn’t ask');
  me = await (await go(boss, '/admin/api/me')).json(); assert.equal(me.pending, 1, 'admin sees one waiting');

  // Admin approves: calendar view, tracker edit, inventory view
  let list = await (await go(boss, '/admin/api/users')).json();
  assert.deepEqual(list.users.map(u => [u.email, u.status, u.organisation]), [[guest, 'pending', 'Sound Co']]);
  assert.ok(list.admins.includes(boss) && !list.users.some(u => u.email === boss), 'staff not listed as users');
  const put = (email, body, who = boss, headers) => go(who, `/admin/api/users/${encodeURIComponent(email)}`, 'PUT', body, headers);
  assert.equal((await put(guest, {status:'approved', tabs:{}})).status, 400, 'at least one tab');
  assert.equal((await put(guest, {status:'approved', tabs:{calendar:'view'}}, staffer)).status, 403, 'only admins approve');
  assert.equal((await put(guest, {status:'approved', tabs:{calendar:'view'}}, boss, {origin:'https://evil.example'})).status, 403);
  assert.equal((await put(guest, {status:'approved', tabs:{calendar:'view', tracker:'edit', inventory:'view', bogus:'edit', stories:'admin'}})).status, 200);
  me = await (await go(guest, '/admin/api/me')).json();
  assert.deepEqual(me.tabs, {calendar:'view', tracker:'edit', inventory:'view'}, 'only real tabs and levels kept');

  // Approved outsider: only their tabs, view = look only
  r = await go(guest, '/start'); assert.equal(r.status, 302); assert.equal(r.headers.get('location'), A + '/calendar', 'home goes to their first tab');
  assert.equal((await go(guest, '/calendar')).status, 200);
  assert.equal((await go(guest, '/admin/api/calendar?from=2026-12-01&to=2026-12-31')).status, 200, 'can look at the calendar');
  assert.equal((await go(guest, '/admin/api/calendar/events', 'POST', {title:'x', categoryId:1, startDate:'2026-12-30'})).status, 403, 'but not change it');
  assert.equal((await go(guest, '/admin/api/calendar/google/sync', 'POST')).status, 403);
  assert.equal((await go(guest, '/admin/api/calendar/feed')).status, 403, 'phone-calendar link is for staff only');
  assert.equal((await go(staffer, '/admin/api/calendar/feed')).status, 200);
  r = await go(guest, '/stories'); assert.equal(r.status, 403); assert.match(await r.text(), /Not available[\s\S]*Calendar[\s\S]*Tracker/);
  for (const path of ['/admin/api/stories', '/admin/api/overview', '/admin/api/messages', '/admin/api/photos', '/photos', '/users', '/admin/api/users', '/admin/something-new']) assert.equal((await go(guest, path)).status, 403, path);
  const crew = {id:'guest-1', date:'2026-12-20', eventName:'Guest edit', workType:'Event', status:'Planned', lead:'Lead', supports:[], notes:'', approvedBy:''};
  assert.equal((await go(guest, '/tracker/api/work-dates', 'PUT', crew)).status, 200, 'edit on the Tracker');
  await go(guest, '/tracker/api/work-dates?id=guest-1', 'DELETE');
  assert.equal((await (await go(guest, '/inventory/api/me')).json()).canEdit, false, 'inventory view only');
  assert.equal((await (await go(guest, '/inventory/api/me', 'GET', null, {'x-zahabu-access':'edit'})).json()).canEdit, false, 'can’t claim edit by sending the header');
  assert.equal((await go(guest, '/inventory/api/items', 'POST', {name:'x'})).status, 403);
  assert.equal((await (await go(staffer, '/inventory/api/me')).json()).canEdit, true, 'staff still edit the inventory');
  await put(guest, {status:'approved', tabs:{calendar:'edit', inventory:'edit'}});
  assert.equal((await (await go(guest, '/inventory/api/me')).json()).canEdit, true, 'inventory edit when given');
  assert.equal((await go(guest, '/tracker/api/work-dates')).status, 403, 'tabs taken away apply at once');
  r = await go(guest, '/admin/api/calendar/events', 'POST', {title:'Guest event', categoryId:1, startDate:'2026-12-30'});
  assert.equal(r.status, 200, 'calendar edit when given');
  await go(boss, `/admin/api/calendar/events/${(await r.json()).id}`, 'DELETE');

  // Decline, forget, add directly, admins
  await go(other, '/admin/api/access-request', 'POST', {name:'Other', reason:'Please'});
  assert.equal((await put(other, {status:'declined'})).status, 200);
  assert.match(await (await go(other, '/start')).text(), /No access/);
  assert.equal((await go(other, '/admin/api/access-request', 'POST', {name:'Other', reason:'Again'})).status, 409, 'declined can’t keep asking');
  assert.equal((await go(boss, `/admin/api/users/${encodeURIComponent(other)}`, 'DELETE')).status, 200);
  assert.match(await (await go(other, '/start')).text(), /Ask for access/, 'forgotten: can ask again');
  assert.equal((await put('new.person@gmail.com', {status:'approved', name:'New', tabs:{overview:'view'}})).status, 200, 'add someone before they ask');
  assert.equal((await go('new.person@gmail.com', '/start')).headers.get('location'), A + '/overview');
  assert.equal((await go('new.person@gmail.com', '/overview')).status, 200);
  assert.equal((await go('new.person@gmail.com', '/admin/api/cloudflare', 'POST')).status, 403);
  assert.equal((await put(staffer, {status:'approved', tabs:{overview:'view'}})).status, 400, 'staff aren’t limited here');
  assert.equal((await go(boss, '/admin/api/admins', 'POST', {email:'guest@gmail.com'})).status, 400, 'admins are Zahabu addresses');
  assert.equal((await go(boss, '/admin/api/admins', 'POST', {email:staffer})).status, 200);
  assert.ok((await (await go(staffer, '/admin/api/me')).json()).admin, 'new admin');
  assert.equal((await go(boss, `/admin/api/admins/${encodeURIComponent(boss)}`, 'DELETE')).status, 400, 'can’t remove yourself');
  assert.equal((await go(boss, `/admin/api/admins/${encodeURIComponent(staffer)}`, 'DELETE')).status, 200);
  assert.ok(!(await (await go(staffer, '/admin/api/me')).json()).admin);
  assert.equal((await go(guest, '/admin/api/access-request', 'POST', {name:'x', reason:'y'})).status, 409);

  // Pages load the menu script
  for (const f of ['overview.html', 'messages.html', 'stories.html', 'admin.html', 'calendar.html', 'tracker.html', 'inventory.html', 'users.html']) assert.match(await readFile(f, 'utf8'), /\/admin\/staff-access\.js/, f);
  assert.equal((await go(guest, '/admin/staff-access.js')).status, 200);
  db.exec("DELETE FROM access_users WHERE email <> 'superadmin@zahabu.co.ke'");
  console.log('Verified outside people: request access, waiting/declined pages, admin-only approval, tabs with view/edit (calendar, tracker, inventory), header can’t be faked, add directly, forget, admins.');
}
