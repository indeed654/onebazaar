// Shared route helpers
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { UPLOADS, all, one, run, notify } = require('./db');
const { layout } = require('./ui');

const routes = [];
const get = (p, h) => routes.push(['GET', p, h]);
const post = (p, h) => routes.push(['POST', p, h]);
const redirect = (to, flash) => ({ redirect: to, flash });
const fail = status => ({ status });
const page = (c, o, status=200) => ({ status, html: layout(c, o) });
const auth = h => c => c.user ? h(c) : redirect('/login?next=' + encodeURIComponent(c.method === 'GET' ? c.url.pathname : c.back), 'Log in to continue.');
const admin = h => c => c.user?.is_admin ? h(c) : fail(404);
const str = (c, k, max=200) => String(c.form.get(k) ?? '').trim().slice(0, max);
const head = (h, p='', extra='') => `<div class="pagehead"><div class="wrap"><h1>${h}</h1>${p?`<p>${p}</p>`:''}${extra}</div></div>`;
const sec = (h, inner, href, more='See all', cls='') => `<section class="sec ${cls}"><div class="wrap"><div class="sechead"><h2>${h}</h2>${href?`<a href="${href}">${more}</a>`:''}</div>${inner}</div></section>`;
const sniff = b => b[0]===0xff&&b[1]===0xd8?'jpg': b.subarray(0,4).toString('hex')==='89504e47'?'png': b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP'?'webp':null;
const unlink = list => list.forEach(f => fs.rm(path.join(UPLOADS, path.basename(f)), { force:true }, ()=>{}));
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
function issueToken(userId, kind, hours) {
  const t = crypto.randomBytes(32).toString('hex');
  run('DELETE FROM tokens WHERE (user_id=? AND kind=?) OR expires<?', userId, kind, Date.now());
  run('INSERT INTO tokens VALUES(?,?,?,?)', sha(t), userId, kind, Date.now() + hours*36e5);
  return t;
}
const findToken = (t, kind) => one('SELECT * FROM tokens WHERE hash=? AND kind=? AND expires>?', sha(String(t)), kind, Date.now());
module.exports = { routes, get, post, all, one, run, notify, redirect, fail, page, auth, admin, str, head, sec, sniff, unlink, issueToken, findToken, sha };
