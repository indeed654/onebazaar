// One place for "which listings are public" and how search filters work.
const { all, one, notify, setting } = require('./db');
const { CATEGORIES, CITIES, TYPES } = require('./data');

const NOW = "CAST(strftime('%s','now') AS INTEGER)*1000";
const LIVE = `l.status='active' AND l.expires>${NOW} AND u.suspended=0`;
const BASE = `SELECT l.*, u.verified, u.name seller, u.business,
  (SELECT AVG(rating) FROM reviews r WHERE r.listing_id=l.id AND r.hidden=0) rating,
  (SELECT COUNT(*) FROM reviews r WHERE r.listing_id=l.id AND r.hidden=0) nrev FROM listings l JOIN users u ON u.id=l.user_id`;
const NEWEST = 'l.featured DESC, l.created DESC, l.id DESC';
function query({ where=[], args=[], order=NEWEST, limit=8, offset=0 }={}) {
  return all(`${BASE} WHERE ${[LIVE, ...where].join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`, ...args, limit, offset);
}
const count = (where=[], args=[]) => one(`SELECT COUNT(*) n FROM listings l JOIN users u ON u.id=l.user_id WHERE ${[LIVE, ...where].join(' AND ')}`, ...args).n;
const inList = slugs => `l.category IN (${slugs.map(()=>'?')})`;

const SORTS = { new:NEWEST, low:'l.price IS NULL, l.price', high:'l.price IS NULL, l.price DESC', popular:'l.views DESC, l.id DESC', rating:'rating IS NULL, rating DESC, l.id DESC' };
const KEYS = ['q','city','category','type','min','max','locality','days','photos','verified','sort'];
function readFilters(params, fixed={}, city='') {
  const f = Object.fromEntries(KEYS.map(k => [k, (params.get(k)||'').slice(0,80)]));
  f.city = params.get('city') ?? city;
  if (!CITIES.includes(f.city)) f.city = '';
  if (fixed.category) f.category = fixed.category;
  if (fixed.type) f.type = fixed.type;
  if (!Object.hasOwn(SORTS, f.sort)) f.sort = 'new';
  return f;
}
function conditions(f, fixed={}) {
  const where = [], args = [];
  for (const w of (f.q||'').split(/\s+/).filter(Boolean).slice(0,6)) {
    if (/^(for|in|on|the|a|near|me)$/i.test(w)) continue;
    if (/^rent(al)?$/i.test(w)) { where.push("l.type='rent'"); continue; }
    const like = `%${w.replace(/[\\%_]/g,'\\$&')}%`;
    const slugs = CATEGORIES.filter(k=>w.length>2 && k.name.toLowerCase().includes(w.toLowerCase().replace(/s$/,''))).map(k=>k.slug);
    where.push(`(l.title LIKE ? ESCAPE '\\' OR l.description LIKE ? ESCAPE '\\' OR l.locality LIKE ? ESCAPE '\\'${slugs.length?` OR ${inList(slugs)}`:''})`);
    args.push(like, like, like, ...slugs);
  }
  if (f.city) { where.push('l.city=?'); args.push(f.city); }
  if (f.category) { where.push('l.category=?'); args.push(f.category); }
  if (f.type && Object.hasOwn(TYPES, f.type)) { where.push('l.type=?'); args.push(f.type); }
  if (f.locality) { where.push("instr(lower(l.locality),?)>0"); args.push(f.locality.toLowerCase()); }
  for (const [k,op] of [['min','>='],['max','<=']]) if (f[k] !== '' && f[k] !== undefined && !isNaN(f[k])) { where.push(`l.price${op}?`); args.push(+f[k]); }
  if (['1','7','30'].includes(f.days)) where.push(`l.created >= datetime('now','-${f.days} days')`);
  if (f.photos === '1') where.push("l.images<>'[]'");
  if (f.verified === '1') where.push('u.verified=1');
  if (fixed.slugs) { where.push(inList(fixed.slugs)); args.push(...fixed.slugs); }
  if (fixed.deals) where.push('l.was_price > l.price');
  return { where, args };
}
// Tell people with a matching saved search about a newly published listing
function alertSavedSearches(listingId) {
  const owner = one('SELECT user_id, title FROM listings WHERE id=?', listingId);
  for (const s of all('SELECT * FROM saved_searches WHERE user_id<>?', owner.user_id)) {
    const params = new URLSearchParams(s.query), { where, args } = conditions(readFilters(params));
    if (count([...where, 'l.id=?'], [...args, listingId])) notify(s.user_id, `New match for “${s.name}”: ${owner.title}`, `/listing/${listingId}`);
  }
}
const hiddenCategories = () => new Set(setting('hidden_categories').split(',').filter(Boolean));
const openCategories = () => { const h = hiddenCategories(); return CATEGORIES.filter(c=>!h.has(c.slug)); };
module.exports = { NOW, LIVE, BASE, NEWEST, query, count, inList, SORTS, KEYS, readFilters, conditions, alertSavedSearches, hiddenCategories, openCategories };
