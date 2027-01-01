'use strict';
const app = () => document.getElementById('app');
let tech = store.get('tech', null), all = [], seen = null, timer, rtoken = 0;
let S = { route: 'list', filter: 'All', sort: 0, term: '', sel: null };
const me = () => ({ tech_email: tech.email, tech_uuid: tech.uuid });
const FILTERS = ['All', 'Mine', 'New', 'In progress', 'Ready', 'Delivered', 'Blocked', 'Cancelled'];
const PRIO = ['Low', 'Normal', 'High', 'Urgent'];
const undelivered = () => all.filter(o => !DONE.includes(s(o, 'status'))).length;

// ---------- auth ----------
function start() {
  if (!tech) return drawAuth();
  draw(); load(); startTimer();
}
function redraw() { tech ? draw() : drawAuth(); }
function navBadge() {
  const b = $('.nav[data-arg=list]'); if (!b) return; const o = $('.cnt', b); if (o) o.remove();
  const n = undelivered(); if (n) b.insertAdjacentHTML('beforeend', `<b class="cnt">${n}</b>`);
}
function drawAuth() {
  const form = `<div style="text-align:center">${LOGO.replace('<img', '<img style="width:64px"')}</div><h2 style="text-align:center">${T('Technician login')}</h2>
    <div class="field"><label>${T('Email')}</label><input id="email" type="email" autocomplete="username"></div>
    <div class="field"><label>${T('Technician UUID')}</label><input id="uuid" type="password" data-enter="go" spellcheck="false" autocomplete="current-password"><span class="sub">${T('Use the UUID from your technician record.')}</span></div>
    <button class="btn pri full" id="go" data-act="login">${ic('login')} ${T('Log in')}</button>`;
  app().innerHTML = authShell(form, [['list-search', 'Search, filter and sort requests by date or priority'], ['user-check', 'Assign a request to yourself'], ['edit', 'Update status, price, payment and notes']]);
  const f = $('input'); if (f) f.focus();
}
ACT.login = el => {
  const e = val('email').trim(), u = val('uuid').trim();
  attempt(async () => {
    const r = await http('POST', '/rest/v1/rpc/technician_authenticate', { tech_email: e, tech_uuid: u });
    if (!r || typeof r !== 'object' || Array.isArray(r)) return toast('Wrong email or UUID', 'bad');
    tech = { email: e, uuid: u, name: r.full_name || '' }; store.set('tech', tech);
    announce = true; seen = null; S = { route: 'list', filter: 'All', sort: 0, term: '', sel: null }; draw(); load(); startTimer();
  }, el);
};
ACT.logout = () => { store.del('tech'); tech = null; all = []; seen = null; clearInterval(timer); drawAuth(); };
function startTimer() { clearInterval(timer); timer = setInterval(load, 15000); }

// ---------- data ----------
async function load() {
  if (!tech) return;
  try {
    const fresh = await http('POST', '/rest/v1/rpc/get_technician_service_requests', me());
    const ids = new Set(fresh.map(o => o.id));
    if (seen) { const news = fresh.filter(o => !seen.has(o.id)); if (news.length) { toast('New request received'); desktopNotify(tr('New request received'), news.map(o => s(o, 'ticket_number')).join(', ')); } }
    seen = ids; all = fresh;
    if (S.route === 'list') { drawList(); notice(undelivered()); }
    navBadge();
  } catch (e) { if (S.route === 'list' && !all.length) { const l = $('#list'); if (l) l.innerHTML = `<div class="empty">${ic('wifi-off')}<p>${esc(e.message)}</p></div>`; } }
}

