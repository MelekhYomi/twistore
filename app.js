/* twiStore: renders cards, search, platform filter and GitHub release lookups. No dependencies. */
(() => {
  'use strict';

  const API = 'https://api.github.com/repos/'; // v2
  const GH = 'https://github.com/';
  const $ = (s, r = document) => r.querySelector(s);

  const svg = (inner) =>
    `<svg class="ico" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">${inner}</svg>`;
  const stroke = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  const ICON = {
    android: svg('<path fill="currentColor" d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85-.29-.15-.65-.06-.83.22l-1.88 3.24a11.43 11.43 0 0 0-8.94 0L5.65 5.67c-.19-.28-.54-.37-.83-.22-.3.16-.42.54-.26.85L6.4 9.48A10.78 10.78 0 0 0 1 18h22a10.78 10.78 0 0 0-5.4-8.52zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z"/>'),
    windows: svg('<path fill="currentColor" d="M3 5.5l7.5-1v7H3zM11.5 4.35L21 3v8.5h-9.5zM3 12.5h7.5v7L3 18.5zM11.5 12.5H21V21l-9.5-1.35z"/>'),
    search: svg(`<g ${stroke}><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></g>`),
    alert: svg(`<g ${stroke}><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/></g>`),
    box: svg(`<g ${stroke}><path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/></g>`)
  };
  const PLAT = {
    android: { label: 'Android', file: 'APK' },
    windows: { label: 'Windows', file: 'Installer' }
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

  const fmtSize = (b) => {
    if (!b) return '';
    const mb = b / 1048576;
    return mb >= 1 ? `${mb.toFixed(mb >= 100 ? 0 : 1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
  };
  const fmtDate = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  };
  const detectPlatform = () => {
    const ua = navigator.userAgent || '';
    return /Android/i.test(ua) ? 'android' : /Windows/i.test(ua) ? 'windows' : null;
  };

  async function loadApps() {
    const r = await fetch('apps.json');
    if (!r.ok) throw new Error('apps.json ' + r.status);
    return (await r.json()).apps || [];
  }

  /* Latest GitHub release. status: ok | none (no release or no matching files) | error */
  async function getRelease(repo) {
    const key = 'twistore:rel:' + repo;
    try {
      const c = JSON.parse(sessionStorage.getItem(key));
      if (c && Date.now() - c.t < 600000) return c.v;
    } catch (e) { /* storage unavailable */ }

    let v;
    try {
      const r = await fetch(API + repo + '/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
      if (r.status === 404) v = { status: 'none' };
      else if (!r.ok) return { status: 'error' };
      else {
        const d = await r.json();
        const assets = d.assets || [];
        const apk = assets.find((a) => /\.apk$/i.test(a.name || ''));
        const exe = assets.find((a) => /setup/i.test(a.name || '') && /\.exe$/i.test(a.name || ''));
        const pick = (a) => (a ? { url: a.browser_download_url, size: a.size } : null);
        v = {
          status: apk || exe ? 'ok' : 'none',
          version: d.tag_name || d.name || '',
          date: d.published_at,
          notes: d.body || '',
          android: pick(apk),
          windows: pick(exe)
        };
      }
    } catch (e) {
      return { status: 'error' };
    }
    try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), v })); } catch (e) { /* ignore */ }
    return v;
  }

  const chips = (tags = []) => el('ul', { class: 'chips', 'aria-label': 'Tags' }, tags.map((t) => el('li', {}, t)));
  const badge = (p) => el('span', { class: `badge badge--${p}`, html: ICON[p] + PLAT[p].label });

  const stateBox = ({ icon, title, text, actions, error, inline, tag = 'h2' }) =>
    el('div', { class: `state${error ? ' state--error' : ''}${inline ? ' state--inline' : ''}` },
      el('div', { class: 'state__icon', html: ICON[icon] }),
      el(tag, {}, title),
      el('p', {}, text),
      actions ? el('div', { class: 'state__actions' }, actions) : null);

  const retryBtn = (fn) => el('button', { class: 'btn btn--brand', type: 'button' }, 'Try again');

  /* ---------- Home ---------- */
  const skelCard = () =>
    el('li', { class: 'card card--skel', 'aria-hidden': 'true' },
      el('div', { class: 'skel skel--icon' }),
      el('div', { class: 'card__body' },
        el('div', { class: 'skel skel--title' }), el('div', { class: 'skel skel--line' }), el('div', { class: 'skel skel--line short' })),
      el('div', { class: 'card__foot' }, el('div', { class: 'skel skel--badge' }), el('div', { class: 'skel skel--badge' })));

  const card = (app) =>
    el('li', { class: 'card' },
      el('img', { class: 'card__icon', src: app.icon, alt: '', width: 72, height: 72, loading: 'lazy' }),
      el('div', { class: 'card__body' },
        el('h2', { class: 'card__name' }, el('a', { href: 'app.html?id=' + encodeURIComponent(app.id) }, app.name)),
        el('p', { class: 'card__tag' }, app.tagline),
        chips(app.tags)),
      el('div', { class: 'card__foot' }, app.platforms.map(badge)));

  async function initHome() {
    const grid = $('#grid'), empty = $('#empty'), status = $('#status'), q = $('#q');
    const params = new URLSearchParams(location.search);
    q.value = params.get('q') || '';
    const wanted = params.get('platform');
    const radio = $(`input[name=platform][value="${PLAT[wanted] ? wanted : 'all'}"]`);
    if (radio) radio.checked = true;

    grid.setAttribute('aria-busy', 'true');
    grid.replaceChildren(skelCard(), skelCard(), skelCard());
    status.textContent = 'Loading apps…';

    let apps;
    try { apps = await loadApps(); } catch (e) {
      grid.replaceChildren(); grid.hidden = true; status.textContent = '';
      const box = stateBox({ icon: 'alert', error: true, title: 'Could not load the app list',
        text: 'Check your connection, then try again. If this keeps happening, see the About page.',
        actions: [retryBtn()] });
      $('button', box).addEventListener('click', () => location.reload());
      grid.after(box);
      return;
    }

    const apply = () => {
      const query = q.value.trim();
      const plat = $('input[name=platform]:checked').value;
      const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
      const hits = apps.filter((a) =>
        (plat === 'all' || a.platforms.includes(plat)) &&
        terms.every((t) => [a.name, a.tagline, ...(a.tags || [])].join(' ').toLowerCase().includes(t)));

      grid.setAttribute('aria-busy', 'false');
      grid.replaceChildren(...hits.map(card));
      grid.hidden = !hits.length;
      empty.hidden = !!hits.length;

      const label = plat !== 'all' ? ` for ${PLAT[plat].label}` : '';
      if (hits.length) {
        status.textContent = `${hits.length} ${hits.length === 1 ? 'app' : 'apps'}${query ? ` matching “${query}”` : ''}${label}`;
      } else {
        status.textContent = `No apps found${query ? ` for “${query}”` : ''}${label}`;
        $('#empty-title').textContent = query ? `No apps match “${query}”` : `No ${PLAT[plat].label} apps yet`;
        $('#empty-text').textContent = 'Check the spelling, try a shorter word, or show apps for every platform.';
      }

      const next = new URLSearchParams();
      if (query) next.set('q', query);
      if (plat !== 'all') next.set('platform', plat);
      const qs = next.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
    };

    q.addEventListener('input', apply);
    q.form.addEventListener('submit', (e) => { e.preventDefault(); apply(); });
    document.querySelectorAll('input[name=platform]').forEach((r) => r.addEventListener('change', apply));
    $('#clear').addEventListener('click', () => {
      q.value = '';
      $('input[name=platform][value=all]').checked = true;
      apply(); q.focus();
    });
    apply();
  }

  /* ---------- Detail ---------- */
  const dlLink = (p, href, sub, match) =>
    el('a', { class: `btn-dl btn-dl--${p}`, href, rel: 'noopener' },
      el('span', { class: 'btn-dl__ico', html: ICON[p] }),
      el('span', { class: 'btn-dl__text' }, el('strong', {}, `Download for ${PLAT[p].label}`), el('small', {}, sub)),
      match ? el('span', { class: 'btn-dl__match' }, 'This device') : null);

  const apiFetch = async (url, opts) => {
    const r = await fetch(url, opts);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  };

  const clean = (s) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_`]/g, '');
  function renderNotes(md, into) {
    let ul = null;
    for (const raw of md.replace(/\r/g, '').split('\n')) {
      const t = raw.trim();
      if (!t) { ul = null; continue; }
      const li = t.match(/^[-*+]\s+(.*)/), hd = t.match(/^#{1,6}\s+(.*)/);
      if (li) { if (!ul) { ul = el('ul'); into.append(ul); } ul.append(el('li', {}, clean(li[1]))); }
      else { ul = null; into.append(el(hd ? 'h3' : 'p', {}, clean(hd ? hd[1] : t))); }
    }
  }

  async function initDetail() {
    const root = $('#app-root');
    const done = () => root.setAttribute('aria-busy', 'false');
    let apps;
    try { apps = await loadApps(); } catch (e) {
      const box = stateBox({ icon: 'alert', error: true, tag: 'h1', title: 'Could not load this app',
        text: 'Check your connection, then try again.', actions: [retryBtn()] });
      $('button', box).addEventListener('click', () => location.reload());
      root.replaceChildren(box); done(); return;
    }
    const app = apps.find((a) => a.id === new URLSearchParams(location.search).get('id'));
    if (!app) { location.replace('404.html'); return; }

    /* Privacy & access control */
    const privacy = app.privacy || 'public';
    const isPrivate = privacy === 'private';

    /* Access request state */
    const accessRequestId = 'twistore:access:' + app.id;
    let requested = false;
    try { requested = localStorage.getItem(accessRequestId) === '1'; } catch (e) { /* storage off */ }
    let accessCode = '';
    try { accessCode = localStorage.getItem('twistore:code:' + app.id) || ''; } catch (e) { /* storage off */ }

    document.title = `${app.name} – twiStore`;
    const dev = detectPlatform();
    const order = [...app.platforms].sort((a, b) => (b === dev) - (a === dev));

    const pill = el('span', { class: 'pill' }, 'Checking version…');
    const dlBody = el('div', { class: 'dl-list' });
    const note = el('p', { class: 'note' });
    const notesBody = el('div', { class: 'prose' });
    const notes = el('section', { class: 'panel', hidden: true }, el('h2', {}, 'What’s new'), notesBody);

    /* Local files are served through the API so their storage path is never in the page. */
    const downloadUrl = (p, href) => /^https?:\/\//i.test(href)
      ? href
      : `/api/download?id=${encodeURIComponent(app.id)}&p=${encodeURIComponent(p)}`;

    /* Download button text/behaviour based on privacy */
    const isPrivate = privacy === 'private';
    let downloaded = false;
    try { downloaded = localStorage.getItem('twistore:downloaded:' + app.id) === '1'; } catch (e) { /* storage off */ }

    const downloadBtn = (p, href, sub) => {
      if (isPrivate && !downloaded) {
        /* Show access request form on first click */
        return el('a', { class: 'btn-dl btn-dl--private', href: '#', rel: 'noopener' },
          el('span', { class: 'btn-dl__ico', html: ICON.android }),
          el('span', { class: 'btn-dl__text' }, el('strong', {}), ' Request Access'),
          el('span', { class: 'btn-dl__match' }, ''));
      } else {
        /* Normal download after access granted */
        return dlLink(p, downloadUrl(p, href), sub, p === dev);
      }
    };

    const counts = el('span', { class: 'stats__counts' });
    const likeBtn = el('button', { class: 'btn btn--small stats__like', type: 'button' }, '♥ Like');
    const statsStrip = el('div', { class: 'stats', 'aria-label': 'App stats' }, counts, likeBtn);

    const feedbackList = el('ul', { class: 'feedback-list' });
    const fbName = el('input', { id: 'fb-name', name: 'name', type: 'text', placeholder: 'Your name (optional)', maxlength: '40' });
    const fbRating = el('select', { id: 'fb-rating', name: 'rating' },
      ['5', '4', '3', '2', '1'].map((n) => el('option', { value: n }, `${n} star${n === '1' ? '' : 's'}`)));
    const fbText = el('textarea', { id: 'fb-text', name: 'text', rows: '3', placeholder: 'What do you think?', maxlength: '500', required: true });
    const fbHoney = el('input', { class: 'sr', type: 'text', name: 'website', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' });
    const fbStatus = el('p', { class: 'note', role: 'status', 'aria-live': 'polite' });
    const feedbackForm = el('form', { class: 'feedback-form' },
      el('div', { class: 'feedback-form__row' },
        el('label', { class: 'sr', for: 'fb-name' }, 'Name'), fbName,
        el('label', { class: 'sr', for: 'fb-rating' }, 'Rating'), fbRating),
      el('label', { class: 'sr', for: 'fb-text' }, 'Your feedback'), fbText,
      fbHoney,
      el('button', { class: 'btn btn--brand', type: 'submit' }, 'Send feedback'));
    const feedbackPanel = el('section', { class: 'panel', hidden: true },
      el('h2', {}, 'Feedback'), feedbackList, feedbackForm, fbStatus);

    /* Privacy & access state */
    const privacy = app.privacy || 'public';
    let accessGranted = false;
    let grantedPhone = null;

    /* Access request form (shown for private apps) */
    const accessForm = el('section', { class: 'panel', hidden: true, 'aria-label': 'Access request' },
      el('h2', {}, 'Request Access'),
      el('p', {}, 'This app is privately hosted. Submit your details to request download access.'),
      el('div', { class: 'access-form' },
        el('div', { class: 'access-form__row' },
          el('label', { class: 'sr', for: 'access-name' }, 'Name'), el('input', { id: 'access-name', name: 'name', type: 'text', placeholder: 'Your name', maxlength: '40' })),
        el('div', { class: 'access-form__row' },
          el('label', { class: 'sr', for: 'access-whatsapp' }, 'WhatsApp number'), el('input', { id: 'access-whatsapp', name: 'whatsapp', type: 'tel', placeholder: 'e.g. +1234567890', maxlength: '30' })),
        el('div', { class: 'access-form__row' },
          el('label', { class: 'sr', for: 'access-email' }, 'Email'), el('input', { id: 'access-email', name: 'email', type: 'email', placeholder: 'you@example.com', maxlength: '100' })),
        el('div', { class: 'access-form__row' },
          el('label', { class: 'sr', for: 'access-reason' }, 'Reason for requesting'), el('textarea', { id: 'access-reason', name: 'reason', rows: '3', placeholder: 'Why do you need this app?', maxlength: '300' }))),
      el('button', { id: 'access-submit', class: 'btn btn--brand', type: 'submit' }, 'Submit Request'),
      el('p', { id: 'access-status', class: 'note', role: 'status', 'aria-live': 'polite' }));

    /* Access code verification form (shown after approval) */
    const codeForm = el('section', { class: 'panel', hidden: true, 'aria-label': 'Code verification' },
      el('h2', {}, 'Enter Access Code'),
      el('p', {}, 'Enter the access code sent to your WhatsApp:'),
      el('div', { class: 'code-form' },
        el('input', { id: 'code-input', name: 'code', type: 'text', placeholder: 'Access code', maxlength: '30' }),
        el('button', { id: 'code-submit', class: 'btn btn--brand', type: 'submit' }, 'Verify & Download')),
      el('p', { id: 'code-status', class: 'note', role: 'status', 'aria-live': 'polite' }));

    const links = [];
    if (app.links && app.links.web) links.push(['Website', app.links.web]);

    root.replaceChildren(
      el('section', { class: 'hero' },
        el('img', { class: 'hero__icon', src: app.icon, alt: '', width: 112, height: 112 }),
        el('div', {}, el('h1', {}, app.name), el('p', { class: 'hero__tag' }, app.tagline)),
        el('div', { class: 'hero__meta' }, pill, chips(app.tags), statsStrip)),
      el('div', { class: 'detail-grid' },
        el('section', { class: 'panel dl-panel', 'aria-labelledby': 'dl-h' }, el('h2', { id: 'dl-h' }, 'Download'), dlBody, note),
        el('div', { class: 'detail-body' },
          el('section', { class: 'panel' },
            el('h2', {}, 'About this app'),
            el('div', { class: 'prose' }, app.description.split('\n').map((p) => el('p', {}, p))),
            el('ul', { class: 'linklist' }, links.map(([t, h]) => el('li', {}, el('a', { href: h, rel: 'noopener' }, t))))),
          notes, feedbackPanel, screenshotsPanel, accessForm, codeForm));

    /* Apps may ship a file hosted here as well as, or instead of, a GitHub release. */
    const local = app.downloads || {};
    const localPlats = order.filter((p) => local[p] && local[p].url);
    const localBtn = (p) => {
      const f = local[p];
      const sub = [f.version ? `v${f.version}` : 'Local copy', fmtSize(f.size)].filter(Boolean).join(' · ');
      return downloadBtn(p, f.url, sub);
    };
    const localVersion = () => (local[localPlats[0]] || {}).version || 'Available now';

    const paint = async () => {
      dlBody.replaceChildren(...order.map(() => el('div', { class: 'skel skel--btn' })));
      note.textContent = ''; pill.textContent = 'Checking version…'; notes.hidden = true;
      const rel = await getRelease(app.repo);
      const fallback = GH + app.repo + '/releases/latest';
      dlBody.replaceChildren(); note.replaceChildren();

      if (rel.status === 'ok') {
        pill.textContent = rel.version;
        dlBody.append(...order.map((p) => {
          const a = rel[p];
          if (a) return downloadBtn(p, a.url, [PLAT[p].file, fmtSize(a.size)].filter(Boolean).join(' · '));
          if (local[p]) return localBtn(p);
          return el('div', { class: 'btn-dl btn-dl--off', role: 'note' },
            el('span', { class: 'btn-dl__ico', html: ICON[p] }),
            el('span', { class: 'btn-dl__text' }, el('strong', {}, `${PLAT[p].label} download`), el('small', {}, 'Not in this release')));
        }));
        if (rel.date) note.textContent = `Released ${fmtDate(rel.date)}`;
        if (rel.notes.trim()) { notesBody.replaceChildren(); renderNotes(rel.notes, notesBody); notes.hidden = false; }
      } else if (rel.status === 'none') {
        if (localPlats.length) {
          pill.textContent = localVersion();
          dlBody.append(...localPlats.map(localBtn));
          note.textContent = 'Downloaded directly from twiStore. Check back here for updates.';
        } else {
          pill.textContent = 'No release yet';
          dlBody.append(stateBox({ icon: 'box', inline: true, title: 'No downloads yet',
            text: 'This app has not published a release. Check back soon, or open the project page on GitHub.',
            actions: [el('a', { class: 'btn', href: GH + app.repo, rel: 'noopener' }, 'Open on GitHub')] }));
        }
      } else {
        if (localPlats.length) {
          pill.textContent = localVersion();
          dlBody.append(
            el('div', { class: 'notice', role: 'alert' }, el('span', { html: ICON.alert }),
              el('div', {}, el('strong', {}, 'Could not check GitHub for a newer release'),
                el('p', {}, 'These files are hosted on twiStore. The release page has the full history.'))),
            ...localPlats.map(localBtn));
          note.append(el('a', { href: fallback, rel: 'noopener' }, 'Latest release on GitHub'));
        } else {
          pill.textContent = 'Latest version';
          const retry = el('button', { class: 'btn btn--small', type: 'button' }, 'Try again');
          retry.addEventListener('click', paint);
          dlBody.append(
            el('div', { class: 'notice', role: 'alert' }, el('span', { html: ICON.alert }),
              el('div', {}, el('strong', {}, 'Could not load the latest version'),
                el('p', {}, 'GitHub did not respond. These buttons open the latest release page, where you can pick the file.'))),
            ...order.map((p) => downloadBtn(p, fallback, 'Latest version')));
          note.append(retry);
        }
      }
    };
    
    /* --- Access form display logic --- */
    const showAccessForm = () => {
      accessForm.hidden = false;
      codeForm.hidden = true;
      /* If privacy is public, still show the normal download button */
      if (privacy === 'public') {
        accessForm.hidden = true;
      }
    };
    const showCodeForm = () => {
      accessForm.hidden = true;
      codeForm.hidden = false;
    };
    const hideForms = () => {
      accessForm.hidden = true;
      codeForm.hidden = true;
    };
    
    /* Initialize form display on page load */
    if (isPrivate) {
      showAccessForm();
    } else {
      hideForms();
    }
    
    /* Access request form submission */
    accessForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('#access-name')?.value || '';
      const whatsapp = $('#access-whatsapp')?.value || '';
      const email = $('#access-email')?.value || '';
      const reason = $('#access-reason')?.value || '';
      const submit = $('button', accessForm);
      submit.disabled = true;
      try {
        const r = await apiFetch('/api/request-access', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appId: app.id, name, whatsapp, email })
        });
        if (r.ok && r.code) {
          /* Request submitted - show waiting message */
          $('#access-status')?.textContent = 'Request submitted. Waiting for developer approval.';
          /* TODO: In a real implementation, the developer would grant access
             via the admin panel or GitHub editing. For now, we'll simulate:
             After developer grants, the code form appears. */
          showCodeForm();
        } else {
          $('#access-status')?.textContent = 'Could not submit request. Try again.';
        }
      } catch (err) {
        $('#access-status')?.textContent = 'Error submitting request.';
      } finally { submit.disabled = false; }
    });

    /* Code verification form submission */
    codeForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = $('#code-input')?.value || '';
      const submit = $('button', codeForm);
      submit.disabled = true;
      try {
        const r = await apiFetch('/api/check-access?id=' + encodeURIComponent(app.id) + '&code=' + code);
        if (r.valid && r.granted) {
          /* Access granted - mark as downloaded and show success */
          try { localStorage.setItem('twistore:downloaded:' + app.id, '1'); } catch (e) { /* ignore */ }
          $('#code-status')?.textContent = 'Access granted! Download starting...';
          /* Trigger the actual download after a short delay */
          setTimeout(() => {
            /* Submit a download request that will be verified server-side */
            window.location.href = '/api/private-download?id=' + encodeURIComponent(app.id) + '&p=' + (app.platforms.includes('android') ? 'android' : 'windows');
          }, 2000);
        } else {
          $('#code-status')?.textContent = r.message || 'Invalid access code. Please try again.';
        }
      } catch (err) {
        $('#code-status')?.textContent = 'Error verifying code. Try again.';
      } finally { submit.disabled = false; }
    });

    /* Stats, likes and feedback are optional: hide them when the API is not configured. */
    const likeKey = 'twistore:liked:' + app.id;
    let liked = false;
    try { liked = localStorage.getItem(likeKey) === '1'; } catch (e) { /* storage off */ }
    likeBtn.disabled = liked;
    if (liked) likeBtn.textContent = '♥ Liked';

    const showStats = (s) => {
      if (!s || s.unavailable) { statsStrip.hidden = true; feedbackPanel.hidden = true; return; }
      statsStrip.hidden = false;
      feedbackPanel.hidden = false;
      counts.replaceChildren(
        el('strong', {}, String(s.downloads)), el('span', {}, 'downloads'),
        el('strong', {}, String(s.likes)), el('span', {}, 'likes'));
      feedbackList.replaceChildren(...(s.feedback || []).map((f) =>
        el('li', {},
          el('div', { class: 'feedback-list__top' },
            el('strong', {}, f.name),
            el('span', { class: 'feedback-list__stars' }, '★'.repeat(f.rating) + '☆'.repeat(5 - f.rating))),
          el('p', {}, f.text),
          f.date ? el('small', {}, f.date) : null)));
    };

    const showScreenshots = (s) => {
      if (!s || s.length === 0) { screenshotsPanel.hidden = true; return; }
      screenshotsPanel.hidden = false;
      const grid = screenshotsPanel.querySelector('.screenshots-grid');
      if (!grid) return;
      grid.replaceChildren(
        ...s.map((url) => {
          const img = document.createElement('img');
          img.src = url;
          img.alt = 'App screenshot';
          img.loading = 'lazy';
          img.style.maxWidth = '100%';
          img.style.height = 'auto';
          img.style.borderRadius = 'var(--r-md)';
          return img;
        }));
    };

    apiFetch('/api/stats?id=' + encodeURIComponent(app.id)).then(showStats).catch(() => showStats(null));

    likeBtn.addEventListener('click', async () => {
      if (liked) return;
      likeBtn.disabled = true;
      try {
        const r = await apiFetch('/api/like', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: app.id })
        });
        liked = true;
        try { localStorage.setItem(likeKey, '1'); } catch (e) { /* ignore */ }
        likeBtn.textContent = '♥ Liked';
        const nums = counts.querySelectorAll('strong');
        if (nums[1]) nums[1].textContent = String(r.likes);
      } catch (e) {
        likeBtn.disabled = false;
        likeBtn.textContent = '♥ Try again';
      }
    });

    feedbackForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      fbStatus.textContent = '';
      const submit = $('button', feedbackForm);
      submit.disabled = true;
      try {
        await apiFetch('/api/feedback', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: app.id, name: fbName.value, rating: fbRating.value,
            text: fbText.value, website: fbHoney.value
          })
        });
        fbText.value = ''; fbName.value = '';
        fbStatus.textContent = 'Thanks — your feedback was saved.';
        showStats(await apiFetch('/api/stats?id=' + encodeURIComponent(app.id)));
      } catch (err) {
        fbStatus.textContent = 'Could not save your feedback. Try again.';
      } finally { submit.disabled = false; }
    });

    done();
    paint();
  }

  const page = document.body.dataset.page;
  if (page === 'home') initHome();
  else if (page === 'app') initDetail();
})();
