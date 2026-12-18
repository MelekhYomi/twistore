/* twiStore admin: review requests, create unique links and codes, cancel access. */
(() => {
  'use strict';
  if (document.body.dataset.page !== 'admin') return;
  const { el, call, copy, fmtDate, $ } = window.TW;
  const KEY = 'twistore:admin';
  let token = '';
  try { token = sessionStorage.getItem(KEY) || ''; } catch (e) { /* ignore */ }

  const login = $('#a-login'), panel = $('#a-panel'), list = $('#a-list'), status = $('#a-status'), resultBox = $('#a-result');

  async function api(path, body) {
    const r = await call(path, { method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined, headers: { Authorization: 'Bearer ' + token } });
    if (r.status === 401 && token && path !== '/api/admin/login') logout('Your session ended. Sign in again.');
    return r;
  }
  function logout(msg) {
    token = ''; try { sessionStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    panel.hidden = true; login.hidden = false;
    if (msg) { const e = $('#a-error'); e.textContent = msg; e.hidden = false; }
  }

  $('#a-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#a-error'); err.hidden = true;
    const btn = $('#a-submit'); btn.disabled = true;
    const r = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ password: $('#a-pass').value }) });
    btn.disabled = false;
    if (!r.ok) { err.textContent = r.data.error || 'Could not sign in.'; err.hidden = false; err.focus(); return; }
    token = r.data.token; try { sessionStorage.setItem(KEY, token); } catch (x) { /* ignore */ }
    $('#a-pass').value = '';
    open();
  });
  $('#a-logout').addEventListener('click', () => logout());
  $('#a-refresh').addEventListener('click', load);

  function open() { login.hidden = true; panel.hidden = false; load(); }

  const pillFor = (r) => {
    const g = r.grant;
    if (r.status === 'pending') return ['Waiting for you', 'warn'];
    if (r.status === 'denied') return ['Denied', 'off'];
    if (r.status === 'revoked') return ['Cancelled', 'off'];
    if (!g) return ['Approved', 'ok'];
    if (g.state === 'ok') return [`Active · ${g.downloads}/${g.maxDownloads} downloads · until ${fmtDate(g.expiresAt)}`, 'ok'];
    if (g.state === 'locked') return ['Locked after wrong tries', 'warn'];
    if (g.state === 'expired') return ['Expired', 'off'];
    return ['Cancelled', 'off'];
  };
  const select = (label, values, def) => {
    const s = el('select', {}, values.map((v) => el('option', { value: v, selected: v === def }, String(v))));
    return [el('label', { class: 'inline' }, label, s), s];
  };

  function showResult(r, d) {
    const row = (label, value, mono) => {
      const b = el('button', { class: 'btn btn--small', type: 'button' }, 'Copy');
      b.addEventListener('click', () => copy(value, b));
      return el('div', { class: 'copyrow' }, el('span', { class: 'copyrow__label' }, label), el('output', { class: mono ? 'codebig' : 'linkout' }, value), b);
    };
    const cm = el('button', { class: 'btn', type: 'button' }, 'Copy full message');
    cm.addEventListener('click', () => copy(d.message, cm));
    const h = el('h2', { tabindex: '-1' }, `Access ready for ${r.name}`);
    resultBox.replaceChildren(h,
      el('p', { class: 'note' }, `Valid ${d.days} days, ${d.maxDownloads} downloads. It only unlocks with this code and +${r.phone}. The code is shown once, so copy it now.`),
      row('Link', d.link, false), row('Code', d.code, true),
      el('div', { class: 'state__actions', style: 'justify-content:flex-start' },
        el('a', { class: 'btn btn--brand', href: d.waLink, target: '_blank', rel: 'noopener' }, `Send on WhatsApp to ${r.name.split(' ')[0]}`), cm));
    resultBox.hidden = false; h.focus();
  }

  function item(r) {
    const [label, tone] = pillFor(r);
    const [dLabel, days] = select('Valid for (days)', [1, 3, 7, 14, 30], 7);
    const [nLabel, dls] = select('Downloads', [1, 2, 3, 5, 10], 3);
    const approve = el('button', { class: 'btn btn--brand btn--small', type: 'button' }, r.grantId ? 'Create new link and code' : 'Approve and create link');
    approve.addEventListener('click', async () => {
      approve.disabled = true;
      const res = await api('/api/admin/approve', { id: r.id, days: days.value, maxDownloads: dls.value });
      approve.disabled = false;
      if (!res.ok) { status.textContent = res.data.error || 'Could not create access.'; return; }
      showResult(r, res.data); load();
    });
    const act = (text, path, confirmMsg) => {
      const b = el('button', { class: 'btn btn--small', type: 'button' }, text);
      b.addEventListener('click', async () => {
        if (!confirm(confirmMsg)) return;
        const res = await api(path, { id: r.id });
        status.textContent = res.ok ? 'Done.' : (res.data.error || 'Failed.');
        load();
      });
      return b;
    };
    const canCancel = r.grantId && r.status === 'approved' && r.grant && r.grant.state !== 'revoked';
    return el('li', { class: 'req' },
      el('div', { class: 'req__head' }, el('h3', {}, r.name), el('span', { class: `pill pill--${tone}` }, label)),
      el('dl', { class: 'req__meta' },
        el('div', {}, el('dt', {}, 'App'), el('dd', {}, r.appName + (r.platform ? ` (${r.platform === 'android' ? 'Android' : 'Windows'})` : ''))),
        el('div', {}, el('dt', {}, 'WhatsApp'), el('dd', {}, '+' + r.phone)),
        el('div', {}, el('dt', {}, 'Email'), el('dd', {}, r.email)),
        el('div', {}, el('dt', {}, 'Requested'), el('dd', {}, new Date(r.createdAt).toLocaleString()))),
      el('div', { class: 'req__actions' }, dLabel, nLabel, approve,
        r.status === 'pending' ? act('Deny', '/api/admin/deny', `Deny ${r.name}?`) : null,
        canCancel ? act('Cancel access', '/api/admin/revoke', `Cancel access for ${r.name}? Their link will stop working.`) : null));
  }

  async function load() {
    status.textContent = 'Loading…';
    const r = await api('/api/admin/requests');
    if (!r.ok) { status.textContent = r.data.error || 'Could not load requests.'; return; }
    const reqs = r.data.requests;
    list.replaceChildren(...reqs.map(item));
    const waiting = reqs.filter((x) => x.status === 'pending').length;
    status.textContent = reqs.length ? `${reqs.length} requests, ${waiting} waiting for you` : 'No requests yet. They appear here as soon as someone submits the form.';
  }

  if (token) open();
})();
