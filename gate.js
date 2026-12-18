/* twiStore private access: request form (request.html) and unlock page (get.html). */
(() => {
  'use strict';
  const API = ((window.TWISTORE || {}).API || '').replace(/\/$/, '');
  const $ = (s, r = document) => r.querySelector(s);
  const PLAT = { android: 'Android', windows: 'Windows' };
  const ICON = {
    android: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85-.29-.15-.65-.06-.83.22l-1.88 3.24a11.43 11.43 0 0 0-8.94 0L5.65 5.67c-.19-.28-.54-.37-.83-.22-.3.16-.42.54-.26.85L6.4 9.48A10.78 10.78 0 0 0 1 18h22a10.78 10.78 0 0 0-5.4-8.52zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z"/></svg>',
    windows: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 5.5l7.5-1v7H3zM11.5 4.35L21 3v8.5h-9.5zM3 12.5h7.5v7L3 18.5zM11.5 12.5H21V21l-9.5-1.35z"/></svg>'
  };

  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'html') n.innerHTML = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...kids.flat().filter((k) => k != null && k !== false));
    return n;
  };
  async function call(path, opts = {}) {
    try {
      const r = await fetch(API + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
      return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
    } catch (e) {
      return { ok: false, status: 0, data: { error: 'Could not reach the server. Check your connection and try again.' } };
    }
  }
  async function copy(text, btn) {
    try { await navigator.clipboard.writeText(text); } catch (e) {
      const t = el('textarea', { style: 'position:fixed;opacity:0' }, text);
      document.body.append(t); t.select(); try { document.execCommand('copy'); } catch (e2) { /* ignore */ } t.remove();
    }
    const old = btn.textContent; btn.textContent = 'Copied';
    setTimeout(() => { btn.textContent = old; }, 1600);
  }
  const fmtDate = (v) => { const d = new Date(v); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); };
  const fmtSize = (b) => { if (!b) return ''; const mb = b / 1048576; return mb >= 1 ? `${mb.toFixed(mb >= 100 ? 0 : 1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`; };
  const showError = (box, msg) => { box.textContent = msg; box.hidden = false; box.focus(); };
  const busy = (btn, on, text) => {
    if (on) { btn.dataset.t = btn.textContent; btn.textContent = text; } else if (btn.dataset.t) btn.textContent = btn.dataset.t;
    btn.disabled = on;
  };
  window.TW = { API, el, call, copy, fmtDate, fmtSize, $ };

  /* ---------- request.html ---------- */
  async function initRequest() {
    const id = new URLSearchParams(location.search).get('id');
    let app;
    try { app = (await (await fetch('apps.json')).json()).apps.find((a) => a.id === id && a.access === 'private'); } catch (e) { /* handled below */ }
    if (!app) { location.replace('404.html'); return; }

    document.title = `Request access to ${app.name} – twiStore`;
    $('#app-icon').src = app.icon;
    $('#app-name').textContent = app.name;
    $('#app-tag').textContent = app.tagline;

    if (app.platforms.length > 1) {
      $('#req-platform').append(el('fieldset', { class: 'field radios' },
        el('legend', {}, 'Which device is it for?'),
        app.platforms.map((p, i) => el('label', { class: 'radio' }, el('input', { type: 'radio', name: 'platform', value: p, checked: i === 0 }), PLAT[p]))));
    }

    const form = $('#req-form'), err = $('#req-error'), btn = $('#req-submit');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.hidden = true;
      const f = new FormData(form);
      const body = {
        appId: app.id, name: String(f.get('name') || '').trim(), phone: String(f.get('phone') || '').trim(),
        email: String(f.get('email') || '').trim(), platform: f.get('platform') || app.platforms[0], website: f.get('website')
      };
      if (body.name.length < 2) return showError(err, 'Enter your full name.');
      if (body.phone.replace(/\D/g, '').length < 8) return showError(err, 'Enter your WhatsApp number with the country code, for example +234 801 234 5678.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) return showError(err, 'Enter a valid email address.');

      busy(btn, true, 'Sending…');
      const r = await call('/api/request', { method: 'POST', body: JSON.stringify(body) });
      busy(btn, false);
      if (!r.ok) return showError(err, r.data.error || 'Could not send your request. Try again.');

      const wa = `https://wa.me/${r.data.whatsapp}?text=${encodeURIComponent(r.data.message)}`;
      $('#wa-send').href = wa;
      $('#copy-msg').addEventListener('click', (ev) => copy(r.data.message, ev.currentTarget));
      $('#req-id').textContent = r.data.id;
      $('#req-form-wrap').hidden = true;
      $('#req-done').hidden = false;
      $('#req-done-h').focus();
    });
  }

  /* ---------- get.html ---------- */
  async function initGet() {
    const t = new URLSearchParams(location.search).get('t');
    const checking = $('#g-checking'), formBox = $('#g-form'), bad = $('#g-bad'), done = $('#g-done');
    const showBad = (msg) => { checking.hidden = true; formBox.hidden = true; bad.hidden = false; $('#g-bad-text').textContent = msg; $('#g-bad-h').focus(); };
    if (!t) return showBad('This link is incomplete. Open the full link that was sent to you.');

    const info = await call('/api/access/info?t=' + encodeURIComponent(t));
    if (!info.ok || info.data.locked) return showBad(info.data.error || info.data.message || 'This link cannot be used.');

    checking.hidden = true; formBox.hidden = false;
    $('#g-app').textContent = info.data.appName;
    document.title = `Unlock ${info.data.appName} – twiStore`;

    const form = $('#g-form-el'), err = $('#g-error'), btn = $('#g-submit');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.hidden = true;
      const code = form.code.value.trim(), phone = form.phone.value.trim();
      if (!code) return showError(err, 'Enter the access code you were sent.');
      if (phone.replace(/\D/g, '').length < 8) return showError(err, 'Enter the WhatsApp number you used to request access.');
      busy(btn, true, 'Checking…');
      const r = await call('/api/access/verify', { method: 'POST', body: JSON.stringify({ t, code, phone }) });
      busy(btn, false);
      if (!r.ok) {
        if (r.status === 423 || r.status === 410 || r.status === 404) return showBad(r.data.error);
        return showError(err, r.data.error || 'Could not check the code. Try again.');
      }
      const d = r.data;
      formBox.hidden = true; done.hidden = false;
      $('#g-hello').textContent = `Hi ${d.name.split(' ')[0]}, here is ${d.appName}${d.version ? ' ' + d.version : ''}.`;
      $('#g-files').replaceChildren(...d.files.map((f) =>
        el('a', { class: `btn-dl btn-dl--${f.platform}`, href: f.url, rel: 'noopener' },
          el('span', { class: 'btn-dl__ico', html: ICON[f.platform] }),
          el('span', { class: 'btn-dl__text' }, el('strong', {}, `Download for ${PLAT[f.platform]}`),
            el('small', {}, [f.platform === 'android' ? 'APK' : 'Installer', fmtSize(f.size)].filter(Boolean).join(' · '))))));
      if (!d.files.length) $('#g-files').append(el('p', {}, 'No files are published for this app yet. Contact the person who sent you this link.'));
      $('#g-note').textContent = `Each tap on a download uses one of your ${d.remaining} remaining downloads. These buttons stop working after 10 minutes, and this access ends on ${fmtDate(d.expiresAt)}.`;
      $('#g-done-h').focus();
    });
  }

  const page = document.body.dataset.page;
  if (page === 'request') initRequest();
  else if (page === 'get') initGet();
})();