// ---------- shell ----------
const TITLES = { list: 'Requests', bug: 'Bug reports', feedback: 'Feedback', menu: 'Menu' };
function go(r) { S.route = r; S.sel = r === 'list' ? S.sel : null; draw(); }
ACT.go = el => go(el.dataset.arg);
ACT.refresh = () => { if (!tech) return; announce = true; spinRefresh(S.route === 'list' ? load() : Promise.resolve(ROUTES[S.route]())); };
ACT.back = () => { S.sel = null; syncSel(); };
ACT.esc = () => { if (S.sel) ACT.back(); };
function draw() {
  const r = S.route, n = (id, icon, label, cnt) => ({ act: 'go', arg: id, icon, label, on: r === id, cnt });
  const nav = [n('list', 'list-details', 'Requests', undelivered() || ''), n('bug', 'bug', 'Bug reports'), n('feedback', 'message-2', 'Feedback'), n('menu', 'user-circle', 'Menu')];
  const foot = [{ act: 'update', icon: 'refresh', label: 'Check for updates' }, { act: 'share', icon: 'share-3', label: 'Share this app' }, { act: 'logout', icon: 'logout', label: 'Log out' }];
  const user = `<button class="me" data-act="go" data-arg="menu"><span class="ava">${ic('user')}</span><div><b>${esc(tech.name || tech.email)}</b><small>${esc(tech.email)}</small></div></button>`;
  app().innerHTML = shell({ nav, foot, user, title: TITLES[r], body: '', fill: r === 'list' });
  ROUTES[r]();
}
const setPage = h => { const p = $('#page'); if (p) p.innerHTML = h; };

