const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { UPLOADS, LISTING_DAYS, setting } = require('./db');
const { CATEGORIES, HUBS, SPECS, CITIES, REASONS, cat } = require('./data');
const U = require('./ui');
const Q = require('./query');
const { routes, get, post, all, one, run, notify, redirect, fail, page, auth, str, head, sec, sniff, unlink } = require('./kit');
const { esc, icon, csrf, field, area, opts, cityOpts, catOpts, grid, rail, tiles, empty, TYPES, UNITS } = U;
const { query } = Q;

// ---------- homepage ----------
const DEFAULT_HEADLINE = 'Everything local. All in one place.';
const HOME_CATS = [
  ['homes','/properties','Real estate','Flats, houses and shops'], ['cars','/vehicles','Cars and vehicles','Cars, bikes and scooters'],
  ['electronics','/electronics','Electronics','Phones and gadgets'], ['furniture','/category/furniture','Furniture','For every room'],
  ['fashion','/category/fashion','Fashion','Clothing and accessories'], ['hero-side','/home-living','Home and living','Appliances and more'],
  ['jobs','/category/jobs','Jobs','Work close to home'], ['services','/services','Services','Trusted to your door'],
  ['rentals','/rentals','Rentals','Use it, then return it'], ['business','/businesses','Local businesses','Shops and restaurants'],
];
get('/', c => {
  const inCity = c.city ? { where:['l.city=?'], args:[c.city] } : { where:[], args:[] };
  const featured = query({ where:['l.featured=1'] });
  const trending = query({ where:[...inCity.where,'l.views>0'], args:inCity.args, order:'l.views DESC, l.id DESC' });
  const rentals = query({ where:["l.type='rent'"] }), biz = query({ where:["l.type='business'"] }), recent = query({ order:'l.created DESC, l.id DESC' });
  const viewed = c.viewed.length ? query({ where:[`l.id IN (${c.viewed.map(()=>'?')})`], args:c.viewed }).sort((a,b)=>c.viewed.indexOf(a.id)-c.viewed.indexOf(b.id)) : [];
  const services = Q.openCategories().filter(k=>k.group==='services');
  const headline = setting('home_headline') || DEFAULT_HEADLINE;
  // Italicise the second sentence, if there is one
  const [first, ...rest] = headline.split(/(?<=\.)\s+/);
  const announcement = setting('home_announcement');
  const body = `${announcement?`<p class="announce">${esc(announcement)}</p>`:''}
<section class="hero"><div class="wrap">
  <div class="hero-grid"><div class="hero-copy"><h1>${esc(first)}${rest.length?` <em>${esc(rest.join(' '))}</em>`:''}</h1>
    <p>${esc(setting('home_subtitle') || 'Discover homes, products, trusted professionals and businesses around you.')}</p>
    <p class="hero-actions"><a class="btn accent" href="/categories">Explore OneBazaar</a><a class="btn ghost" href="/post">Post an Ad</a></p></div>
   <div class="collage">${U.photo('hero-main','p1',true)}${U.photo('hero-side','p2',true)}${U.photo('hero-small','p3')}</div></div>
  ${U.searchForm(c)}
  <p class="popular">Popular: ${[['Flats for rent','/category/property-rent'],['Used bikes','/category/bikes-scooters'],['Plumbers','/category/plumbers'],['Sofa','/search?q=sofa'],['Jobs','/category/jobs']].map(([l,h])=>`<a href="${h}">${l}</a>`).join('')}</p>
</div></section>
<section class="sec"><div class="wrap"><div class="sechead"><h2>Explore categories</h2><a href="/categories">All categories</a></div>
  <div class="hubs">${HOME_CATS.map(([slot,href,title,text])=>`<a class="hub reveal" href="${href}">${U.photo(slot,'',false,true)}<b>${title}</b><span>${text}</span></a>`).join('')}</div></div></section>
<section class="sec tint"><div class="wrap"><div class="sechead"><h2>Featured <em>listings</em></h2><a href="/search">Browse everything</a></div>
  ${grid(c, featured, `<div class="invite"><p>No featured listings yet. Post yours and it can be picked for this spot.</p><a class="btn" href="/post">Post an Ad</a></div>`)}</div></section>
${trending.length?sec(`Trending ${c.city?'in '+esc(c.city):'near you'}`, rail(c,trending), '/search?sort=popular'):''}
<section class="sec rent"><div class="wrap"><div class="split reverse"><div><h2>Popular <em>rentals</em></h2><p class="lede">A car for the weekend, a sofa for the year, equipment for one job.</p>
  <div class="rent-list">${[['vehicle-rentals','Cars and bikes'],['furniture','Furniture'],['home-appliances','Home appliances'],['equipment-rentals','Commercial equipment'],['property-rent','Homes and shops']].map(([s,l])=>`<a href="/search?type=rent&category=${s}">${l}</a>`).join('')}</div><a class="btn light" href="/rentals">Browse rentals</a></div>
  ${U.photo('rentals','tall reveal')}</div>${rentals.length?rail(c,rentals):''}</div></section>
<section class="sec"><div class="wrap split">${U.photo('services','tall reveal')}
  <div><h2>Local <em>services</em></h2><p class="lede">Message a professional directly and agree the work between you.</p>
   <div class="svc">${services.map(k=>`<a href="/category/${k.slug}">${icon(k.icon)}<span>${esc(k.name)}</span></a>`).join('')}</div><a class="textlink" href="/services">See all services</a></div></div></section>
<section class="band"><div class="wrap"><div><h2>Discover local businesses</h2><p>Restaurants, shops and studios in ${esc(c.city||'your city')}, each with its own page.</p></div><a class="btn ghost" href="/businesses">Find businesses</a></div>${biz.length?`<div class="wrap">${rail(c,biz)}</div>`:''}</section>
${recent.length?sec('Recently <em>added</em>', grid(c,recent), '/search'):''}
${viewed.length?sec('Recently viewed', rail(c,viewed), null, '', 'tint'):''}
<section class="sec"><div class="wrap why-grid"><h2>Why choose <em>OneBazaar</em></h2><div class="why">${[['Easy discovery','Search by city, category and price.'],['Talk directly','Message sellers and providers, or call the number they share.'],['One place for it all','Products, homes, jobs, services and rentals.'],['Report what looks wrong','Every listing can be reported for review.'],['Badges you can read','“Verified” appears only after an administrator approves an account.'],['Saved search alerts','Get a notification when something new matches.']].map(([h,p])=>`<div class="reveal"><h3>${h}</h3><p>${p}</p></div>`).join('')}</div></div></section>
<section class="cta"><div class="wrap split">${U.photo('business','wide reveal')}<div><h2>Sell to people <em>nearby</em></h2><p class="lede">List a product, a property or your whole business. Add photos, set your price and hear from buyers.</p>
  <p class="hero-actions"><a class="btn accent" href="/post">Start selling</a><a class="btn ghost" href="/post?type=business">List your business</a></p></div></div></section>
<section class="closing"><div class="wrap"><h2>What are you <em>looking for?</em></h2><p class="hero-actions"><a class="btn light" href="/search">Search listings</a><a class="textlink" href="/post">Post an Ad</a></p></div></section>`;
  return page(c, { body, canonical:'/', ld:{'@context':'https://schema.org','@type':'WebSite',name:'OneBazaar',url:c.origin,potentialAction:{'@type':'SearchAction',target:c.origin+'/search?q={q}','query-input':'required name=q'}} });
});

