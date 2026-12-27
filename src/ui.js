const icons = require('./icons.json');
const { CITIES, TYPES, UNITS, cat, CONTACT, CATEGORIES } = require('./data');
const { openCategories } = require('./query');

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon = (n, cls='') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n]}</svg>`;
const inr = n => '₹' + Number(n).toLocaleString('en-IN');
const date = s => new Date(s.replace(' ','T')+'Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
const csrf = c => `<input type="hidden" name="_csrf" value="${c.csrf}">`;
const opts = (list, sel) => list.map(([v,l]) => `<option value="${esc(v)}"${String(v)===String(sel??'')?' selected':''}>${esc(l)}</option>`).join('');
const cityOpts = (sel, first='All cities') => opts([['',first], ...CITIES.map(x=>[x,x])], sel);
const catOpts = (sel, first='All categories') => opts([['',first], ...openCategories().map(x=>[x.slug,x.name])], sel);
const field = (label, name, {type='text', value='', req, hint, attrs=''}={}) =>
  `<label class="field"><span>${label}</span><input type="${type}" name="${name}" value="${esc(value)}"${req?' required':''} ${attrs}>${hint?`<small>${hint}</small>`:''}</label>`;
const area = (label, name, {value='', req, attrs=''}={}) =>
  `<label class="field"><span>${label}</span><textarea name="${name}" rows="5"${req?' required':''} ${attrs}>${esc(value)}</textarea></label>`;

const logo = `<a class="logo" href="/" aria-label="OneBazaar home"><svg viewBox="0 0 24 28" aria-hidden="true"><path d="M2 27V12a10 10 0 0 1 20 0v15" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="15" r="4" fill="#b96845"/></svg><span>OneBazaar</span></a>`;
const photos = require('./photos');
function photo(slot, cls='', eager=false, nolink=false) {
  const [label, brief] = photos.SLOTS[slot], p = photos.resolve(slot);
  if (!p) return `<figure class="photo art-${slot} ${cls}"><img src="/art/${slot}.svg" alt="Illustration: ${esc(brief.toLowerCase())}" ${eager?'':'loading="lazy"'}><figcaption>${label}</figcaption></figure>`;
  const img = `<img src="/uploads/${esc(p.file)}" alt="${esc(p.alt)}" width="800" height="1000" ${eager?'fetchpriority="high"':'loading="lazy"'} decoding="async">`;
  return `<figure class="photo ${cls}">${p.href&&!nolink?`<a href="${p.href}">${img}</a>`:img}<figcaption>${p.href?esc(p.alt):label}</figcaption></figure>`;
}

// Picture used when a seller has not added a photo; always labelled so buyers know it is not the item.
const ART = { cars:'cars', 'bikes-scooters':'cars', 'vehicle-rentals':'cars', 'property-sale':'homes', 'property-rent':'homes', furniture:'furniture', 'home-appliances':'furniture',
  electronics:'electronics', 'mobiles-tablets':'electronics', restaurants:'business', fashion:'fashion', jobs:'jobs', 'salons-beauty':'business',
  'equipment-rentals':'rentals', 'packers-movers':'rentals', labourers:'rentals', 'home-cleaning':'hero-side' };
const art = slug => `<img class="art-${ART[slug]||'services'}" src="/art/${ART[slug]||'services'}.svg" alt="" loading="lazy">`;
function price(l) {
  if (l.price == null) return l.type === 'job' ? 'Salary on request' : l.type === 'business' ? '' : 'Price on request';
  return `${inr(l.price)}${l.unit ? ` <small>${UNITS[l.unit]}</small>` : ''}${l.was_price > l.price ? ` <s>${inr(l.was_price)}</s>` : ''}`;
}
const sellerName = l => esc(l.business || String(l.seller).split(' ')[0]);
function card(c, l) {
  const k = cat(l.category), img = JSON.parse(l.images)[0], specs = Object.values(JSON.parse(l.specs||'{}')).slice(0,2);
  return `<article class="card reveal">
  <div class="card-img">${img ? `<img src="/uploads/${esc(img)}" alt="${esc(l.title)}" loading="lazy" decoding="async" width="400" height="300">` : `${art(k.slug)}<span class="pill illus">Illustration</span>`}
    ${l.featured ? '<span class="pill featured">Featured</span>' : ''}
    <form method="post" action="/listing/${l.id}/save" class="savef">${csrf(c)}<button class="heart${c.saved.has(l.id)?' on':''}" aria-pressed="${c.saved.has(l.id)}" aria-label="Save ${esc(l.title)}">${icon('heart')}</button></form></div>
  <div class="card-body"><p class="kicker">${esc(k.name)}</p>
    <h3><a href="/listing/${l.id}">${esc(l.title)}</a></h3>
    <p class="price">${price(l)}</p>
    <p class="meta">${icon('map-pin')} ${esc([l.locality,l.city].filter(Boolean).join(', '))}${specs.length?` <span>${specs.map(esc).join(', ')}</span>`:''}</p>
    <p class="meta seller">${sellerName(l)}${l.verified?` <span class="pill ok">${icon('badge-check')} Verified</span>`:''}${l.rating?` <span class="pill">${icon('star')} ${Number(l.rating).toFixed(1)} (${l.nrev})</span>`:''}</p>
    <div class="card-foot"><small>${date(l.created)}</small><button type="button" class="cmp" data-compare="${l.id}" aria-pressed="false" hidden>${icon('columns-2')} Compare</button></div></div></article>`;
}
const empty = (title, text, href='/post', label='Post your listing', ic='store') =>
  `<div class="empty">${icon(ic)}<h3>${title}</h3><p>${text}</p><a class="btn" href="${href}">${label}</a></div>`;
const grid = (c, rows, e) => rows.length ? `<div class="grid">${rows.map(l=>card(c,l)).join('')}</div>` : (e || empty('Nothing listed here yet','Be the first to post in this section.'));
const rail = (c, rows) => `<div class="rail">${rows.map(l=>card(c,l)).join('')}</div>`;
const tiles = list => `<div class="tiles">${list.map((k,i)=>`<a class="tile reveal g-${k.group}" style="--i:${i%8}" href="/category/${k.slug}">${icon(k.icon)}<span>${esc(k.name)}</span></a>`).join('')}</div>`;

const searchForm = (c, f={}) => `<form class="search" action="/search" role="search">
  <label class="s-q"><span>Search for</span><input name="q" value="${esc(f.q)}" placeholder="Try “2BHK for rent”" maxlength="80" autocomplete="off" data-suggest aria-label="What are you looking for?"><div class="suggest" hidden></div></label>
  <label><span>City</span><select name="city">${cityOpts(f.city ?? c.city)}</select></label>
  <label><span>Category</span><select name="category">${catOpts(f.category)}</select></label>
  <button class="btn">${icon('search')} Search</button></form>`;

const WA_ICON = 'message-circle';
function layout(c, { title, desc='Buy, sell, rent, book and find local services and businesses in your city on OneBazaar.', body, ld, noindex, image, canonical, nofloat }) {
  const link = ([h,l]) => `<a href="${h}"${c.path===h?' aria-current="page"':''}>${l}</a>`;
  const nav = [['/services','Services'],['/rentals','Rentals'],['/deals','Deals'],['/contact','Contact']];
  const full = title ? `${title} | OneBazaar` : 'OneBazaar: Everything local, all in one place';
  const url = c.origin + (canonical || c.path);
  const cats = openCategories();
  const citySelect = id => `<form method="post" action="/locations" class="citypick">${csrf(c)}<input type="hidden" name="back" value="1">${icon('map-pin')}<label class="sr" for="${id}">City</label><select id="${id}" name="city" data-autosubmit>${cityOpts(c.city)}</select><noscript><button class="btn ghost">Set</button></noscript></form>`;
  const bell = c.user ? `<a class="iconbtn" href="/notifications" aria-label="Notifications, ${c.unread} unread">${icon('bell')}${c.unread?`<span class="badge">${c.unread>9?'9+':c.unread}</span>`:''}</a>` : '';
  const account = c.user
    ? `<details class="menu acct"><summary>${icon('user')}<span>${esc(c.user.name.split(' ')[0])}</span>${icon('chevron-down')}</summary><div class="panel">${[['/dashboard','Dashboard'],['/dashboard#listings','My listings'],['/saved','Saved'],['/dashboard#searches','Saved searches'],['/account','Account settings'],...(c.user.is_admin?[['/admin','Admin']]:[])].map(link).join('')}<form method="post" action="/logout">${csrf(c)}<button>Log out</button></form></div></details>`
    : `<a class="acct" href="/login">${icon('user')}<span>Log in</span></a>`;
  return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(full)}</title><meta name="description" content="${esc(desc)}">${noindex?'<meta name="robots" content="noindex">':`<link rel="canonical" href="${esc(url)}">`}
<meta property="og:site_name" content="OneBazaar"><meta property="og:title" content="${esc(full)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website"><meta property="og:url" content="${esc(url)}">${image?`<meta property="og:image" content="${esc(c.origin+image)}">`:''}
<meta name="theme-color" content="#f7f5ef"><link rel="icon" href="/art/icon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/serif-latin.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/style.css"><script src="/app.js" defer></script>
${ld?`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g,'\\u003c')}</script>`:''}</head><body>
<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap">${logo}
 <nav class="main" aria-label="Main"><details class="menu mega"><summary>Categories ${icon('chevron-down')}</summary><div class="panel">${cats.map(k=>`<a href="/category/${k.slug}">${icon(k.icon)} ${esc(k.name)}</a>`).join('')}<a class="all" href="/categories">View all categories</a></div></details>${nav.map(link).join('')}</nav>
 <div class="actions">${citySelect('city-top')}
  <a class="iconbtn desk" href="/search" aria-label="Search">${icon('search')}</a><a class="iconbtn desk" href="/saved" aria-label="Saved listings">${icon('heart')}</a>${bell}${account}
  <a class="btn accent post" href="/post">${icon('plus')} Post an Ad</a>
  <details class="menu burger"><summary aria-label="Menu">${icon('menu')}</summary><div class="panel">${[['/categories','All categories'],...nav,['/locations','Locations'],['/saved','Saved'],['/compare','Compare'],[c.user?'/dashboard':'/login',c.user?'My dashboard':'Log in or sign up'],...(c.user?[['/account','Account settings']]:[]),['/safety','Safety tips'],['/help','Help']].map(link).join('')}${c.user?`<form method="post" action="/logout">${csrf(c)}<button>Log out</button></form>`:''}</div></details></div></div></header>
<main id="main">${c.flash?`<p class="toast" role="status">${esc(c.flash)}</p>`:''}${body}</main>
<div class="comparebar" hidden><span></span><a class="btn light" href="/compare">Compare</a><button type="button" data-compare-clear>Clear</button></div>
<footer><div class="wrap cols"><div>${logo}<p>Everything local. All in one place.</p>
 <a class="c-link" href="${CONTACT.mail}">${icon('mail')} ${CONTACT.email}</a><a class="c-link" href="${CONTACT.tel}">${icon('phone')} ${CONTACT.phone}</a><a class="c-link" href="${CONTACT.whatsapp}" target="_blank" rel="noopener">${icon(WA_ICON)} WhatsApp us</a></div>
 <div><h4>Company</h4><a href="/about">About us</a><a href="/contact">Contact us</a><a href="/contact#business">Business &amp; advertising</a><a href="/help">Help &amp; support</a><a href="/safety">Safety tips</a><a href="/terms">Terms &amp; conditions</a><a href="/privacy">Privacy policy</a></div>
 <div><h4>Categories</h4>${['cars','property-rent','mobiles-tablets','furniture','jobs','electricians'].map(s=>`<a href="/category/${s}">${esc(cat(s).name)}</a>`).join('')}</div>
 <div><h4>Popular locations</h4>${['Delhi','Mumbai','Bengaluru','Hyderabad','Pune','Jaipur'].map(x=>`<a href="/search?city=${x}">${x}</a>`).join('')}</div>
 ${c.social.length?`<div><h4>Follow</h4>${c.social.map(([n,u])=>`<a href="${esc(u)}" rel="noopener">${n}</a>`).join('')}</div>`:''}
</div><p class="wrap copy">© ${new Date().getFullYear()} OneBazaar. All rights reserved.</p></footer>
${nofloat?'':`<a class="wa" href="${CONTACT.whatsapp}" target="_blank" rel="noopener" aria-label="Chat with OneBazaar on WhatsApp">${icon(WA_ICON)}<span>WhatsApp us</span></a>`}
<nav class="tabbar" aria-label="Quick">${[['/','house','Home'],['/search','search','Search'],['/post','plus','Post'],['/saved','heart','Saved'],[c.user?'/dashboard':'/login','user','Account']].map(([h,i,l])=>`<a href="${h}"${c.path===h?' aria-current="page"':''}>${icon(i)}<span>${l}</span></a>`).join('')}</nav>
</body></html>`;
}
module.exports = { sellerName, CATEGORIES, esc, icon, inr, date, csrf, opts, cityOpts, catOpts, field, area, art, photo, price, card, empty, grid, rail, tiles, searchForm, layout, TYPES, UNITS };
