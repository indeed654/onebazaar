const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { db, UPLOADS } = require('./src/db');
const routes = require('./src/pages');
const { layout, empty } = require('./src/ui');
const { CATEGORIES, HUBS, CITIES } = require('./src/data');

const PROD = process.env.NODE_ENV === 'production';
const PUB = path.join(__dirname, 'public');
const MIME = { css:'text/css', js:'text/javascript', woff2:'font/woff2', txt:'text/plain', jpg:'image/jpeg', png:'image/png', webp:'image/webp', svg:'image/svg+xml' };
const social = ['Instagram','Facebook','X','YouTube','LinkedIn'].map(n=>[n, process.env['SOCIAL_'+n.toUpperCase()]]).filter(x=>x[1]);
const SEC = { 'X-Content-Type-Options':'nosniff', 'X-Frame-Options':'DENY', 'Referrer-Policy':'strict-origin-when-cross-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()', 'Content-Security-Policy':"default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  ...(PROD ? { 'Strict-Transport-Security':'max-age=31536000' } : {}) };
const hits = new Map();
setInterval(() => hits.clear(), 10*60*1000).unref();
const limited = (key, max) => { const n = (hits.get(key)||0)+1; hits.set(key,n); return n>max; };

function send(req, res, status, body, headers={}) {
  const h = { ...SEC, ...headers };
  if (/text|javascript|json|xml/.test(h['Content-Type']||'') && /\bgzip\b/.test(req.headers['accept-encoding']||'')) { body = zlib.gzipSync(body); h['Content-Encoding']='gzip'; h.Vary='Accept-Encoding'; }
  res.writeHead(status, h); res.end(req.method==='HEAD' ? undefined : body);
}
const readBody = (req, max) => new Promise((ok, no) => {
  let size = 0; const parts = [];
  req.on('data', d => { size += d.length; if (size > max) { no(Object.assign(new Error('too large'), { status:413 })); req.removeAllListeners('data'); req.resume(); } else parts.push(d); });
  req.on('end', () => ok(Buffer.concat(parts))); req.on('error', no);
});

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const method = req.method === 'HEAD' ? 'GET' : req.method;

  const file = url.pathname.startsWith('/uploads/') ? path.join(UPLOADS, path.basename(url.pathname))
    : /^\/(style\.css|app\.js|fonts\/[\w-]+\.(woff2|txt)|art\/[\w-]+\.svg)$/.test(url.pathname) ? path.join(PUB, url.pathname) : null;
  if (file) {
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(req,res,404,'Not found',{'Content-Type':'text/plain'});
    return send(req,res,200,fs.readFileSync(file),{ 'Content-Type':MIME[file.split('.').pop()]||'application/octet-stream',
      'Cache-Control': /uploads|fonts/.test(url.pathname) ? 'public, max-age=31536000, immutable' : 'public, max-age=300' });
  }
  const origin = (process.env.SITE_URL || `http://${/^[\w.\-:\[\]]+$/.test(req.headers.host||'') ? req.headers.host : 'localhost'}`).replace(/\/$/,'');
  if (url.pathname === '/robots.txt') return send(req,res,200,`User-agent: *\n${['/dashboard','/admin','/api/','/compare','/notifications','/saved','/reset','/verify-email'].map(p=>'Disallow: '+p).join('\n')}\nSitemap: ${origin}/sitemap.xml\n`,{'Content-Type':'text/plain'});
  if (url.pathname === '/sitemap.xml') {
    const live = require('./src/query').query({ limit:40000 });
    const urls = ['/','/categories','/deals','/locations','/about','/contact','/help','/safety',...Object.keys(HUBS),...CATEGORIES.map(c=>'/category/'+c.slug),
      ...live.map(l=>'/listing/'+l.id), ...new Set(live.map(l=>'/seller/'+l.user_id))];
    const x = s => s.replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
    return send(req,res,200,`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u=>`<url><loc>${x(origin+u)}</loc></url>`).join('')}</urlset>`,{'Content-Type':'application/xml'});
  }

  const cookies = Object.fromEntries((req.headers.cookie||'').split(';').map(s=>s.trim().split('=')).filter(x=>x.length===2));
  const out = [];
  const cookie = (k,v,age) => out.push(`${k}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${PROD?'; Secure':''}`);
  let csrfToken = /^[a-f0-9]{32}$/.test(cookies.csrf||'') ? cookies.csrf : null;
  if (!csrfToken) { csrfToken = crypto.randomBytes(16).toString('hex'); cookie('csrf', csrfToken, 60*60*24*30); }
  const sha = t => crypto.createHash('sha256').update(t).digest('hex');
  const user = cookies.sid ? db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.suspended=0').get(sha(cookies.sid), Date.now()) : undefined;
  let city = ''; try { city = decodeURIComponent(cookies.city||''); } catch {}
  if (!CITIES.includes(city)) city = '';
  const viewed = /^[\d.]{1,80}$/.test(cookies.rv||'') ? cookies.rv.split('.').map(Number).filter(Boolean) : [];
  if (user) db.prepare("UPDATE users SET last_seen=CURRENT_TIMESTAMP WHERE id=? AND (last_seen='' OR last_seen < datetime('now','-10 minutes'))").run(user.id);
  let flash = ''; try { flash = decodeURIComponent(cookies.flash||''); } catch {}
  if (flash && method==='GET' && url.pathname!=='/api/suggest') cookie('flash','',0);
  let back = '/'; try { const r = new URL(req.headers.referer); if (r.host===req.headers.host) back = r.pathname+r.search; } catch {}

  const c = { method, url, path:url.pathname, user, city, flash, back, csrf:csrfToken, social, origin, viewed,
    unread: user ? db.prepare('SELECT COUNT(*) n FROM notices WHERE user_id=? AND seen=0').get(user.id).n : 0,
    addViewed: id => cookie('rv', [id, ...viewed.filter(x=>x!==id)].slice(0,8).join('.'), 60*60*24*30),
    wantsJson: (req.headers.accept||'').includes('application/json'),
    saved: new Set(user ? db.prepare('SELECT listing_id i FROM saved WHERE user_id=?').all(user.id).map(r=>r.i) : []),
    setCity: v => cookie('city', encodeURIComponent(v), 60*60*24*365),
    login: id => { const t = crypto.randomBytes(32).toString('hex'); db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(t), id, Date.now()+30*864e5); cookie('sid', t, 60*60*24*30); },
    logout: () => { if (cookies.sid) db.prepare('DELETE FROM sessions WHERE token=?').run(sha(cookies.sid)); cookie('sid','',0); } };

  const finish = r => {
    if (out.length) res.setHeader('Set-Cookie', out);
    if (r.redirect && c.wantsJson) { if (r.flash) { out.push(`flash=${encodeURIComponent(r.flash)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=60`); res.setHeader('Set-Cookie', out); } return send(req,res,200,JSON.stringify({ location:r.redirect }),{'Content-Type':'application/json','Cache-Control':'no-store'}); }
    if (r.redirect) { if (r.flash) { out.push(`flash=${encodeURIComponent(r.flash)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=60`); res.setHeader('Set-Cookie', out); } return send(req,res,303,'',{ Location:r.redirect }); }
    if (r.json) return send(req,res,200,JSON.stringify(r.json),{'Content-Type':'application/json','Cache-Control':'no-store'});
    const status = r.status || 200;
    const messages = { 400:['That request did not work','Go back and try again.'], 403:['Your form expired','Reload the page and submit it again.'], 404:['Page not found','It may have been removed, or the address is mistyped.'], 413:['That upload is too large','Use up to 5 photos of 4 MB each.'], 429:['Too many attempts','Wait a few minutes, then try again.'], 500:['Something went wrong on our side','Try again in a moment, or contact us if it keeps happening.'] };
    const html = r.html || layout(c, { title:messages[status][0], noindex:true, body:`<div class="wrap sec">${empty(messages[status][0], messages[status][1], '/', 'Go to homepage', 'compass')}</div>` });
    return send(req,res,status,html,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'});
  };

  try {
    let found;
    for (const [m, pattern, h] of routes) {
      if (m !== method) continue;
      const keys = [], re = new RegExp('^'+pattern.replace(/:(\w+)/g, (_,k)=>(keys.push(k),'([^/]+)'))+'$'), hit = url.pathname.match(re);
      if (hit) { found = h; c.params = Object.fromEntries(keys.map((k,i)=>[k,hit[i+1]])); break; }
    }
    if (!found) return finish({ status:404 });
    if (method === 'POST') {
      // Browsers send Origin on form posts; refuse other sites even if a cookie was planted
      if (req.headers.origin && req.headers.origin !== 'null') { let host; try { host = new URL(req.headers.origin).host; } catch {} if (host !== req.headers.host) return finish({ status:403 }); }
      const ip = (process.env.TRUST_PROXY && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress;
      if (/^\/(login|register|contact|forgot|reset)$/.test(url.pathname) && limited(ip+url.pathname, 20)) return finish({ status:429 });
      if (limited(ip, 300)) return finish({ status:429 });
      const upload = user && (/^\/(post|listing\/\d+\/edit)$/.test(url.pathname) || (user.is_admin && /^\/admin\/photo\/[\w-]+$/.test(url.pathname)));
      const body = await readBody(req, upload ? 22*1024*1024 : 64*1024);
      const type = req.headers['content-type']||'';
      c.form = type.startsWith('multipart/') ? await new Response(body, { headers:{'content-type':type} }).formData() : new URLSearchParams(body.toString());
      if (c.form.get('_csrf') !== csrfToken) return finish({ status:403 });
    }
    return finish(await found(c));
  } catch (e) {
    if (!e.status) console.error(e);
    return finish({ status:e.status||500 });
  }
}
const server = http.createServer((req,res) => handle(req,res).catch(e => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); }));
if (require.main === module) { const port = process.env.PORT || 3000; server.listen(port, () => console.log(`OneBazaar running at http://localhost:${port}`)); }
module.exports = server;
