import { readFile, mkdir, writeFile, cp } from 'node:fs/promises';
const types = {html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',ttf:'font/ttf',png:'image/png',ico:'image/x-icon',jpg:'image/jpeg',pdf:'application/pdf'};
const paths = ['zahabu-stats.js','index.html','code-of-conduct.html','gallery.html','vendors.html','images/conduct/poster-en.jpg','images/conduct/poster-sw.jpg','tracker.html','tracker.css','tracker.js','tracker-calendar.js','viewer.html','viewer.js','fonts/Futura-Regular.ttf','images/logo.png','images/logo-wordmark.png','images/favicon.ico','images/icon-192.png','images/icon-512.png','images/apple-touch-icon.png','assets/garden-background.jpg','images/events/textures.png','images/events/interlude.png','images/events/jirani.png','images/events/rnb-live.png','images/events/sundowner.png','assets/menu-food.pdf','assets/menu-drinks.pdf','assets/menu-brunch.pdf','assets/menu-pages/food-1.jpg','assets/menu-pages/drinks-1.jpg','assets/menu-pages/drinks-2.jpg','assets/menu-pages/brunch-1.jpg','assets/menu-pages/brunch-2.jpg','assets/menu-pages/brunch-3.jpg'];
const assets = {};
for (const path of paths) assets[`/${path}`] = {data:(await readFile(path)).toString('base64'),type:types[path.split('.').pop()]};
await mkdir('dist/server',{recursive:true});
await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js',`const ASSETS = ${JSON.stringify(assets)};\n${await readFile('worker.mjs','utf8')}`);
await cp('.openai/hosting.json','dist/.openai/hosting.json');
await cp('drizzle','dist/.openai/drizzle',{recursive:true});
const photoAssetSources = {'/admin/index.html':'admin.html','/admin/admin.js':'admin.js','/admin/messages.html':'messages.html','/admin/messages.js':'messages.js','/admin/overview.html':'overview.html','/admin/overview.js':'overview.js','/admin/stories.html':'stories.html','/admin/stories.js':'stories.js','/admin/calendar.html':'calendar.html','/admin/calendar.js':'calendar.js','/admin/users.html':'users.html','/admin/users.js':'users.js','/admin/staff-access.js':'staff-access.js','/admin/logo.png':'images/logo-wordmark.png','/admin/Futura-Regular.ttf':'fonts/Futura-Regular.ttf','/admin/favicon.ico':'images/favicon.ico'};
const photoAssets = {};
for (const [route, path] of Object.entries(photoAssetSources)) photoAssets[route] = {data:(await readFile(path)).toString('base64'),type:types[path.split('.').pop()]};
// The Stories editor's mix compressor (a Web Worker): mix-encoder-src.js + lamejs + FLAC/MP3 decoders, bundled unminified
// (lamejs is LGPL-3.0; its source and exact version are in package.json).
const { build: esbuild } = await import('esbuild');
const encoder = await esbuild({entryPoints:['mix-encoder-src.js'], bundle:true, format:'iife', platform:'browser', target:'es2020', write:false, logLevel:'warning'});
photoAssets['/admin/mix-encoder.js'] = {data:Buffer.from(encoder.outputFiles[0].contents).toString('base64'), type:types.js};
await mkdir('dist/photos',{recursive:true});
await writeFile('dist/photos/index.js',`const PHOTO_ASSETS = ${JSON.stringify(photoAssets)};\n${await readFile('photos-worker.mjs','utf8')}`);
// photos-worker.mjs imports ./stories.mjs, so it sits next to the built file.
await cp('stories.mjs','dist/photos/stories.mjs');
await cp('calendar.mjs','dist/photos/calendar.mjs');
await cp('google-ics.mjs','dist/photos/google-ics.mjs');
await cp('access.mjs','dist/photos/access.mjs');
const inventoryAssetSources = {'/index.html':'inventory.html','/inventory.js':'inventory.js','/logo.png':'images/logo-wordmark.png','/Futura-Regular.ttf':'fonts/Futura-Regular.ttf','/favicon.ico':'images/favicon.ico','/garden-background.jpg':'assets/garden-background.jpg'};
const inventoryAssets = {};
for (const [route, path] of Object.entries(inventoryAssetSources)) inventoryAssets[route] = {data:(await readFile(path)).toString('base64'),type:types[path.split('.').pop()]};
await writeFile('dist/inventory-assets.js',`export default ${JSON.stringify(inventoryAssets)};\n`);
console.log('Built Zahabu landing page, tech tracker, community photos worker, and equipment inventory.');