// ---------- request list + detail ----------
const rank = o => PRIO.indexOf(s(o, 'priority'));
function matches(o) {
  const st = s(o, 'status'), ts = s(o, 'technician_status');
  switch (S.filter) {
    case 'All': return true;
    case 'Mine': return s(o, 'assigned_technician_name') === tech.name;
    case 'Blocked': return ts === 'Blocked';
    case 'In progress': return ['In Diagnosis', 'Waiting Parts', 'In Repair', 'Testing'].includes(st);
    default: return st === S.filter;
  }
}
function drawList() {
  const list = $('#list'); if (!list) return;
  let open = 0, urgent = 0, ready = 0;
  all.forEach(o => { const st = s(o, 'status'); if (DONE.includes(st)) return; open++; if (st === 'Ready') ready++; if (s(o, 'priority') === 'Urgent') urgent++; });
  $('#stats').innerHTML = [['folder-open', open, 'open', ''], ['alert-triangle', urgent, 'urgent', 'bad'], ['package', ready, 'ready', 'ok']].map(x => `<div class="card stat ${x[3]}">${ic(x[0])}<div><b>${x[1]}</b><span class="muted" style="text-transform:capitalize">${T(x[2])}</span></div></div>`).join('');
  let rows = all.filter(matches);
  if (S.sort === 1) rows = rows.slice().reverse(); if (S.sort === 2) rows = rows.slice().sort((a, b) => rank(b) - rank(a));
  const q = S.term;
  rows = rows.filter(o => !q || (s(o, 'ticket_number') + ' ' + s(o, 'client_email') + ' ' + s(o, 'client_phone') + ' ' + s(o, 'client_name')).toLowerCase().includes(q));
  list.innerHTML = rows.length ? rows.map(o => { const p = s(o, 'priority');
    return `<div class="card click req ${Number(o.id) === S.sel ? 'sel' : ''}" data-act="pick" data-arg="${o.id}"><div class="top2"><h4>${esc(s(o, 'ticket_number'))}</h4>${badge(s(o, 'status'))}</div>
      <div class="row" style="margin-top:8px"><span class="flag p-${esc(p)}">${ic('flag-filled')}</span><span class="sub">${T('Priority')}: ${T(p)}</span></div>
      <p style="margin-top:6px"><b>${esc(s(o, 'client_name'))}</b> <span class="muted">${esc(s(o, 'client_phone'))}</span></p><p class="muted">${esc(s(o, 'problem_description'))}</p><small>${esc(fdate(s(o, 'request_date')))}</small></div>`; }).join('')
    : `<div class="empty">${ic('inbox')}<p>${T('No requests match.')}</p></div>`;
}
function syncSel() {
  const sp = $('#split'); if (sp) sp.classList.toggle('has-sel', !!S.sel);
  $$('#list .req').forEach(c => c.classList.toggle('sel', Number(c.dataset.arg) === S.sel)); drawPane();
}
ACT.pick = el => { S.sel = Number(el.dataset.arg); syncSel(); };
document.addEventListener('input', e => { if (e.target.id === 'q') { S.term = e.target.value.toLowerCase().trim(); drawList(); } });
document.addEventListener('change', e => {
  const t = e.target.id;
  if (t === 'sort') { S.sort = Number(e.target.value); drawList(); }
  if (t === 'st' || t === 'ws') syncChecks();
  if (t === 'done' || t === 'given') checkClick(t);
});
ACT.filter = el => { S.filter = el.dataset.arg; $$('#chips .chip').forEach(c => c.classList.toggle('on', c === el)); drawList(); };
const cur = () => all.find(o => Number(o.id) === S.sel);
const sel = (id, label, items, cv) => `<div class="field"><label>${T(label)}</label><select id="${id}">${items.map(i => `<option value="${esc(i)}" ${i === cv ? 'selected' : ''}>${T(i || '-')}</option>`).join('')}</select></div>`;
function drawPane() {
  const pane = $('#pane'); if (!pane) return; const o = cur();
  if (!o) { pane.innerHTML = `<div class="empty placeholder">${ic('ticket')}<p>${T('Select a request')}</p></div>`; return; }
  const done = !!s(o, 'completed_at'), given = !!s(o, 'delivered_at'), who = s(o, 'assigned_technician_name'), p = s(o, 'priority');
  const copy = (t, msg) => t ? `<button class="ib sm" data-act="copy" data-text="${esc(t)}" data-msg="${msg}">${ic('copy')}</button>` : '';
  pane.innerHTML = `<div class="stack">
    <div class="card"><div class="row wrap"><button class="ib only-narrow" data-act="back">${ic('arrow-left')}</button><h2 class="mono" style="font-size:1.3rem">${esc(s(o, 'ticket_number'))}</h2>${badge(s(o, 'status'))}<span class="flag p-${esc(p)}" title="${esc(tr(p))}">${ic('flag-filled')}</span><span class="sub">${T(p)}</span></div>
      <div style="margin:24px 0 8px">${stepper(s(o, 'status'))}</div></div>
    <div class="card"><h3>${ic('user')} ${T('Client')}</h3><dl class="kv" style="grid-template-columns:80px 1fr"><dt>${T('Full name')}</dt><dd>${esc(s(o, 'client_name')) || '-'}</dd>
        <dt>${T('Email')}</dt><dd class="row">${esc(s(o, 'client_email')) || '-'} ${copy(s(o, 'client_email'), 'Copied')}</dd><dt>${T('Phone')}</dt><dd class="row">${esc(s(o, 'client_phone')) || '-'} ${copy(s(o, 'client_phone'), 'Copied')}</dd></dl></div>
    <div class="card"><h3>${ic('calendar')} ${T('Dates')}</h3>${timelineHtml(o)}</div>
    <div class="card"><h3>${ic('alert-circle')} ${T('Problem')}</h3><p class="pre">${esc(s(o, 'problem_description'))}</p></div>
    <div class="card"><h3>${ic('device-laptop')} ${T('Device and contact')}</h3>${s(o, 'customer_notes') ? notesHtml(s(o, 'customer_notes')) : `<p class="muted">${T('Not provided')}</p>`}</div>
    <div class="card"><h3>${ic('edit')} ${T('Update')}</h3>
      <div class="row wrap" style="margin-bottom:14px"><span>${T('Assigned')}: <b>${esc(who) || T('nobody')}</b></span><button class="btn sm sp" data-act="assign">${ic('user-check')} ${T('Assign to me')}</button></div>
      <div class="form">${sel('st', 'Status', ['New', 'In Diagnosis', 'Waiting Parts', 'In Repair', 'Testing', 'Ready', 'Delivered', 'Cancelled', 'No Show'], s(o, 'status'))}${sel('pr', 'Priority', PRIO, p)}
        ${sel('ws', 'Technician status', ['', 'Accepted', 'Working', 'Waiting Approval', 'Blocked', 'Completed'], s(o, 'technician_status'))}${sel('pm', 'Payment method', ['', 'Cash', 'Card', 'Flouci', 'PayPal', 'Bank Transfer', 'Other'], s(o, 'payment_method'))}
        <div class="field"><label>${T('Final price (TND)')}</label><input id="price" type="number" step="any" min="0" value="${esc(s(o, 'final_price_tnd'))}"></div>
        <div class="field"><label>${T('Paid (TND)')}</label><input id="paid" type="number" step="any" min="0" value="${esc(s(o, 'paid_tnd'))}"></div>
        <div class="field full"><label>${T('Technician notes (sent to customer)')}</label><textarea id="notes">${esc(s(o, 'technician_notes'))}</textarea></div>
        <label class="check"><input type="checkbox" id="done" ${done ? 'checked disabled' : ''}><span>${T('Completed')}</span></label>
        <label class="check"><input type="checkbox" id="given" ${given ? 'checked disabled' : ''}><span>${T('Delivered')}</span></label></div>
      <div class="row" style="margin-top:16px"><button class="btn pri" id="saveBtn" data-act="save">${ic('device-floppy')} ${T('Save')}</button></div></div></div>`;
}
const setSel = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
function syncChecks() {
  const st = val('st'), ws = val('ws'), sent = st === 'Delivered', ready = sent || st === 'Ready' || ws === 'Completed', g = $('#given'), d = $('#done');
  if (g && !g.disabled) g.checked = sent; if (d && !d.disabled) d.checked = ready;
}
function checkClick(id) {
  const d = $('#done'), g = $('#given');
  if (id === 'done') { if (d.checked) { setSel('ws', 'Completed'); if (val('st') !== 'Delivered') setSel('st', 'Ready'); } else { if (!g.disabled) g.checked = false; setSel('ws', 'Working'); setSel('st', 'In Repair'); } }
  else { if (g.checked) { d.checked = true; setSel('st', 'Delivered'); setSel('ws', 'Completed'); } else setSel('st', 'Ready'); }
  syncChecks();
}
ACT.assign = el => { const o = cur(); if (!o) return;
  attempt(() => http('POST', '/rest/v1/rpc/technician_assign_to_me', { ...me(), p_request_id: Number(o.id) }).then(() => { toast('Assigned to you'); o.assigned_technician_name = tech.name; drawPane(); drawList(); }), el); };