// ---------- search and category pages ----------
function results(c, { title, intro, fixed={}, related=[] }) {
  const params = c.url.searchParams, f = Q.readFilters(params, fixed, c.city), { where, args } = Q.conditions(f, fixed);
  const total = Q.count(where, args), n = Math.max(1, parseInt(params.get('page'))||1);
  const rows = query({ where, args, order:Q.SORTS[f.sort], limit:12, offset:(n-1)*12 });
  const link = p => { const s = new URLSearchParams(params); s.set('page',p); return `${c.url.pathname}?${s}`; };
  const saveQuery = new URLSearchParams(Object.entries(f).filter(([k,v])=>v && !['sort','days'].includes(k))).toString();
  const check = (name,label) => `<label class="check"><input type="checkbox" name="${name}" value="1"${f[name]==='1'?' checked':''}> ${label}</label>`;
  return head(title, intro, related.length?`<p class="chips">${related.map(k=>`<a href="/category/${k.slug}">${esc(k.name)}</a>`).join('')}</p>`:'') + `<div class="wrap results">
  <details class="filterbox" open><summary>Filters</summary><form action="${c.url.pathname}">
   ${field('Keyword','q',{value:f.q})}
   <label class="field"><span>City</span><select name="city">${cityOpts(f.city)}</select></label>
   ${field('Area or locality','locality',{value:f.locality})}
   ${fixed.category?'':`<label class="field"><span>Category</span><select name="category">${catOpts(f.category)}</select></label>`}
   ${fixed.type?'':`<label class="field"><span>Listing type</span><select name="type">${opts([['','Any type'],...Object.entries(TYPES)],f.type)}</select></label>`}
   <div class="pair">${field('Min ₹','min',{type:'number',value:f.min,attrs:'min="0"'})}${field('Max ₹','max',{type:'number',value:f.max,attrs:'min="0"'})}</div>
   <label class="field"><span>Posted</span><select name="days">${opts([['','Any time'],['1','Last 24 hours'],['7','Last 7 days'],['30','Last 30 days']],f.days)}</select></label>
   ${check('photos','With photos only')}${check('verified','Verified sellers only')}
   <label class="field"><span>Sort by</span><select name="sort">${opts([['new','Newest'],['low','Price: low to high'],['high','Price: high to low'],['popular','Most viewed'],['rating','Highest rated']],f.sort)}</select></label>
   <button class="btn">Apply filters</button> <a href="${c.url.pathname}?city=">Clear</a></form></details>
  <div><div class="countrow"><p class="count">${total} ${total===1?'listing':'listings'}${f.city?' in '+esc(f.city):''}</p>
    ${saveQuery?`<form method="post" action="/searches">${csrf(c)}<input type="hidden" name="query" value="${esc(saveQuery)}"><button class="btn ghost">${icon('bookmark')} Save this search</button></form>`:''}</div>
   ${grid(c, rows, empty('No listings match','Try a different city or fewer filters, or post the first one.','/post','Post an Ad'))}
   ${total>12?`<nav class="pager" aria-label="Pages">${n>1?`<a class="btn ghost" href="${esc(link(n-1))}">Previous</a>`:''}<span>Page ${n} of ${Math.ceil(total/12)}</span>${n*12<total?`<a class="btn ghost" href="${esc(link(n+1))}">Next</a>`:''}</nav>`:''}</div></div>`;
}
// Filtered variations stay out of search engines; the plain page is indexed
const filtered = c => [...c.url.searchParams.keys()].some(k => k !== 'page');
const listPage = (route, o) => get(route, c => page(c, { title:o.title, desc:o.intro, noindex:filtered(c), body:results(c,o) }));
listPage('/search', { title:'Search results' });
listPage('/deals', { title:'Local deals', intro:'Listings where the seller has lowered the price.', fixed:{deals:true} });
for (const [route, [title, intro, slugs, type]] of Object.entries(HUBS))
  listPage(route, { title, intro, fixed:{ ...(slugs?{slugs}:{}), ...(type?{type}:{}) }, related:(slugs||[]).map(cat) });
