const crypto = require('node:crypto');
const U = require('./ui');
const Q = require('./query');
const mail = require('./mail');
const { esc, icon, csrf, field, area, cityOpts, grid, empty } = U;
const { CITIES, CONTACT } = require('./data');
const { get, post, all, one, run, redirect, fail, page, auth, str, head, issueToken, findToken } = require('./kit');

const contactCards = () => `<div class="c-cards">${[
  [CONTACT.mail,'mail','Email us',CONTACT.email,''],
  [CONTACT.tel,'phone','Call us',CONTACT.phone,''],
  [CONTACT.whatsapp,'message-circle','Chat on WhatsApp',CONTACT.phone,' target="_blank" rel="noopener"'],
].map(([h,i,t,v,x])=>`<a href="${h}"${x}>${icon(i)}<b>${t}</b><span>${v}</span></a>`).join('')}</div>`;

const hash = (p, salt=crypto.randomBytes(16).toString('hex')) => salt+':'+crypto.scryptSync(p, salt, 64).toString('hex');
const verify = (p, h) => crypto.timingSafeEqual(Buffer.from(hash(p, h.split(':')[0])), Buffer.from(h));
const DUMMY = hash('no such account'); // same work for unknown emails, so timing reveals nothing
const safeNext = n => /^\/(?![\/\\])[\w\-\/?=&%.#]*$/.test(n||'') ? n : '/dashboard';
const password = (c, k='password') => String(c.form.get(k)||'').slice(0,201);
const okPassword = p => p.length>=8 && p.length<=200;
const failures = new Map();
setInterval(() => failures.clear(), 15*60*1000).unref();

const sendMail = (to, subject, text) => mail.send(to, subject, text).catch(e => console.error('Email not sent:', e.message));
function sendVerification(user) {
  if (!mail.ready()) return false;
  const t = issueToken(user.id, 'verify', 24);
  sendMail(user.email, 'Confirm your OneBazaar email', `Hi ${user.name},\n\nConfirm your email:\n${process.env.SITE_URL}/verify-email?token=${t}\n\nThe link works for 24 hours.`);
  return true;
}
const authShell = (title, inner, error) => `<div class="auth"><div class="box"><h1>${title}</h1>${error?`<p class="error" role="alert">${error}</p>`:''}${inner}</div></div>`;

const authPage = (c, mode, error, v={}) => {
  const reg = mode==='register', next = safeNext(c.url.searchParams.get('next'));
  return page(c, { title:reg?'Create account':'Log in', noindex:true, body:authShell(reg?'Create your account':'Welcome back', `
  <form method="post" action="/${mode}?next=${encodeURIComponent(next)}">${csrf(c)}
  ${reg?field('Full name','name',{value:v.name,req:true,attrs:'autocomplete="name" maxlength="60"'}):''}
  ${field('Email','email',{type:'email',value:v.email,req:true,attrs:'autocomplete="email"'})}
  ${reg?field('Phone (optional)','phone',{type:'tel',value:v.phone,attrs:'autocomplete="tel"'}):''}
  ${field('Password','password',{type:'password',req:true,hint:reg?'At least 8 characters.':'',attrs:`minlength="8" autocomplete="${reg?'new':'current'}-password"`})}
  ${reg?'<input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">':''}
  <button class="btn accent">${reg?'Create account':'Log in'}</button></form>
  <p>${reg?`Already registered? <a href="/login?next=${encodeURIComponent(next)}">Log in</a>`:`New here? <a href="/register?next=${encodeURIComponent(next)}">Create an account</a><br><a href="/forgot">Forgot your password?</a>`}</p>`, error) }, error?400:200);
};
get('/login', c => authPage(c,'login'));
get('/register', c => authPage(c,'register'));
post('/register', c => {
  const v = { name:str(c,'name',60), email:str(c,'email',120).toLowerCase(), phone:str(c,'phone',20) }, p = password(c);
  if (str(c,'website')) return redirect('/'); // honeypot
  if (!v.name || !/^[^\s<>,;]+@[^\s<>,;]+\.[^\s<>,;]+$/.test(v.email) || !okPassword(p)) return authPage(c,'register','Enter your name, a valid email and a password of 8 or more characters.',v);
  if (one('SELECT 1 x FROM users WHERE email=?', v.email)) return authPage(c,'register','That email already has an account. Log in or reset your password.',v);
  const id = Number(run('INSERT INTO users(name,email,phone,pass) VALUES(?,?,?,?)', v.name, v.email, v.phone, hash(p)).lastInsertRowid);
  c.login(id);
  const sent = sendVerification({ id, ...v });
  return redirect(safeNext(c.url.searchParams.get('next')), sent?'Account created. Check your email to confirm it.':'Account created.');
});
post('/login', c => {
  const email = str(c,'email',120).toLowerCase(), u = one('SELECT * FROM users WHERE email=?', email);
  if ((failures.get(email)||0) >= 8) return authPage(c,'login','Too many wrong passwords for this email. Wait 15 minutes or reset your password.',{email});
  if (!verify(password(c), u?.pass || DUMMY) || !u) { failures.set(email, (failures.get(email)||0)+1); return authPage(c,'login','Email or password is incorrect.',{email}); }
  if (u.suspended) return authPage(c,'login',`This account is suspended. Write to ${CONTACT.email} if you think this is a mistake.`,{email});
  failures.delete(email);
  c.login(u.id);
  return redirect(safeNext(c.url.searchParams.get('next')), 'Logged in.');
});
post('/logout', c => { c.logout(); return redirect('/', 'Logged out.'); });

// ---------- password reset and email confirmation ----------
get('/forgot', c => page(c, { title:'Reset password', noindex:true, body:authShell('Reset your password', mail.ready()
  ? `<p>Enter your account email and we will send a reset link.</p><form method="post" action="/forgot">${csrf(c)}${field('Email','email',{type:'email',req:true})}<button class="btn accent">Send reset link</button></form>`
  : `<p>Reset emails are not set up yet. Write to <a href="${CONTACT.mail}">${CONTACT.email}</a> from your account email and we will send you a link.</p><a class="btn" href="/contact">Contact support</a>`) }));
post('/forgot', c => {
  if (!mail.ready()) return redirect('/forgot');
  const u = one('SELECT * FROM users WHERE email=? AND suspended=0', str(c,'email',120).toLowerCase());
  // At most one email every few minutes per account
  if (u && !one("SELECT 1 x FROM tokens WHERE user_id=? AND kind='reset' AND expires>?", u.id, Date.now()+55*6e4)) {
    const t = issueToken(u.id, 'reset', 1);
    sendMail(u.email, 'Reset your OneBazaar password', `Hi ${u.name},\n\nSet a new password:\n${process.env.SITE_URL}/reset?token=${t}\n\nThe link works once, for one hour. If you did not ask for this, ignore this email.`);
  }
  return redirect('/login', 'If that email has an account, a reset link is on its way.');
});
const resetPage = (c, token, error) => page(c, { title:'Set a new password', noindex:true, body:authShell('Set a new password', findToken(token,'reset')
  ? `<form method="post" action="/reset">${csrf(c)}<input type="hidden" name="token" value="${esc(token)}">${field('New password','password',{type:'password',req:true,hint:'At least 8 characters.',attrs:'minlength="8" autocomplete="new-password"'})}<button class="btn accent">Save password</button></form>`
  : `<p>This link has expired or was already used.</p><a class="btn" href="/forgot">Get a new link</a>`, error) }, error||!findToken(token,'reset')?400:200);
get('/reset', c => resetPage(c, c.url.searchParams.get('token')||''));
post('/reset', c => {
  const token = str(c,'token',100), t = findToken(token,'reset'), p = password(c);
  if (!t) return resetPage(c, token);
  if (!okPassword(p)) return resetPage(c, token, 'Use 8 or more characters.');
  run('UPDATE users SET pass=?, email_verified=CASE WHEN ? THEN 1 ELSE email_verified END WHERE id=?', hash(p), mail.ready()?1:0, t.user_id);
  run('DELETE FROM tokens WHERE user_id=?', t.user_id);
  run('DELETE FROM sessions WHERE user_id=?', t.user_id);
  return redirect('/login', 'Password changed. Log in with the new one.');
});
get('/verify-email', c => {
  const t = findToken(c.url.searchParams.get('token')||'', 'verify');
  if (t) { run('UPDATE users SET email_verified=1 WHERE id=?', t.user_id); run("DELETE FROM tokens WHERE user_id=? AND kind='verify'", t.user_id); }
  return page(c, { title:'Email confirmation', noindex:true, body:authShell(t?'Email confirmed':'Link expired', t?'<a class="btn" href="/dashboard">Go to dashboard</a>':'<p>Log in and ask for a new link from Account settings.</p><a class="btn" href="/account">Account settings</a>') });
});
post('/verify-email/send', auth(c => redirect('/account', c.user.email_verified?'Your email is already confirmed.':sendVerification(c.user)?'Confirmation email sent.':'Email is not set up on this site yet.')));

// ---------- account settings ----------
get('/account', auth(c => {
  const u = c.user;
  return page(c, { title:'Account settings', noindex:true, body:head('Account settings', esc(u.email)) + `<div class="wrap narrow sec">
  <h2 id="profile">Profile</h2><form method="post" action="/profile" class="box">${csrf(c)}${field('Name','name',{value:u.name,req:true})}${field('Business name (optional)','business',{value:u.business})}${field('Phone','phone',{value:u.phone,type:'tel'})}<label class="field"><span>City</span><select name="city">${cityOpts(u.city,'Choose')}</select></label>${area('About you or your business','about',{value:u.about,attrs:'maxlength="600"'})}<button class="btn">Save profile</button></form>
  <p><a href="/seller/${u.id}">View your public profile</a></p>
  <h2>Email</h2><div class="box">${u.email_verified?`<p>${icon('check')} Your email is confirmed.</p>`:mail.ready()?`<p>Your email is not confirmed.</p><form method="post" action="/verify-email/send">${csrf(c)}<button class="btn ghost">Send confirmation email</button></form>`:'<p>Email confirmation is not set up on this site yet.</p>'}</div>
  <h2>Password</h2><form method="post" action="/account/password" class="box">${csrf(c)}${field('Current password','current',{type:'password',req:true,attrs:'autocomplete="current-password"'})}${field('New password','password',{type:'password',req:true,attrs:'minlength="8" autocomplete="new-password"'})}<button class="btn">Change password</button></form>
  <h2>Sessions</h2><form method="post" action="/account/logout-all" class="box">${csrf(c)}<p>Log out everywhere, including this device.</p><button class="btn ghost">Log out of all devices</button></form></div>` });
}));
post('/account/password', auth(c => {
  if (!verify(password(c,'current'), c.user.pass)) return redirect('/account','Current password is incorrect.');
  if (!okPassword(password(c))) return redirect('/account','Use 8 or more characters.');
  run('UPDATE users SET pass=? WHERE id=?', hash(password(c)), c.user.id);
  run('DELETE FROM sessions WHERE user_id=?', c.user.id);
  c.login(c.user.id);
  return redirect('/account','Password changed. Other devices are logged out.');
}));
post('/account/logout-all', auth(c => { run('DELETE FROM sessions WHERE user_id=?', c.user.id); c.logout(); return redirect('/login','Logged out on all devices.'); }));
post('/profile', auth(c => {
  const name = str(c,'name',60), city = str(c,'city'); if (!name) return redirect('/account','Enter your name.');
  const business = str(c,'business',80);
  // A badge belongs to what was checked: changing the public name removes it
  const renamed = c.user.verified && (name!==c.user.name || business!==c.user.business);
  run('UPDATE users SET name=?,business=?,phone=?,city=?,about=?,verified=CASE WHEN ? THEN 0 ELSE verified END WHERE id=?', name, business, str(c,'phone',20), CITIES.includes(city)?city:'', str(c,'about',600), renamed?1:0, c.user.id);
  return redirect('/account', renamed?'Profile saved. Your name changed, so request verification again.':'Profile saved.');
}));

// ---------- dashboard ----------
const stateOf = l => l.status==='active' ? (l.expires>Date.now()?'active':'expired') : l.status==='held' ? 'pending' : l.status;
get('/dashboard', auth(c => {
  const u = c.user;
  const mine = all(`SELECT l.*, (SELECT COUNT(*) FROM saved s WHERE s.listing_id=l.id) saves, (SELECT COUNT(*) FROM inquiries i WHERE i.listing_id=l.id) msgs FROM listings l WHERE user_id=? ORDER BY id DESC`, u.id);
  const inq = all('SELECT i.*, l.title, u.name, u.email FROM inquiries i JOIN listings l ON l.id=i.listing_id JOIN users u ON u.id=i.from_id WHERE l.user_id=? ORDER BY i.id DESC LIMIT 100', u.id);
  const sent = all('SELECT i.*, l.title FROM inquiries i JOIN listings l ON l.id=i.listing_id WHERE i.from_id=? ORDER BY i.id DESC LIMIT 50', u.id);
  const got = all('SELECT r.*, l.title, u.name FROM reviews r JOIN listings l ON l.id=r.listing_id JOIN users u ON u.id=r.user_id WHERE l.user_id=? AND r.hidden=0 ORDER BY r.id DESC', u.id);
  const searches = all('SELECT * FROM saved_searches WHERE user_id=? ORDER BY id DESC', u.id);
  const request = one('SELECT * FROM verify_requests WHERE user_id=? ORDER BY id DESC LIMIT 1', u.id);
  const n = s => mine.filter(l=>stateOf(l)===s).length;
  const sum = k => mine.reduce((a,l)=>a+l[k],0);
  const stats = [['Total listings',mine.length],['Active',n('active')],['Pending review',n('pending')],['Expired',n('expired')],['Views',sum('views')],['Saves',sum('saves')],['Messages',sum('msgs')]];
  const act = (l, value, label) => `<form method="post" action="/listing/${l.id}/status">${csrf(c)}<button class="btn ghost" name="status" value="${value}">${label}</button></form>`;
  const rows = mine.map(l => { const s = stateOf(l); return `<div class="row" data-state="${s}"><div><a href="/listing/${l.id}"><b>${esc(l.title)}</b></a><small><span class="state ${s}">${s}</span> ${esc(l.city)}. ${l.views} views, ${l.saves} saves, ${l.msgs} messages. ${s==='active'?'Live until '+new Date(l.expires).toLocaleDateString('en-IN',{day:'numeric',month:'short'}):''}</small></div>
    <div class="rowact"><a class="btn ghost" href="/listing/${l.id}/edit">Edit</a>${s==='active'?act(l,'sold','Mark sold')+act(l,'paused','Pause')+act(l,'renew','Renew'):s==='expired'?act(l,'renew','Renew'):s==='pending'?'':act(l,'active','Make active')}
    <form method="post" action="/listing/${l.id}/delete" data-confirm="Delete this listing permanently?">${csrf(c)}<button class="btn ghost danger">Delete</button></form></div></div>`; }).join('');
  return page(c, { title:'My dashboard', noindex:true, body: head(`Namaste, ${esc(u.name.split(' ')[0])}`, '', `<p class="hero-actions"><a class="btn accent" href="/post">Post an Ad</a><a class="textlink" href="/account">Account settings</a></p>`) + `<div class="wrap sec">
  <div class="stats">${stats.map(([label,v])=>`<div><b>${v}</b><span>${label}</span></div>`).join('')}</div>
  <nav class="tabs"><a href="#listings">Listings</a><a href="#messages">Messages (${inq.length})</a><a href="/saved">Saved (${c.saved.size})</a><a href="#searches">Searches (${searches.length})</a><a href="#reviews">Reviews (${got.length})</a><a href="#verify">Verification</a></nav>
  <h2 id="listings">My listings</h2>${mine.length?rows:empty('No listings yet','Publish your first listing to see it here.','/post','Post an Ad')}
  <h2 id="messages">Messages received</h2>${inq.map(i=>`<div class="box"><b>${esc(i.name)}</b> about <a href="/listing/${i.listing_id}">${esc(i.title)}</a> <small>${U.date(i.created)}</small><p>${esc(i.message)}</p>${i.wanted_date?`<p>Preferred date: ${esc(i.wanted_date)}</p>`:''}<p class="meta"><a href="mailto:${esc(i.email)}">${esc(i.email)}</a> ${i.phone?`<a href="tel:${esc(i.phone.replace(/[^\d+]/g,''))}">${esc(i.phone)}</a>`:''}</p></div>`).join('')||'<p class="muted">No messages yet.</p>'}
  ${sent.length?`<h2>Messages you sent</h2>${sent.map(i=>`<div class="box"><a href="/listing/${i.listing_id}">${esc(i.title)}</a><p>${esc(i.message)}</p></div>`).join('')}`:''}
  <h2 id="searches">Saved searches</h2>${searches.map(s=>`<div class="row"><a href="/search?${esc(s.query)}">${esc(s.name)}</a><form method="post" action="/searches/${s.id}/delete">${csrf(c)}<button class="btn ghost">Remove</button></form></div>`).join('')||'<p class="muted">Save a search from any results page and we will notify you of new matches.</p>'}
  <h2 id="reviews">Reviews of your listings</h2>${got.map(r=>`<div class="box"><b>${esc(r.name)}</b> <span aria-label="${r.rating} out of 5">${'★'.repeat(r.rating)}</span> on ${esc(r.title)}<p>${esc(r.body)}</p></div>`).join('')||'<p class="muted">No reviews yet.</p>'}
  <h2 id="verify">Seller verification</h2><div class="box">${u.verified?`<p>${icon('badge-check')} Your account is verified.</p>`:request?.status==='pending'?'<p>Your request is waiting for review.</p>':`${request?.status==='rejected'?`<p class="notice">Your last request was not approved. ${esc(request.note)}</p>`:''}
    <form method="post" action="/verification">${csrf(c)}<p>Tell us how we can check who you are: business name, address, website or registration. Do not paste Aadhaar, PAN or bank numbers.</p>${area('Details','details',{req:true,attrs:'minlength="20" maxlength="800"'})}<button class="btn">Request verification</button></form>`}</div></div>` });
}));
get('/saved', auth(c => page(c, { title:'Saved', noindex:true, body: head('Saved listings') + `<div class="wrap sec">${grid(c, Q.query({ where:['l.id IN (SELECT listing_id FROM saved WHERE user_id=?)'], args:[c.user.id], limit:100 }), empty('Nothing saved yet','Tap the heart on any listing to keep it here.','/search','Browse listings','heart'))}</div>` })));
get('/seller/:id', c => {
  const u = one('SELECT * FROM users WHERE id=? AND suspended=0', +c.params.id); if (!u) return fail(404);
  const rows = Q.query({ where:['l.user_id=?'], args:[u.id], limit:100 });
  const revs = all('SELECT r.*, u.name, l.title FROM reviews r JOIN listings l ON l.id=r.listing_id JOIN users u ON u.id=r.user_id WHERE l.user_id=? AND r.hidden=0 ORDER BY r.id DESC LIMIT 20', u.id);
  const s = one('SELECT AVG(rating) a, COUNT(*) n FROM reviews r JOIN listings l ON l.id=r.listing_id WHERE l.user_id=? AND r.hidden=0', u.id);
  const name = u.business||u.name;
  return page(c, { title:name, desc:`${name} on OneBazaar${u.city?', '+u.city:''}.`, noindex:!rows.length, body: head(esc(name), `${u.city?esc(u.city)+'. ':''}Member since ${U.date(u.created)}.`,
    `<p class="meta">${u.verified?`<span class="pill ok">${icon('badge-check')} Verified</span>`:'<span class="pill">Not verified</span>'} <span class="pill">${rows.length} active</span> ${s.n?`<span class="pill">${icon('star')} ${s.a.toFixed(1)} from ${s.n}</span>`:''}</p>`)
    + `<div class="wrap sec">${u.about?`<p class="desc">${esc(u.about)}</p>`:''}${grid(c,rows, '<p class="muted">No active listings right now.</p>')}
    ${revs.length?`<h2>Reviews</h2>${revs.map(r=>`<div class="review"><b>${esc(r.name)}</b> <span aria-label="${r.rating} out of 5">${'★'.repeat(r.rating)}</span> on ${esc(r.title)}<p>${esc(r.body)}</p></div>`).join('')}`:''}</div>` });
});

// ---------- contact and information pages ----------
get('/contact', c => page(c, { title:'Contact us', desc:`Contact OneBazaar by email at ${CONTACT.email} or by phone and WhatsApp on ${CONTACT.phone}.`,
  body: head('Contact us','Questions, problems with a listing, or help with your account.') + `<div class="wrap sec">${contactCards()}<div class="c-split">
  <form method="post" action="/contact" class="box">${csrf(c)}<h2>Send a message</h2>${field('Your name','name',{req:true,value:c.user?.name})}${field('Email','email',{type:'email',req:true,value:c.user?.email})}${area('Message','message',{req:true,attrs:'maxlength="2000"'})}<input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"><button class="btn accent">Send message</button></form>
  <div class="box biz" id="business"><h2>Business partnerships and advertising</h2><p>To partner or advertise with OneBazaar, write to us.</p><a class="btn" href="${CONTACT.mail}?subject=Business%20enquiry">${icon('mail')} ${CONTACT.email}</a></div></div></div>` }));
post('/contact', c => {
  const n = str(c,'name',60), e = str(c,'email',120), m = str(c,'message',2000);
  if (str(c,'website')) return redirect('/contact','Message sent.');
  if (!n || !/^\S+@\S+\.\S+$/.test(e) || !m) return redirect('/contact','Fill in your name, a valid email and a message.');
  run('INSERT INTO contacts(name,email,message) VALUES(?,?,?)', n, e, m);
  return redirect('/contact','Message sent.');
});
const text = (route, title, intro, blocks) => get(route, c => page(c, { title, body: head(title,intro) + `<div class="wrap narrow sec prose">${blocks.map(([h,p])=>route==='/help'?`<details class="faq"><summary>${h}</summary><p>${p}</p></details>`:`<h2>${h}</h2><p>${p}</p>`).join('')}</div>` }));
text('/about','About us','Everything local. All in one place.',[
  ['What OneBazaar is','A local marketplace where people can discover, buy, sell, rent, book and connect with businesses and service providers in their city.'],
  ['How it works','Sellers and providers publish listings. Buyers search by city and category, then message or call them directly.']]);
text('/help','Help and support','',[
  ['Customer support',`Email <a href="${CONTACT.mail}">${CONTACT.email}</a>, call <a href="${CONTACT.tel}">${CONTACT.phone}</a> or <a href="${CONTACT.whatsapp}" target="_blank" rel="noopener">chat on WhatsApp</a>.`],
  ['How do I post an ad?','Create an account, choose “Post an Ad”, follow the five steps, then publish.'],
  ['How long does a listing stay up?','60 days. Renew it from your dashboard at any time.'],
  ['Why is my listing pending?','It is waiting for a manual check, because of its wording or because several people reported it.'],
  ['How do I contact a seller?','Open the listing and send a message. If the seller shares a number, you can also call or use WhatsApp.'],
  ['What does “Verified” mean?','An administrator has approved that account. Listings without the badge have not been checked.'],
  ['Still stuck?',`<a href="/contact">Send us a message</a> or email <a href="${CONTACT.mail}">${CONTACT.email}</a>.`]]);
text('/safety','Safety tips','Simple habits that prevent most marketplace fraud.',[
  ['Before you pay','See the item or property in person. Check documents and ownership. Be wary of prices far below normal.'],
  ['Never share','OTPs, UPI PINs, passwords or card details. You never need a PIN to receive money.'],
  ['Meeting up','Choose a busy public place in daylight and tell someone where you are going.'],
  ['Red flags','Requests for advance fees, pressure to act immediately, or a seller who refuses to meet.'],
  ['If something is wrong',`Use “Report this listing”, or write to <a href="${CONTACT.mail}">${CONTACT.email}</a>. If you have lost money, call the national cyber crime helpline on 1930.`]]);
text('/terms','Terms and conditions','Draft for review by a legal professional before launch.',[
  ['Using OneBazaar','Listings must be truthful, lawful and yours to offer. We may hold or remove listings and suspend accounts that break these terms.'],
  ['Transactions','Deals are made directly between users. OneBazaar does not process payments or guarantee any item or service.']]);
text('/privacy','Privacy policy','Draft for review by a legal professional before launch.',[
  ['What is stored','Your account details, listings, photos, saved items and searches, messages, reviews, reports, verification requests and when you were last active. Passwords are stored as salted hashes.'],
  ['What others see','Your name or business name, city, listings, reviews and roughly when you were last active are public. A phone number is public only if you add it to a listing. Sellers see your email when you message them.'],
  ['Cookies and device storage','Cookies keep you logged in, protect forms, and remember your city and recently viewed listings. Your browser stores recent searches, comparisons and drafts on your own device.'],
  ['Your choices',`To ask for a copy or deletion of your data, email <a href="${CONTACT.mail}">${CONTACT.email}</a>.`]]);
