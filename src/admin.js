const crypto = require('node:crypto');
const U = require('./ui');
const Q = require('./query');
const photos = require('./photos');
const mail = require('./mail');
const { CATEGORIES, REASONS } = require('./data');
const { setting, setSetting } = require('./db');
const { esc, csrf, field, area } = U;
const { get, post, all, one, run, notify, redirect, fail, page, admin, str, head, sniff, issueToken } = require('./kit');

const TABS = [['overview','Overview'],['reports','Reports'],['listings','Listings'],['users','Users'],['verification','Verification'],['reviews','Reviews'],['categories','Categories'],['home','Homepage'],['messages','Messages']];
const button = (c, action, label, cls='ghost', extra='', confirm='') => `<form method="post" action="${action}"${confirm?` data-confirm="${confirm}"`:''}>${csrf(c)}${extra}<button class="btn ${cls}">${label}</button></form>`;
const list = (rows, html, none) => rows.length ? rows.map(html).join('') : `<p class="muted">${none}</p>`;
const search = (tab, q, label) => `<form class="adminsearch" action="/admin"><input type="hidden" name="tab" value="${tab}"><input type="search" name="q" value="${esc(q)}" placeholder="${label}" aria-label="${label}"><button class="btn ghost">Search</button></form>`;

const views = {
  overview() {
    const n = sql => one(sql).n;
    const stats = [['Users',n('SELECT COUNT(*) n FROM users')],['New users, 7 days',n("SELECT COUNT(*) n FROM users WHERE created>datetime('now','-7 days')")],
      ['Live listings',Q.count()],['Pending review',n("SELECT COUNT(*) n FROM listings WHERE status='held'")],['Open reports',n("SELECT COUNT(*) n FROM reports WHERE status='open'")],
      ['Verification requests',n("SELECT COUNT(*) n FROM verify_requests WHERE status='pending'")],['Enquiries, 7 days',n("SELECT COUNT(*) n FROM inquiries WHERE created>datetime('now','-7 days')")],
      ['Reviews',n('SELECT COUNT(*) n FROM reviews')],['Listing views',n('SELECT COALESCE(SUM(views),0) n FROM listings')]];
    const top = all(`SELECT l.category, COUNT(*) n FROM listings l JOIN users u ON u.id=l.user_id WHERE ${Q.LIVE} GROUP BY l.category ORDER BY n DESC LIMIT 6`);
    return `<div class="stats">${stats.map(([l,v])=>`<div><b>${v}</b><span>${l}</span></div>`).join('')}</div><h2>Live listings by category</h2>${list(top, t=>`<div class="row"><a href="/category/${esc(t.category)}">${esc(CATEGORIES.find(x=>x.slug===t.category)?.name||t.category)}</a><b>${t.n}</b></div>`, 'No live listings yet.')}
      <p class="muted">Email sending: ${mail.ready()?'configured':'not configured (password reset and email confirmation are off)'}.</p>`;
  },
  reports(c) {
    const held = all("SELECT l.*, u.name FROM listings l JOIN users u ON u.id=l.user_id WHERE l.status='held' ORDER BY l.id DESC");
    const open = all("SELECT r.*, l.title, l.status listing_status, u.name FROM reports r JOIN listings l ON l.id=r.listing_id JOIN users u ON u.id=r.user_id WHERE r.status='open' ORDER BY r.id DESC LIMIT 200");
    return `<h2>Pending review</h2>${list(held, l=>`<div class="row"><div><a href="/listing/${l.id}">${esc(l.title)}</a><small>${esc(l.name)}. ${esc(l.description.slice(0,140))}</small></div><div class="rowact">${button(c,`/admin/moderate/${l.id}`,'Approve','','<input type="hidden" name="action" value="approve">')}${button(c,`/admin/moderate/${l.id}`,'Remove','ghost danger','<input type="hidden" name="action" value="remove">','Remove this listing?')}</div></div>`, 'Nothing waiting.')}
      <h2>Open reports</h2>${list(open, r=>`<div class="row"><div><a href="/listing/${r.listing_id}">${esc(r.title)}</a><small>${REASONS[r.reason]||esc(r.reason)}, by ${esc(r.name)}. ${esc(r.details)}</small></div><div class="rowact">${button(c,`/admin/moderate/${r.listing_id}`,'Keep listing','','<input type="hidden" name="action" value="approve">')}${button(c,`/admin/moderate/${r.listing_id}`,'Hold','ghost','<input type="hidden" name="action" value="hold">')}${button(c,`/admin/moderate/${r.listing_id}`,'Remove','ghost danger','<input type="hidden" name="action" value="remove">','Remove this listing?')}</div></div>`, 'No open reports.')}`;
  },
  listings(c, q) {
    const rows = all("SELECT l.id,l.title,l.featured,l.status,l.city,u.name FROM listings l JOIN users u ON u.id=l.user_id WHERE instr(lower(l.title||' '||u.name||' '||l.city),?)>0 ORDER BY l.id DESC LIMIT 100", q.toLowerCase());
    const all_ = q ? rows : all('SELECT l.id,l.title,l.featured,l.status,l.city,u.name FROM listings l JOIN users u ON u.id=l.user_id ORDER BY l.id DESC LIMIT 100');
    return search('listings', q, 'Search title, seller or city') + list(all_, l=>`<div class="row"><div><a href="/listing/${l.id}">${esc(l.title)}</a><small>${esc(l.name)}, ${esc(l.city)}. ${l.status==='held'?'pending':esc(l.status)}</small></div><div class="rowact">${button(c,`/admin/feature/${l.id}`, l.featured?'Remove featured':'Add featured')}<a class="btn ghost" href="/listing/${l.id}/edit">Edit</a>${button(c,`/listing/${l.id}/delete`,'Delete','ghost danger','','Delete this listing?')}</div></div>`, 'No listings found.');
  },
  users(c, q) {
    const rows = q ? all("SELECT * FROM users WHERE instr(lower(name||' '||email),?)>0 ORDER BY id DESC LIMIT 100", q.toLowerCase()) : all('SELECT * FROM users ORDER BY id DESC LIMIT 100');
    return search('users', q, 'Search name or email') + list(rows, u=>`<div class="row"><div><a href="/seller/${u.id}"><b>${esc(u.name)}</b></a><small>${esc(u.email)}${u.email_verified?' (confirmed)':''}. ${u.is_admin?'Administrator. ':''}${u.suspended?'Suspended.':''}</small></div><div class="rowact">${button(c,`/admin/verify/${u.id}`, u.verified?'Remove verified badge':'Add verified badge')}${button(c,`/admin/reset-link/${u.id}`,'Reset link')}${u.id===c.user.id||u.is_admin?'':button(c,`/admin/suspend/${u.id}`, u.suspended?'Restore':'Suspend','ghost danger','',u.suspended?'':'Suspend this account and hide its listings?')}</div></div>`, 'No users found.');
  },
  verification(c) {
    const rows = all("SELECT v.*, u.name, u.business, u.email FROM verify_requests v JOIN users u ON u.id=v.user_id WHERE v.status='pending' ORDER BY v.id");
    return list(rows, v=>`<div class="box"><b>${esc(v.business||v.name)}</b> <small>${esc(v.email)}</small><p class="desc">${esc(v.details)}</p><form method="post" action="/admin/verification/${v.id}">${csrf(c)}${field('Note to the seller (optional)','note',{attrs:'maxlength="200"'})}<div class="rowact"><button class="btn" name="decision" value="approved">Approve</button><button class="btn ghost danger" name="decision" value="rejected">Reject</button></div></form></div>`, 'No requests waiting.');
  },
  reviews(c) {
    const rows = all('SELECT r.*, l.title, u.name FROM reviews r JOIN listings l ON l.id=r.listing_id JOIN users u ON u.id=r.user_id ORDER BY r.id DESC LIMIT 100');
    return list(rows, r=>`<div class="row"><div><b>${esc(r.name)}</b> ${r.rating}/5 on <a href="/listing/${r.listing_id}">${esc(r.title)}</a><small>${r.hidden?'Hidden. ':''}${esc(r.body)}</small></div>${button(c,`/admin/review/${r.id}`, r.hidden?'Show':'Hide')}</div>`, 'No reviews yet.');
  },
  categories(c) {
    const hidden = Q.hiddenCategories();
    return `<p class="muted">Hidden categories disappear from menus and the posting form. Existing listings stay.</p>` + CATEGORIES.map(k=>`<form method="post" action="/admin/category/${k.slug}" class="row">${csrf(c)}<b>${esc(k.name)}</b><input name="intro" value="${esc(setting('intro:'+k.slug))}" maxlength="200" placeholder="Intro text for the category page" aria-label="Intro for ${esc(k.name)}"><label class="check"><input type="checkbox" name="hidden" value="1"${hidden.has(k.slug)?' checked':''}> Hidden</label><button class="btn ghost">Save</button></form>`).join('');
  },
  home(c) {
    return `<h2>Homepage text</h2><form method="post" action="/admin/home" class="box">${csrf(c)}${field('Headline (leave empty for the default)','home_headline',{value:setting('home_headline'),attrs:'maxlength="80"'})}${field('Supporting text','home_subtitle',{value:setting('home_subtitle'),attrs:'maxlength="200"'})}${field('Announcement banner','home_announcement',{value:setting('home_announcement'),attrs:'maxlength="140"'})}<button class="btn">Save</button></form>
    <h2>Homepage photos</h2><p class="muted">Use only photos you took or have the right to use. JPG, PNG or WebP, up to 4 MB.</p><div class="slots">${Object.entries(photos.SLOTS).map(([k,[label,brief]])=>`<div class="box"><h3>${label}</h3><p class="muted">${brief}</p>${photos.current(k)?`<img src="/uploads/${esc(photos.current(k))}" alt="" loading="lazy">`:`<img src="/art/${k}.svg" alt="" loading="lazy">`}
      <form method="post" action="/admin/photo/${k}" enctype="multipart/form-data">${csrf(c)}<input type="file" name="photos" accept="image/jpeg,image/png,image/webp" aria-label="Photo for ${label}" required><button class="btn">Upload photo</button></form>
      ${photos.current(k)?button(c,`/admin/photo/${k}/remove`,'Remove','ghost danger'):''}</div>`).join('')}</div>`;
  },
  messages() {
    return list(all('SELECT * FROM contacts ORDER BY id DESC LIMIT 100'), m=>`<div class="box"><b>${esc(m.name)}</b> <a href="mailto:${esc(m.email)}">${esc(m.email)}</a> <small>${U.date(m.created)}</small><p>${esc(m.message)}</p></div>`, 'No messages yet.');
  },
};
const shell = (c, tab, inner) => page(c, { title:'Admin', noindex:true, body:head('Admin') + `<div class="wrap sec"><nav class="tabs">${TABS.map(([k,l])=>`<a href="/admin?tab=${k}"${k===tab?' aria-current="page"':''}>${l}</a>`).join('')}</nav>${inner}</div>` });
get('/admin', admin(c => {
  const t = c.url.searchParams.get('tab')||'overview', tab = Object.hasOwn(views,t)?t:'overview';
  return shell(c, tab, views[tab](c, (c.url.searchParams.get('q')||'').slice(0,60)));
}));
const act = (route, h) => post(route, admin(h));
act('/admin/moderate/:id', c => {
  const l = one('SELECT * FROM listings WHERE id=?', +c.params.id), action = str(c,'action'); if (!l || !['approve','hold','remove'].includes(action)) return fail(404);
  const status = { approve: l.status==='held'?'active':l.status, hold:'held', remove:'removed' }[action];
  run('UPDATE listings SET status=? WHERE id=?', status, l.id);
  run(`UPDATE reports SET status=? WHERE listing_id=? AND status='open'`, action==='approve'?'dismissed':'actioned', l.id);
  if (action!=='approve' || l.status==='held') {
    notify(l.user_id, `“${l.title}” ${action==='approve'?'was approved and is live':action==='hold'?'is on hold for review':'was removed by a moderator'}`, `/listing/${l.id}`);
    if (action==='approve') Q.alertSavedSearches(l.id);
  }
  return redirect('/admin?tab=reports','Updated.');
});
act('/admin/verification/:id', c => {
  const v = one("SELECT * FROM verify_requests WHERE id=? AND status='pending'", +c.params.id), d = str(c,'decision'); if (!v || !['approved','rejected'].includes(d)) return fail(404);
  run('UPDATE verify_requests SET status=?, note=? WHERE id=?', d, str(c,'note',200), v.id);
  if (d==='approved') run('UPDATE users SET verified=1 WHERE id=?', v.user_id);
  notify(v.user_id, d==='approved'?'Your account is now verified':'Your verification request was not approved', '/dashboard#verify');
  return redirect('/admin?tab=verification','Updated.');
});
act('/admin/verify/:id', c => { run('UPDATE users SET verified=1-verified WHERE id=?', +c.params.id); return redirect('/admin?tab=users','Updated.'); });
act('/admin/suspend/:id', c => {
  const u = one('SELECT * FROM users WHERE id=?', +c.params.id); if (!u || u.is_admin) return fail(404);
  run('UPDATE users SET suspended=1-suspended WHERE id=?', u.id); run('DELETE FROM sessions WHERE user_id=?', u.id); run('DELETE FROM tokens WHERE user_id=?', u.id);
  return redirect('/admin?tab=users','Updated.');
});
// Lets support reset a password even without email. Send the link only to the account's own email address.
act('/admin/reset-link/:id', c => {
  const u = one('SELECT * FROM users WHERE id=?', +c.params.id); if (!u) return fail(404);
  const link = `${c.origin}/reset?token=${issueToken(u.id,'reset',1)}`;
  return shell(c, 'users', `<div class="box"><h2>Reset link for ${esc(u.name)}</h2><p>Send it only to ${esc(u.email)}. It works once, for one hour, and is shown only now.</p><input readonly value="${esc(link)}" class="linkbox" aria-label="Reset link"></div>`);
});
act('/admin/review/:id', c => { run('UPDATE reviews SET hidden=1-hidden WHERE id=?', +c.params.id); return redirect('/admin?tab=reviews','Updated.'); });
act('/admin/feature/:id', c => { run('UPDATE listings SET featured=1-featured WHERE id=?', +c.params.id); return redirect('/admin?tab=listings','Updated.'); });
act('/admin/category/:slug', c => {
  const slug = c.params.slug; if (!CATEGORIES.some(k=>k.slug===slug)) return fail(404);
  const hidden = Q.hiddenCategories(); str(c,'hidden') ? hidden.add(slug) : hidden.delete(slug);
  setSetting('hidden_categories', [...hidden].join(',')); setSetting('intro:'+slug, str(c,'intro',200));
  return redirect('/admin?tab=categories','Category saved.');
});
act('/admin/home', c => { for (const k of ['home_headline','home_subtitle','home_announcement']) setSetting(k, str(c,k,200)); return redirect('/admin?tab=home','Homepage updated.'); });
act('/admin/photo/:slot', async c => {
  const slot = c.params.slot, f = c.form.get('photos'); if (!Object.hasOwn(photos.SLOTS, slot)) return fail(404);
  const buf = f && typeof f!=='string' ? Buffer.from(await f.arrayBuffer()) : Buffer.alloc(0), ext = sniff(buf);
  if (!ext || buf.length>4*1024*1024) return redirect('/admin?tab=home','Choose a JPG, PNG or WebP under 4 MB.');
  photos.save(slot, crypto.randomUUID()+'.'+ext, buf);
  return redirect('/admin?tab=home','Photo updated.');
});
act('/admin/photo/:slot/remove', c => { if (!Object.hasOwn(photos.SLOTS, c.params.slot)) return fail(404); photos.remove(c.params.slot); return redirect('/admin?tab=home','Photo removed.'); });
