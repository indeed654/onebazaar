// Saved searches, notifications, verification requests and comparison
const U = require('./ui');
const Q = require('./query');
const { SPECS, TYPES, cat } = require('./data');
const { esc, csrf, empty } = U;
const { get, post, all, one, run, redirect, fail, page, auth, str, head } = require('./kit');

post('/searches', auth(c => {
  const f = Q.readFilters(new URLSearchParams(str(c,'query',600)));
  const clean = new URLSearchParams(Object.entries(f).filter(([k,v])=>v && !['sort','days'].includes(k))).toString();
  if (!clean) return redirect(c.back, 'Choose a keyword or filter first.');
  if (one('SELECT COUNT(*) n FROM saved_searches WHERE user_id=?', c.user.id).n >= 20) return redirect('/dashboard#searches', 'You can keep 20 searches. Remove one first.');
  const name = [f.q, f.category && cat(f.category)?.name, f.type && Object.hasOwn(TYPES,f.type) && TYPES[f.type], f.city && 'in '+f.city, f.max && 'under ₹'+f.max].filter(Boolean).join(' ') || 'Filtered search';
  run('INSERT OR IGNORE INTO saved_searches(user_id,name,query) VALUES(?,?,?)', c.user.id, name.slice(0,80), clean);
  return redirect(c.back, 'Search saved. We will notify you about new matches.');
}));
post('/searches/:id/delete', auth(c => { run('DELETE FROM saved_searches WHERE id=? AND user_id=?', +c.params.id, c.user.id); return redirect('/dashboard#searches','Removed.'); }));

get('/notifications', auth(c => {
  const rows = all('SELECT * FROM notices WHERE user_id=? ORDER BY id DESC LIMIT 60', c.user.id);
  run('UPDATE notices SET seen=1 WHERE user_id=?', c.user.id);
  c.unread = 0;
  return page(c, { title:'Notifications', noindex:true, body:head('Notifications') + `<div class="wrap narrow sec">${rows.length
    ? rows.map(n=>`<a class="notice-row${n.seen?'':' new'}" href="${esc(n.href)}"><span>${esc(n.text)}</span><small>${U.date(n.created)}</small></a>`).join('')
    : empty('Nothing yet','Messages, reviews and saved search matches appear here.','/search','Browse listings','bell')}</div>` });
}));

post('/verification', auth(c => {
  const details = str(c,'details',800);
  if (c.user.verified || one("SELECT 1 x FROM verify_requests WHERE user_id=? AND status='pending'", c.user.id)) return redirect('/dashboard#verify');
  if (details.length < 20) return redirect('/dashboard#verify','Add a little more detail.');
  run('INSERT INTO verify_requests(user_id,details) VALUES(?,?)', c.user.id, details);
  return redirect('/dashboard#verify','Request sent.');
}));

get('/compare', c => {
  const ids = [...new Set((c.url.searchParams.get('ids')||'').split(',').map(Number).filter(n=>Number.isSafeInteger(n)&&n>0))].slice(0,4);
  const rows = ids.length ? Q.query({ where:[`l.id IN (${ids.map(()=>'?')})`], args:ids }) : [];
  const specs = rows.map(l=>JSON.parse(l.specs||'{}'));
  const keys = new Map(rows.flatMap(l=>(SPECS[l.category]||[]).map(s=>[s.k,s.label])));
  const line = (label, values) => `<tr><th scope="row">${label}</th>${values.map(v=>`<td>${v||'<span class="muted">Not stated</span>'}</td>`).join('')}</tr>`;
  return page(c, { title:'Compare listings', noindex:true, body:head('Compare','Up to four listings side by side.') + `<div class="wrap sec" data-compare-page="${rows.map(l=>l.id).join(',')}">${rows.length
    ? `<div class="tablewrap" tabindex="0"><table class="compare"><thead><tr><th></th>${rows.map(l=>{ const img = JSON.parse(l.images)[0]; return `<th scope="col">${img?`<img src="/uploads/${esc(img)}" alt="">`:U.art(l.category)}<a href="/listing/${l.id}">${esc(l.title)}</a></th>`; }).join('')}</tr></thead><tbody>
      ${line('Price', rows.map(U.price))}${line('Category', rows.map(l=>esc(cat(l.category).name)))}${line('Location', rows.map(l=>esc([l.locality,l.city].filter(Boolean).join(', '))))}
      ${[...keys].map(([k,label])=>line(label, specs.map(s=>esc(s[k]||'')))).join('')}${line('Seller', rows.map(U.sellerName))}${line('Verified', rows.map(l=>l.verified?'Yes':'No'))}${line('Posted', rows.map(l=>U.date(l.created)))}</tbody></table></div>
      <p><button type="button" class="btn ghost" data-compare-clear>Clear comparison</button></p>`
    : empty('Nothing to compare yet','Choose “Compare” on two or more listings.','/search','Browse listings','columns-2')}</div>` });
});