get('/category/:slug', c => {
  const k = cat(c.params.slug); if (!k) return fail(404);
  const intro = setting('intro:'+k.slug) || `${k.name} listed by people and businesses${c.city?' in '+c.city:' near you'}.`;
  return page(c, { title:k.name, desc:intro, noindex:filtered(c), body:results(c,{ title:esc(k.name), intro:esc(intro), fixed:{category:k.slug},
    related:Q.openCategories().filter(x=>x.group===k.group && x.slug!==k.slug).slice(0,6) }),
    ld:{'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[['Home','/'],[k.name,'/category/'+k.slug]].map(([name,p],i)=>({'@type':'ListItem',position:i+1,name,item:c.origin+p}))} });
});
get('/categories', c => page(c, { title:'All categories', body:head('All categories','Pick what you are looking for.')+
  [['buy','Buy and sell'],['property','Property'],['services','Services'],['rentals','Rentals'],['jobs','Jobs'],['business','Businesses']]
  .map(([g,n])=>{ const list = Q.openCategories().filter(k=>k.group===g); return list.length?sec(n,tiles(list)):''; }).join('') }));
get('/locations', c => {
  const counts = Object.fromEntries(all(`SELECT l.city, COUNT(*) n FROM listings l JOIN users u ON u.id=l.user_id WHERE ${Q.LIVE} GROUP BY l.city`).map(r=>[r.city,r.n]));
  return page(c, { title:'Locations', body:head('Choose your city','Your choice is remembered for searches.')+
    `<div class="wrap sec"><form method="post" action="/locations">${csrf(c)}<div class="cities"><button name="city" value="" class="${c.city?'':'on'}">All cities</button>${CITIES.map(x=>`<button name="city" value="${x}" class="${c.city===x?'on':''}">${x}${counts[x]?` <small>${counts[x]}</small>`:''}</button>`).join('')}</div></form></div>` });
});
post('/locations', c => {
  const x = str(c,'city'); c.setCity(CITIES.includes(x)?x:'');
  let to = '/';
  if (str(c,'back')) { const u = new URL(c.back, 'http://x'); u.searchParams.delete('city'); u.searchParams.delete('page'); to = u.pathname + u.search; if (to.startsWith('//')) to = '/'; }
  return redirect(to, x?`Showing ${x}.`:'Showing all cities.');
});
get('/api/suggest', c => {
  const q = (c.url.searchParams.get('q')||'').trim().slice(0,60).toLowerCase(); if (q.length<2) return { json:[] };
  const cats = Q.openCategories().filter(k=>k.name.toLowerCase().includes(q)).slice(0,4).map(k=>({label:k.name, hint:'Category', href:'/category/'+k.slug}));
  const li = query({ where:['instr(lower(l.title),?)>0'], args:[q], limit:5 }).map(l=>({label:l.title, hint:l.city, href:'/listing/'+l.id}));
  return { json:[...cats,...li] };
});

// ---------- listing detail ----------
const waNumber = p => { const d = String(p||'').replace(/\D/g,'').replace(/^(91|0)(?=\d{10}$)/,''); return /^[6-9]\d{9}$/.test(d) ? '91'+d : ''; };
const ago = s => { if (!s) return ''; const d = Math.floor((Date.now() - new Date(s.replace(' ','T')+'Z'))/864e5); return d<1?'Active today':d<7?'Active this week':d<31?'Active this month':''; };
get('/listing/:id', c => {
  const l = one(`${Q.BASE} WHERE l.id=?`, +c.params.id);
  const own = c.user?.id === l?.user_id, boss = c.user?.is_admin;
  const live = l && l.status==='active' && l.expires > Date.now() && !one('SELECT suspended s FROM users WHERE id=?', l.user_id).s;
  if (!l || (!live && !own && !boss)) return fail(404);
  if (!own) { run('UPDATE listings SET views=views+1 WHERE id=?', l.id); if (live) c.addViewed(l.id); }
  const k = cat(l.category), imgs = JSON.parse(l.images), specs = JSON.parse(l.specs||'{}');
  const seller = one('SELECT id,name,business,verified,created,last_seen,city FROM users WHERE id=?', l.user_id);
  const sellerCount = Q.count(['l.user_id=?'], [seller.id]);
  const revs = all('SELECT r.*, u.name FROM reviews r JOIN users u ON u.id=r.user_id WHERE listing_id=? AND r.hidden=0 ORDER BY r.id DESC', l.id);
  // Same category first, preferring the same city
  const similar = query({ where:['l.category=?','l.id<>?'], args:[l.category,l.id,l.city], order:'(l.city=?) DESC, l.created DESC', limit:6 });
  const booking = ['rent','service'].includes(l.type), reviewable = ['service','business','rent'].includes(l.type);
  const url = `${c.origin}/listing/${l.id}`, wa = l.whatsapp && live ? waNumber(l.phone) : '';
  const state = l.status==='held' ? 'This listing is waiting for review and is not public.' : l.status!=='active' ? `This listing is marked ${l.status}.` : !live ? 'This listing has expired and is not public.' : '';
  const where = [l.locality,l.city].filter(Boolean).join(', ');
  const rows = [['Category',k.name],['Listing type',TYPES[l.type]],...(SPECS[l.category]||[]).filter(s=>specs[s.k]).map(s=>[s.label,specs[s.k]]),['Location',where],['Posted',U.date(l.created)]];
  const enquiry = own ? `<a class="btn" href="/listing/${l.id}/edit">${icon('pencil')} Edit listing</a>` : !live ? '' : c.user
    ? `<form method="post" action="/listing/${l.id}/inquire" id="enquire">${csrf(c)}${booking?field('Preferred date','wanted_date',{type:'date'}):''}${area(booking?'Booking request':l.type==='job'?'Your application':'Message','message',{req:true,value:booking||l.type==='job'?'':'Hi, is this still available?',attrs:'maxlength="1000" rows="3"'})}${field('Your phone (optional)','phone',{type:'tel',value:c.user.phone})}<button class="btn accent">${booking?'Send booking request':l.type==='job'?'Send application':'Contact seller'}</button></form>`
    : `<a class="btn accent" id="enquire" href="/login?next=/listing/${l.id}">Log in to contact seller</a>`;
  const body = `<div class="wrap detail"><nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/category/${k.slug}">${esc(k.name)}</a></nav>
  ${state?`<p class="notice">${state}</p>`:''}
  <div class="d-grid"><div class="d-main">
   <div class="gallery">${imgs.length?`<button type="button" class="stage" data-zoom aria-label="Open photo full screen"><img id="hero-img" src="/uploads/${esc(imgs[0])}" alt="${esc(l.title)}" fetchpriority="high"></button>${imgs.length>1?`<div class="thumbs">${imgs.map((i,n)=>`<button type="button" data-img="/uploads/${esc(i)}" aria-label="Photo ${n+1}" aria-current="${n===0}"><img src="/uploads/${esc(i)}" alt="" loading="lazy"></button>`).join('')}</div>`:''}
     <dialog class="lightbox" aria-label="Photos"><img alt="${esc(l.title)}"><button type="button" data-step="-1" aria-label="Previous photo">${icon('chevron-left')}</button><button type="button" data-step="1" aria-label="Next photo">${icon('chevron-right')}</button><button type="button" data-close aria-label="Close">${icon('x')}</button></dialog>`
     :`<figure class="noimg">${U.art(k.slug)}<figcaption class="pill illus">Illustration. The seller has not added photos.</figcaption></figure>`}</div>
   <p class="kicker">${esc(k.name)}</p><h1>${esc(l.title)}</h1><p class="price big">${U.price(l)}</p>
   <p class="meta">${icon('map-pin')} ${esc(where)} <span>Posted ${U.date(l.created)}</span> <span>${icon('eye')} ${l.views} views</span></p>
   <div class="tools"><form method="post" action="/listing/${l.id}/save" class="savef">${csrf(c)}<button class="btn ghost heart-text${c.saved.has(l.id)?' on':''}">${icon('heart')} <span>${c.saved.has(l.id)?'Saved':'Save'}</span></button></form>
     <button type="button" class="btn ghost" data-share="${esc(url)}" hidden>${icon('share-2')} <span>Share</span></button>
     <a class="btn ghost" href="https://wa.me/?text=${encodeURIComponent(l.title+' '+url)}" target="_blank" rel="noopener">Send to a friend</a>
     <button type="button" class="btn ghost" data-compare="${l.id}" aria-pressed="false" hidden>${icon('columns-2')} Compare</button></div>
   <h2>Details</h2><dl class="specs">${rows.map(([a,b])=>`<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
   <h2>About this listing</h2><p class="desc">${esc(l.description)}</p>
   ${reviewable?`<h2 id="reviews">Reviews</h2>${revs.length?revs.map(r=>`<div class="review"><b>${esc(r.name)}</b> <span aria-label="${r.rating} out of 5">${'★'.repeat(r.rating)}${'☆'.repeat(5-r.rating)}</span> <small>${U.date(r.created)}</small><p>${esc(r.body)}</p></div>`).join(''):'<p class="muted">No reviews yet.</p>'}
    ${c.user&&!own&&live?`<form method="post" action="/listing/${l.id}/review" class="box">${csrf(c)}<label class="field"><span>Your rating</span><select name="rating" required>${opts([['','Choose'],[5,'5 - Excellent'],[4,'4 - Good'],[3,'3 - Okay'],[2,'2 - Poor'],[1,'1 - Bad']])}</select></label>${area('Your review','body',{req:true,attrs:'maxlength="1000"'})}<button class="btn">Post review</button></form>`:!c.user?`<p><a href="/login?next=/listing/${l.id}">Log in to write a review</a></p>`:''}`:''}
   ${!own?`<details class="report"><summary>${icon('flag')} Report this listing</summary>${c.user?`<form method="post" action="/listing/${l.id}/report">${csrf(c)}<label class="field"><span>Reason</span><select name="reason" required>${opts([['','Choose a reason'],...Object.entries(REASONS)])}</select></label>${area('Details (optional)','details',{attrs:'maxlength="600" rows="3"'})}<button class="btn ghost">Send report</button></form>`:`<p><a href="/login?next=/listing/${l.id}">Log in to report</a></p>`}</details>`:''}
  </div>
  <aside><div class="box seller-card"><a class="who" href="/seller/${seller.id}"><span class="avatar" aria-hidden="true">${esc((seller.business||seller.name)[0].toUpperCase())}</span><span><b>${esc(seller.business||seller.name)}</b><small>Member since ${U.date(seller.created)}</small></span></a>
     <p class="meta">${seller.verified?`<span class="pill ok">${icon('badge-check')} Verified</span>`:'<span class="pill">Not verified</span>'} ${ago(seller.last_seen)?`<span class="pill">${icon('clock')} ${ago(seller.last_seen)}</span>`:''} <span>${sellerCount} active ${sellerCount===1?'listing':'listings'}</span></p>
     ${enquiry}
     ${wa&&!own?`<a class="btn whatsapp" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(`Hi, I saw "${l.title}" on OneBazaar: ${url}`)}">${icon('message-circle')} Enquire on WhatsApp</a>`:''}
     ${l.phone&&live?`<a class="btn ghost" href="tel:${esc(l.phone.replace(/[^\d+]/g,''))}">${icon('phone')} ${esc(l.phone)}</a>`:''}</div>
   <div class="box safety">${icon('shield-alert')}<p>Meet in a public place, inspect before you pay, and never share an OTP. OneBazaar does not handle payments. <a href="/safety">Safety tips</a></p></div></aside></div></div>
  ${similar.length?sec('Similar listings', rail(c,similar)):''}
  ${!own&&live?`<div class="stickycta"><span class="price">${U.price(l)}</span><a class="btn accent" href="#enquire">Contact seller</a></div>`:''}`;
  const type = { sale:'Product', business:'LocalBusiness', service:'Service' }[l.type] || 'Thing';
  const ld = { '@context':'https://schema.org', '@type':type, name:l.title, description:l.description.slice(0,300), url, ...(imgs.length?{image:imgs.map(i=>`${c.origin}/uploads/${i}`)}:{}),
    ...(l.type==='sale'&&l.price!=null?{offers:{'@type':'Offer',price:l.price,priceCurrency:'INR',availability:'https://schema.org/InStock'}}:{}) };
  return page(c, { title:`${l.title} in ${l.city}`, desc:l.description.slice(0,150), body, ld, noindex:!live, image:imgs.length?`/uploads/${imgs[0]}`:'', nofloat:true });
});
const visible = id => query({ where:['l.id=?'], args:[+id], limit:1 })[0];
post('/listing/:id/save', auth(c => {
  const id = +c.params.id; if (!one('SELECT 1 x FROM listings WHERE id=?', id)) return fail(404);
  const had = run('DELETE FROM saved WHERE user_id=? AND listing_id=?', c.user.id, id).changes;
  if (!had) run('INSERT INTO saved VALUES(?,?)', c.user.id, id);
  return c.wantsJson ? { json:{ saved:!had } } : redirect(c.back, had?'Removed from saved.':'Saved.');
}));
post('/listing/:id/inquire', auth(c => {
  const l = visible(c.params.id); if (!l || l.user_id===c.user.id) return fail(404);
  const m = str(c,'message',1000); if (!m) return redirect(`/listing/${l.id}`, 'Write a message first.');
  if (one("SELECT COUNT(*) n FROM inquiries WHERE from_id=? AND created>datetime('now','-1 hour')", c.user.id).n >= 20) return redirect(`/listing/${l.id}`, 'You have sent many messages. Try again in an hour.');
  const date = str(c,'wanted_date',10);
  run('INSERT INTO inquiries(listing_id,from_id,message,phone,wanted_date) VALUES(?,?,?,?,?)', l.id, c.user.id, m, str(c,'phone',20), /^\d{4}-\d\d-\d\d$/.test(date)?date:'');
  notify(l.user_id, `${c.user.name} sent a message about “${l.title}”`, '/dashboard#messages');
  return redirect(`/listing/${l.id}`, 'Sent. The seller can see it in their dashboard.');
}));
post('/listing/:id/review', auth(c => {
  const l = visible(c.params.id); if (!l || !['service','business','rent'].includes(l.type) || l.user_id===c.user.id) return fail(404);
  const r = +str(c,'rating'), b = str(c,'body',1000);
  if (![1,2,3,4,5].includes(r) || !b) return redirect(`/listing/${l.id}`, 'Choose a rating and write a review.');
  run('INSERT INTO reviews(listing_id,user_id,rating,body) VALUES(?,?,?,?) ON CONFLICT(listing_id,user_id) DO UPDATE SET rating=excluded.rating, body=excluded.body', l.id, c.user.id, r, b);
  notify(l.user_id, `New review on “${l.title}”`, `/listing/${l.id}#reviews`);
  return redirect(`/listing/${l.id}#reviews`, 'Review posted.');
}));
post('/listing/:id/report', auth(c => {
  const l = visible(c.params.id); if (!l || l.user_id===c.user.id) return fail(404);
  const reason = str(c,'reason'); if (!Object.hasOwn(REASONS, reason)) return redirect(`/listing/${l.id}`, 'Choose a reason.');
  run("INSERT INTO reports(listing_id,user_id,reason,details) VALUES(?,?,?,?) ON CONFLICT(listing_id,user_id) DO UPDATE SET reason=excluded.reason, details=excluded.details, status='open'", l.id, c.user.id, reason, str(c,'details',600));
  // Three separate open reports hide a listing until an administrator looks at it
  if (one("SELECT COUNT(*) n FROM reports WHERE listing_id=? AND status='open'", l.id).n >= 3) {
    run("UPDATE listings SET status='held' WHERE id=?", l.id);
    notify(l.user_id, `“${l.title}” is hidden while we review reports`, `/listing/${l.id}`);
    return redirect('/', 'Thank you. The listing is hidden until it is reviewed.');
  }
  return redirect(`/listing/${l.id}`, 'Thank you. We will review this report.');
}));

// ---------- create / edit ----------
function listingForm(c, v, error) {
  const imgs = v.images ? JSON.parse(v.images) : [], specs = JSON.parse(v.specs || '{}');
  const specFields = Object.entries(SPECS).map(([slug, list]) => `<div class="specset pair" data-cat="${slug}"${v.category===slug?'':' data-off'}>${list.map(s => {
    const name = `spec_${slug}_${s.k}`, val = v.category===slug ? specs[s.k] : '';
    return s.options ? `<label class="field"><span>${s.label}</span><select name="${name}">${opts([['','Not stated'],...s.options.map(o=>[o,o])], val)}</select></label>`
      : field(s.label, name, { type:s.type||'text', value:val||'', attrs:s.type==='number'?'min="0"':'maxlength="60"' }); }).join('')}</div>`).join('');
  const step = (n, title, inner) => `<fieldset class="step" data-n="${n}"><legend>${title}</legend>${inner}</fieldset>`;
  return page(c, { title:v.id?'Edit listing':'Post an Ad', noindex:true, body: head(v.id?'Edit listing':'Post an Ad','Clear photos and a specific title get better responses.') +
  `<div class="wrap narrow sec">${error?`<p class="error" role="alert">${error}</p>`:''}<p class="error" role="alert" data-form-error hidden></p>
  <form method="post" enctype="multipart/form-data" class="box wizard" data-draft="${v.id?'':'ob-draft-'+c.user.id}">${csrf(c)}
  <ol class="steps" hidden>${['Category','Details','Price and place','Photos','Review'].map(s=>`<li>${s}</li>`).join('')}</ol>
  ${step(1,'Category',`<label class="field"><span>Category</span><select name="category" required>${catOpts(v.category,'Choose a category')}</select></label>
    <label class="field"><span>Listing type</span><select name="type" required>${opts(Object.entries(TYPES), v.type||'sale')}</select></label>`)}
  ${step(2,'Details',`${field('Title','title',{value:v.title,req:true,attrs:'minlength="5" maxlength="90"'})}
    ${area('Description','description',{value:v.description,req:true,attrs:'minlength="20" maxlength="4000"'})}${specFields}`)}
  ${step(3,'Price and place',`<div class="pair">${field('Price (₹)','price',{type:'number',value:v.price??'',attrs:'min="0" step="1"',hint:'Leave empty for “on request”.'})}<label class="field"><span>Price is</span><select name="unit">${opts(Object.entries(UNITS).map(([a,b])=>[a,b||'one-time']),v.unit)}</select></label></div>
    ${field('Earlier price (₹, optional)','was_price',{type:'number',value:v.was_price??'',attrs:'min="0" step="1"',hint:'If higher than the price, the listing appears in Deals.'})}
    <div class="pair"><label class="field"><span>City</span><select name="city" required>${cityOpts(v.city||c.city,'Choose a city')}</select></label>${field('Area or locality','locality',{value:v.locality,attrs:'maxlength="80"'})}</div>
    ${field('Phone shown on the listing (optional)','phone',{type:'tel',value:v.phone,attrs:'maxlength="20" inputmode="tel"',hint:'Anyone can see a number you add here.'})}
    <label class="check"><input type="checkbox" name="whatsapp" value="1"${v.whatsapp?' checked':''}> Let buyers message this number on WhatsApp</label>`)}
  ${step(4,'Photos',`<label class="field drop"><span>${icon('image')} Up to 5 photos (JPG, PNG or WebP, 4 MB each)</span><input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple><small>${imgs.length?'Choosing new photos replaces the current ones.':'The first photo is the cover.'}</small></label><div class="preview">${imgs.map(i=>`<img src="/uploads/${esc(i)}" alt="">`).join('')}</div>`)}
  ${step(5,'Review',`<dl class="specs" data-review></dl><p class="muted" data-review-hint>Check your details, then ${v.id?'save':'publish'}. Listings stay live for ${LISTING_DAYS} days and can be renewed.</p>`)}
  <progress max="100" value="0" hidden aria-label="Upload progress"></progress>
  <div class="wiznav"><button type="button" class="btn ghost" data-back hidden>Back</button>${v.id?'':'<button type="button" class="btn ghost" data-save-draft hidden>Save draft</button>'}<button type="button" class="btn" data-next hidden>Continue</button><button class="btn accent" data-publish>${v.id?'Save changes':'Publish listing'}</button></div></form></div>` }, error?400:200);
}
// Phrases common in marketplace scams send a listing to review instead of publishing it
const SUSPICIOUS = /\b(otp|lottery|gift ?card|advance (fee|payment)|registration fee|processing fee|western union|crypto ?(invest|double)|double your money)\b/i;
async function saveListing(c, old) {
  const v = Object.fromEntries(['category','type','title','description','unit','city','locality','phone','price','was_price'].map(k=>[k,str(c,k,k==='description'?4000:90)]));
  const num = s => s===''?null:Number(s);
  v.price = num(v.price); v.was_price = num(v.was_price);
  v.whatsapp = str(c,'whatsapp') === '1' ? 1 : 0;
  v.specs = JSON.stringify(Object.fromEntries((Object.hasOwn(SPECS, v.category)?SPECS[v.category]:[]).map(s => {
    let x = str(c,`spec_${v.category}_${s.k}`,60);
    if (s.options && !s.options.includes(x)) x = '';
    if (s.type==='number' && !/^\d{1,9}$/.test(x)) x = '';
    return [s.k, x]; }).filter(x=>x[1])));
  const keep = { ...v, id:old?.id, images:old?.images };
  const open = Q.openCategories().some(k=>k.slug===v.category) || old?.category===v.category;
  const bad = !open?'Choose a category.': !Object.hasOwn(TYPES, v.type)?'Choose a listing type.': v.title.length<5?'Title needs at least 5 characters.': v.description.length<20?'Description needs at least 20 characters.':
    !CITIES.includes(v.city)?'Choose a city.': !Object.hasOwn(UNITS, v.unit)?'Choose a price unit.': [v.price,v.was_price].some(n=>n!==null&&!(Number.isSafeInteger(n)&&n>=0))?'Prices must be whole numbers.':
    v.whatsapp&&!waNumber(v.phone)?'Add a 10-digit Indian mobile number to use WhatsApp.':
    !old&&one("SELECT COUNT(*) n FROM listings WHERE user_id=? AND created>datetime('now','-1 day')", c.user.id).n>=10?'You can publish 10 listings a day. Try again tomorrow.':
    !old&&one("SELECT 1 x FROM listings WHERE user_id=? AND lower(title)=lower(?) AND city=? AND status='active'", c.user.id, v.title, v.city)?'You already have an active listing with this title in this city.':null;
  if (bad) return listingForm(c, keep, bad);
  const files = c.form.getAll('photos').filter(f => f && typeof f!=='string' && f.size);
  if (files.length>5) return listingForm(c, keep, 'Choose at most 5 photos.');
  const ready = [];
  for (const f of files) {
    const buf = Buffer.from(await f.arrayBuffer()), ext = sniff(buf);
    if (!ext || buf.length>4*1024*1024) return listingForm(c, keep, 'Each photo must be a JPG, PNG or WebP under 4 MB.');
    ready.push([crypto.randomUUID()+'.'+ext, buf]);
  }
  ready.forEach(([n,b]) => fs.writeFileSync(path.join(UPLOADS,n), b));
  const images = ready.length ? JSON.stringify(ready.map(r=>r[0])) : old?.images || '[]';
  if (old && ready.length) unlink(JSON.parse(old.images));
  const cols = ['title','description','category','type','city','locality','price','was_price','unit','phone','whatsapp','specs'], vals = cols.map(k=>v[k]);
  const hold = SUSPICIOUS.test(v.title+' '+v.description) && !c.user.is_admin;
  let id = old?.id;
  if (old) run(`UPDATE listings SET ${cols.map(k=>k+'=?')}, images=?, status=? WHERE id=?`, ...vals, images, hold?'held':old.status, id);
  else id = Number(run(`INSERT INTO listings(${cols},images,user_id,status,expires) VALUES(${cols.map(()=>'?')},?,?,?,?)`, ...vals, images, c.user.id, hold?'held':'active', Date.now()+LISTING_DAYS*864e5).lastInsertRowid);
  if (hold) return redirect(`/listing/${id}`, 'Saved. An administrator will review it before it goes live.');
  if (!old) Q.alertSavedSearches(id);
  return redirect(`/listing/${id}`, old?'Changes saved.':'Published.');
}
get('/post', auth(c => { const t = c.url.searchParams.get('type'); return listingForm(c, { type:Object.hasOwn(TYPES,t||'')?t:'sale', phone:c.user.phone }); }));
post('/post', auth(c => saveListing(c)));
const owned = h => auth(c => { const l = one('SELECT * FROM listings WHERE id=?', +c.params.id); return l && (l.user_id===c.user.id || c.user.is_admin) ? h(c,l) : fail(404); });
get('/listing/:id/edit', owned((c,l) => listingForm(c,l)));
post('/listing/:id/edit', owned((c,l) => saveListing(c,l)));
post('/listing/:id/status', owned((c,l) => {
  const s = str(c,'status'); if (!['active','sold','paused','renew'].includes(s)) return fail(400);
  if (l.status==='held' && !c.user.is_admin) return redirect('/dashboard', 'This listing is waiting for review.');
  if (s==='renew' || s==='active') run("UPDATE listings SET status='active', expires=? WHERE id=?", s==='renew'||l.expires<Date.now() ? Date.now()+LISTING_DAYS*864e5 : l.expires, l.id);
  else run('UPDATE listings SET status=? WHERE id=?', s, l.id);
  return redirect(c.back, s==='renew'?`Renewed for ${LISTING_DAYS} days.`:'Status updated.');
}));
post('/listing/:id/delete', owned((c,l) => { run('DELETE FROM listings WHERE id=?', l.id); unlink(JSON.parse(l.images)); return redirect(c.back.startsWith('/admin')?c.back:'/dashboard', 'Listing deleted.'); }));

require('./account');
require('./engage');
require('./admin');
module.exports = routes;
