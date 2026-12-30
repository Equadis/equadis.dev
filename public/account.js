/* equadis.dev/account: one account for OctoBot and EqUpdater. Talks to the account service (accounts.equadis.dev), which stays where it is:
   the page sends the service's session cookie (HttpOnly, SameSite=Strict: equadis.dev and accounts.equadis.dev are the same site) and the
   header the service requires on cookie sessions. No password is ever kept by this page. */
(function () {
  'use strict';
  var L = window.EqAccountLib;
  var API = (document.querySelector('main[data-api]') || {dataset: {}}).dataset.api || 'https://accounts.equadis.dev';
  var $ = function (s) { return document.querySelector(s); };

  async function api(method, path, body, raw) {
    var headers = {'x-requested-with': 'octobot'};
    if (raw) headers['content-type'] = raw; else if (body) headers['content-type'] = 'application/json';
    var r;
    try {
      r = await fetch(API + path, {method: method, credentials: 'include', headers: headers, body: raw ? body : body ? JSON.stringify(body) : undefined});
    } catch (e) {
      return {ok: false, status: 0, j: {error: 'The account service could not be reached. Try again in a moment.'}};
    }
    var j = {};
    try { j = await r.json(); } catch (e) { /* no body */ }
    return {ok: r.ok, status: r.status, j: j};
  }
  function say(el, text, ok) { el.textContent = text || ''; el.className = 'msg ' + (ok ? 'ok' : 'bad'); }

  // ── password fields: hidden by default, an eye button shows or hides each one ───────────────────────────────────────────────
  function eyes() {
    document.querySelectorAll('.pw').forEach(function (wrap) {
      var input = wrap.querySelector('input'), btn = wrap.querySelector('.eye');
      if (!input || !btn || btn.dataset.ready) return;
      btn.dataset.ready = '1';
      var set = function (visible) {
        var s = L.eyeState(visible);
        input.type = s[0]; btn.setAttribute('aria-label', s[1]); btn.title = s[1]; btn.setAttribute('aria-pressed', s[2]);
        btn.classList.toggle('on', visible);
      };
      set(false);
      btn.addEventListener('click', function () { set(input.type === 'password'); input.focus(); });
    });
  }

  // ── sign in / create account / forgot ────────────────────────────────────────────────────────────────────────────────────────
  function tab(w) {
    ['in', 'new'].forEach(function (t) { $('#t-' + t).className = w === t ? 'on' : ''; $('#t-' + t).setAttribute('aria-selected', w === t); $('#f-' + t).hidden = w !== t; });
    $('#f-forgot').hidden = true; $('#done').hidden = true; $('.tabs').hidden = false;
  }
  $('#t-in').onclick = function () { tab('in'); };
  $('#t-new').onclick = function () { tab('new'); };
  $('#forgot').onclick = function (e) { e.preventDefault(); $('#f-in').hidden = true; $('#f-new').hidden = true; $('.tabs').hidden = true; $('#f-forgot').hidden = false; };
  $('#fg-back').onclick = function () { tab('in'); };
  $('#done-back').onclick = function () { tab('in'); };
  if (location.hash === '#register') tab('new');

  $('#f-in').onsubmit = async function (e) {
    e.preventDefault();
    var r = await api('POST', '/v1/auth/login', {ident: $('#in-id').value, password: $('#in-pw').value});
    if (r.ok) { $('#in-pw').value = ''; load(); } else say($('#m-in'), r.j.error || 'Sign in failed.');
  };
  $('#f-new').onsubmit = async function (e) {
    e.preventDefault();
    var problem = L.passwordProblem($('#n-pw').value, $('#n-pw2').value);
    if (problem) { say($('#m-new'), problem); return; }                       // nothing is sent while the two do not match
    var r = await api('POST', '/v1/auth/register', {username: $('#n-user').value, email: $('#n-mail').value, password: $('#n-pw').value});
    var sent = r.ok && r.j.emailSent !== false;
    say($('#m-new'), sent ? '' : (r.j.message || r.j.error || 'Something went wrong.'));
    if (r.ok) { $('#n-pw').value = ''; $('#n-pw2').value = ''; }
    if (sent) {                                                                // the form gives way to the next step
      $('#done-text').textContent = r.j.message || 'Check your email for the verification link.';
      $('#f-new').hidden = true; $('.tabs').hidden = true; $('#done').hidden = false;
    }
  };
  $('#f-forgot').onsubmit = async function (e) {
    e.preventDefault();
    var r = await api('POST', '/v1/auth/forgot', {email: $('#fg-mail').value});
    say($('#m-fg'), r.j.message || 'Try again later.', r.ok);
  };

  // ── the signed-in page ───────────────────────────────────────────────────────────────────────────────────────────────────────
  function showAuth() { $('#auth').hidden = false; $('#dash').hidden = true; }
  async function load() {
    var r = await api('GET', '/v1/account');
    if (!r.ok) { showAuth(); return; }
    $('#auth').hidden = true; $('#dash').hidden = false;
    var a = r.j;
    $('#me-name').textContent = a.username; $('#me-mail').textContent = a.email; $('#u-new').value = a.username; $('#unv').hidden = a.verified;
    var src = L.avatarSrc(a.avatar, API);
    $('#me-img').src = src || 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    document.querySelectorAll('[data-p]').forEach(function (b) { b.classList.toggle('sel', a.avatar === 'preset:' + b.dataset.p); });
    sessions();
  }
  async function sessions() {
    var r = await api('GET', '/v1/account/sessions'), box = $('#sessions');
    box.textContent = '';
    (r.j.sessions || []).forEach(function (s) {
      var d = document.createElement('div'); d.className = 'row';
      var t = document.createElement('span');
      t.textContent = s.device + (s.current ? ' (this browser)' : '') + ' · last used ' + new Date(s.last_seen).toLocaleString();
      d.append(t);
      if (!s.current) {
        var b = document.createElement('button'); b.className = 'alt'; b.textContent = 'Sign out';
        b.onclick = async function () { await api('DELETE', '/v1/account/sessions/' + encodeURIComponent(s.id)); sessions(); };
        d.append(b);
      }
      box.append(d);
    });
  }
  $('#signout').onclick = async function () { await api('POST', '/v1/auth/logout', {}); showAuth(); };
  $('#resend').onclick = async function () { var r = await api('POST', '/v1/auth/resend', {}); say($('#m-resend'), r.ok ? 'Sent. Check your email.' : (r.j.error || 'Try again later.'), r.ok); };
  $('#u-save').onclick = async function () { var r = await api('PUT', '/v1/account/username', {username: $('#u-new').value}); say($('#m-user'), r.ok ? 'Username changed.' : r.j.error, r.ok); if (r.ok) load(); };
  $('#e-save').onclick = async function () {
    var r = await api('PUT', '/v1/account/email', {email: $('#e-new').value, password: $('#e-pw').value});
    say($('#m-email'), r.ok ? (r.j.message || 'Check the new address.') : r.j.error, r.ok); if (r.ok) $('#e-pw').value = '';
  };
  $('#p-save').onclick = async function () {
    var problem = L.passwordProblem($('#p-new').value, $('#p-new2').value);
    if (problem) { say($('#m-pw'), problem); return; }
    var r = await api('PUT', '/v1/account/password', {password: $('#p-new').value, current: $('#p-cur').value});
    say($('#m-pw'), r.ok ? 'Password changed. Other devices were signed out.' : r.j.error, r.ok);
    if (r.ok) { $('#p-cur').value = ''; $('#p-new').value = ''; $('#p-new2').value = ''; }
  };
  $('#d-go').onclick = async function () {
    if (!confirm('Delete your account for good?')) return;
    var r = await api('DELETE', '/v1/account', {password: $('#d-pw').value});
    if (r.ok) showAuth(); else say($('#m-del'), r.j.error);
  };
  document.querySelectorAll('[data-p]').forEach(function (b) {
    b.onclick = async function () { var r = await api('PUT', '/v1/account/avatar', {preset: b.dataset.p}); say($('#m-pic'), r.ok ? 'Picture saved.' : r.j.error, r.ok); if (r.ok) load(); };
  });
  $('#clear-pic').onclick = async function () { var r = await api('PUT', '/v1/account/avatar', {preset: ''}); if (r.ok) load(); };

  // ── the cropper: a square editing area, a circular preview, the area outside the circle dimmed ─────────────────────────────────
  var cv = $('#cv'), cx = cv.getContext('2d'), S = 320, img = null, zoom = 1, ox = 0, oy = 0, drag = null;
  function base() { return S / Math.min(img.width, img.height); }
  function clamp() { var w = img.width * base() * zoom, h = img.height * base() * zoom; ox = Math.min(0, Math.max(S - w, ox)); oy = Math.min(0, Math.max(S - h, oy)); }
  function draw() {
    cx.clearRect(0, 0, S, S); if (!img) return; clamp();
    cx.drawImage(img, ox, oy, img.width * base() * zoom, img.height * base() * zoom);
    cx.save(); cx.fillStyle = 'rgba(0,0,0,.62)'; cx.beginPath(); cx.rect(0, 0, S, S); cx.arc(S / 2, S / 2, S / 2 - 6, 0, Math.PI * 2, true); cx.fill('evenodd'); cx.restore();
    cx.strokeStyle = '#fff'; cx.lineWidth = 2; cx.beginPath(); cx.arc(S / 2, S / 2, S / 2 - 6, 0, Math.PI * 2); cx.stroke();
  }
  $('#upload-btn').onclick = function () { $('#file').click(); };
  $('#file').onchange = function () {
    var f = $('#file').files[0]; $('#file').value = ''; if (!f) return;
    if (f.size > 12 * 1024 * 1024) { say($('#m-pic'), 'Choose a picture under 12 MB.'); return; }
    var i = new Image();
    i.onload = function () { img = i; zoom = 1; $('#zoom').value = 1; ox = (S - i.width * base()) / 2; oy = (S - i.height * base()) / 2; $('#crop').classList.add('on'); say($('#m-crop'), ''); draw(); };
    i.onerror = function () { say($('#m-pic'), 'That file is not a picture this browser can open.'); };
    i.src = URL.createObjectURL(f);
  };
  $('#zoom').oninput = function () { var old = zoom, c = S / 2; zoom = Number($('#zoom').value); var k = zoom / old; ox = c - (c - ox) * k; oy = c - (c - oy) * k; draw(); };
  cv.onpointerdown = function (e) { drag = {x: e.clientX, y: e.clientY, ox: ox, oy: oy}; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; };
  cv.onpointermove = function (e) { if (!drag) return; var k = S / cv.getBoundingClientRect().width; ox = drag.ox + (e.clientX - drag.x) * k; oy = drag.oy + (e.clientY - drag.y) * k; draw(); };
  cv.onpointerup = function () { drag = null; cv.style.cursor = 'grab'; };
  function closeCrop() { $('#crop').classList.remove('on'); img = null; }
  $('#c-x').onclick = closeCrop;
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeCrop(); });
  $('#c-save').onclick = async function () {
    var out = document.createElement('canvas'); out.width = out.height = 256; var o = out.getContext('2d'), k = 256 / S;
    o.drawImage(img, ox * k, oy * k, img.width * base() * zoom * k, img.height * base() * zoom * k);
    var blob = await new Promise(function (r) { out.toBlob(r, 'image/png'); });
    var r = await api('PUT', '/v1/account/avatar', await blob.arrayBuffer(), 'image/png');
    if (r.ok) { closeCrop(); say($('#m-pic'), 'Picture saved.', true); load(); } else say($('#m-crop'), r.j.error || 'Could not save the picture.');
  };

  eyes();
  load();
})();
