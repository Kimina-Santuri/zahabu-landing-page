// Zahabu site numbers for the staff Overview page (migration 0012). One small request per page, sent in the
// background; nothing personal: no cookies, no ids. Counts a page view, and once a day per browser a visit,
// phone or computer, and where it came from; also taps on menus, WhatsApp, directions, socials and other links,
// and mixes started in stories. Bots are skipped by the server.
(function () {
  var queue = [], timer = null;
  function send() {
    timer = null;
    while (queue.length) {
      var body = JSON.stringify(queue.splice(0, 8));
      try { fetch('/stories/api/hit', {method: 'POST', body: body, keepalive: true, headers: {'content-type': 'text/plain'}}).catch(function () {}); } catch (e) { /* counting never breaks the page */ }
    }
  }
  function hit(kind, key) { queue.push({k: kind, v: key || ''}); if (!timer) timer = setTimeout(send, 400); }
  window.zahabuHit = hit;

  var path = location.pathname.replace(/\/+$/, '') || '/';
  var page = path === '/' || path === '/index.html' ? 'home'
    : path === '/stories' ? 'stories'
    : path === '/stories/confirm' ? 'newsletter sign-up'
    : path.indexOf('/stories/section/') === 0 ? 'stories'
    : path.indexOf('/stories/') === 0 ? 'story'
    : path.replace(/^\//, '').replace(/\.html$/, '');
  hit('view', page);

  var today = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10), seen = null;
  try { seen = localStorage.getItem('zahabu.seen'); localStorage.setItem('zahabu.seen', today); } catch (e) { /* private window */ }
  if (seen !== today) {
    hit('visit');
    hit('device', (window.matchMedia && matchMedia('(pointer: coarse)').matches) || innerWidth < 760 ? 'phone' : 'computer');
    var from = 'direct', self = location.hostname.replace(/^www\./, '');
    try {
      var host = document.referrer ? new URL(document.referrer).hostname.replace(/^(www|m|l|lm|mobile)\./, '') : '';
      if (host) from = host === self ? '' : host;
    } catch (e) { /* odd referrer */ }
    if (from) hit('ref', from);
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var label = a.getAttribute('data-track'), u;
    if (!label) {
      try { u = new URL(a.href, location.href); } catch (x) { return; }
      var h = u.hostname.replace(/^www\./, ''), here = location.hostname.replace(/^www\./, '');
      if (/\.pdf$/i.test(u.pathname)) label = 'Menu: ' + u.pathname.split('/').pop().replace(/\.pdf$/i, '').replace(/^menu-/, '');
      else if (u.protocol === 'tel:') label = 'Phone call';
      else if (u.protocol === 'mailto:') label = 'Email';
      else if (/wa\.me|whatsapp/.test(h)) label = 'WhatsApp';
      else if (/maps|goo\.gl/.test(h + u.pathname)) label = 'Directions';
      else if (/instagram/.test(h)) label = 'Instagram';
      else if (/tiktok/.test(h)) label = 'TikTok';
      else if (/youtube|youtu\.be/.test(h)) label = 'YouTube';
      else if (/spotify/.test(h)) label = 'Spotify';
      else if (/soundcloud/.test(h)) label = 'SoundCloud';
      else if (/x\.com|twitter/.test(h)) label = 'X / Twitter';
      else if (/facebook/.test(h)) label = 'Facebook';
      else if (h && h !== here) label = h;
    }
    if (label) hit('click', label);
  }, true);

  document.addEventListener('play', function (e) {
    var a = e.target;
    if (!a || a.tagName !== 'AUDIO' || a.getAttribute('data-counted')) return;
    a.setAttribute('data-counted', '1');
    var box = a.closest('.mix'), t = box && box.querySelector('h3');
    hit('play', (t && t.textContent.trim()) || (a.currentSrc || '').split('/').pop());
  }, true);
  addEventListener('pagehide', send);
})();