ACT.save = el => { const o = cur(); if (!o) return;
  attempt(async () => {
    const p = { ...me(), p_request_id: Number(o.id), p_status: val('st'), p_priority: val('pr'), p_technician_status: val('ws'), p_payment_method: val('pm'), p_technician_notes: val('notes') };
    if (val('price') !== '') p.p_final_price_tnd = parseFloat(val('price')); if (val('paid') !== '') p.p_paid_tnd = parseFloat(val('paid'));
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z'), d = $('#done'), g = $('#given');
    if (d.checked && !d.disabled) p.p_completed_at = now; if (g.checked && !g.disabled) p.p_delivered_at = now;
    const r = await http('POST', '/rest/v1/rpc/technician_update_request', p);
    if (r && r.ok) { toast('Saved'); await load(); drawPane(); } else toast('Not saved', 'bad');
  }, el); };

// ---------- routes ----------
const ROUTES = {
  list() {
    setPage(`<div class="grid g3" id="stats"></div>
      <div class="row wrap"><div class="search">${ic('search')}<input id="q" placeholder="${esc(tr('Search ticket, email or phone'))}" value="${esc(S.term)}"></div>
        <select id="sort" style="width:auto">${['Sort: Newest first', 'Sort: Oldest first', 'Sort: Priority'].map((x, i) => `<option value="${i}" ${S.sort === i ? 'selected' : ''}>${T(x)}</option>`).join('')}</select></div>
      <div class="chips" id="chips">${FILTERS.map(f => `<button class="chip ${S.filter === f ? 'on' : ''}" data-act="filter" data-arg="${f}">${T(f)}</button>`).join('')}</div>
      <div class="split ${S.sel ? 'has-sel' : ''}" id="split"><div class="list" id="list"><div class="skel"></div><div class="skel"></div></div><div class="pane" id="pane"></div></div>`);
    drawList(); drawPane(); load();
  },
  bug() { return reports('bug'); }, feedback() { return reports('feedback'); },
  menu() {
    setPage(`<div class="card row" style="gap:18px"><span class="ava" style="width:72px;height:72px;font-size:34px">${ic('user')}</span><div class="grow"><h2>${esc(tech.name)}</h2><p class="muted">${esc(tech.email)}</p></div><button class="btn bad" data-act="logout">${ic('logout')} ${T('Log out')}</button></div>
      <div class="grid g2"><div class="card"><h3>${ic('world')} ${T('Language')}</h3><div class="chips">${LANGS.map((n, i) => `<button class="chip ${LANG === i ? 'on' : ''}" data-act="setlang" data-arg="${i}">${n}</button>`).join('')}</div></div>
        <div class="card"><h3>${ic('palette')} ${T('Theme')}</h3><div class="chips"><button class="chip ${LIGHT ? '' : 'on'}" data-act="settheme" data-arg="0">${ic('moon')} ${T('Dark')}</button><button class="chip ${LIGHT ? 'on' : ''}" data-act="settheme" data-arg="1">${ic('sun')} ${T('Bright')}</button></div></div>
        <div class="card"><h3>${ic('bell')} ${T('Notifications')}</h3><label class="switch"><span>${T('Desktop notifications for new requests')}</span><input type="checkbox" data-act="notif" ${store.get('notif', true) ? 'checked' : ''}></label></div>
        <div class="card"><h3>${ic('info-circle')} ${T('About')}</h3><p>DH Technicians ${esc(DESKTOP.version)}</p><p class="muted">${T('Developer')}: Abderrahmen Benali</p>
          <div class="row wrap" style="margin-top:14px"><button class="btn" data-act="update">${ic('refresh')} ${T('Check for updates')}</button><button class="btn" data-act="share">${ic('share-3')} ${T('Share this app')}</button></div></div></div>`);
  },
};
function reports(kind) {
  const my = ++rtoken;
  setPage(`<div class="skel"></div><div class="skel"></div>`);
  return http('POST', '/rest/v1/rpc/get_bug_reports', me()).then(a => {
    if (my !== rtoken) return; const rows = a.filter(o => s(o, 'kind') === kind);
    setPage(rows.length ? `<div class="grid ga">${rows.map(o => `<div class="card"><div class="row"><span class="badge b-new">${esc(fdate(s(o, 'created_at')))}</span></div><p style="margin:10px 0 4px"><b>${esc(s(o, 'email'))}</b></p><p class="sub">${esc(s(o, 'device'))}</p><p class="pre" style="margin-top:12px">${esc(s(o, 'message'))}</p></div>`).join('')}</div>`
      : `<div class="empty">${ic(kind === 'bug' ? 'bug-off' : 'message-off')}<p>${T('No requests match.')}</p></div>`);
  }).catch(e => { if (my === rtoken) setPage(`<div class="empty">${ic('wifi-off')}<p>${esc(e.message)}</p></div>`); });
}
ACT.setlang = el => setLang(Number(el.dataset.arg));
ACT.settheme = el => { LIGHT = el.dataset.arg === '1'; store.set('light', LIGHT); applyUi(); redraw(); };
ACT.notif = el => { store.set('notif', el.checked); if (el.checked) desktopNotify('DH Technicians', tr('Desktop notifications for new requests')); };
