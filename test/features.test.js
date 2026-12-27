const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { DatabaseSync } = require('node:sqlite');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ob-v1-'));
process.env.DATA_DIR = dir;

// Start from a database in the previous version's shape, with data in it
const old = new DatabaseSync(path.join(dir, 'onebazaar.db'));
old.exec(fs.readFileSync(path.join(__dirname, 'fixtures', 'schema-v1.sql'), 'utf8'));
old.exec(`INSERT INTO users(name,email,pass,verified) VALUES('Old Seller','old@example.com','x:y',1);
INSERT INTO listings(user_id,title,description,category,type,city,price) VALUES(1,'Existing almirah','An older listing that must survive.','furniture','sale','Pune',900);`);
old.close();

const server = require('../server');
const { one, run } = require('../src/db');
let base, smtp; const mails = [];

function client() {
  const jar = {};
  const get = async (url, opts={}) => {
    const r = await fetch(base+url, { redirect:'manual', ...opts, headers:{ cookie:Object.entries(jar).map(([k,v])=>`${k}=${v}`).join('; '), ...opts.headers } });
    for (const s of r.headers.getSetCookie()) { const [k,v] = s.split(';')[0].split('='); jar[k]=v; }
    return { status:r.status, location:r.headers.get('location'), text:await r.text() };
  };
  const post = async (url, fields={}, headers={}) => { if (!jar.csrf) await get('/'); return get(url, { method:'POST', headers, body:new URLSearchParams({ _csrf:jar.csrf, ...fields }) }); };
  return { get, post, jar };
}
const signUp = async (name, email) => { const c = client(); assert.equal((await c.post('/register', { name, email, password:'password123' })).status, 303); return c; };
const lastLink = async re => { for (let i=0;i<50;i++) { const m = mails.at(-1)?.match(re); if (m) return m[0]; await new Promise(r=>setTimeout(r,20)); } throw new Error('no mail'); };
const ad = { category:'furniture', type:'sale', title:'Teak study table', description:'A solid teak table with two drawers.', city:'Pune', price:'4000', unit:'' };

test.before(async () => {
  // A tiny local SMTP server that records what the app sends
  smtp = net.createServer(sock => { let data = false, body = '';
    sock.write('220 test\r\n');
    sock.on('data', d => { for (const line of d.toString().split('\r\n')) {
      if (data) { if (line === '.') { data = false; mails.push(Buffer.from(body, 'base64').toString()); sock.write('250 ok\r\n'); } else if (/^[A-Za-z0-9+/=]+$/.test(line) && line.length>20) body += line; }
      else if (line === 'DATA') { data = true; body = ''; sock.write('354 go\r\n'); }
      else if (line.startsWith('QUIT')) sock.end('221 bye\r\n');
      else if (line) sock.write('250 ok\r\n'); } });
  });
  await new Promise(r => smtp.listen(0, '127.0.0.1', r));
  await new Promise(r => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`;
  Object.assign(process.env, { SMTP_HOST:'127.0.0.1', SMTP_PORT:String(smtp.address().port), SMTP_SECURE:'0', MAIL_FROM:'no-reply@example.com', SITE_URL:base });
});
test.after(() => { server.close(); smtp.close(); });

test('old data survives the migration and a backup is written', async () => {
  assert.ok(fs.readdirSync(dir).some(f => f.startsWith('backup-before-v1')));
  assert.ok((await client().get('/search?q=almirah')).text.includes('Existing almirah'));
  assert.equal(one('SELECT verified v FROM users WHERE id=1').v, 1);
});

test('email confirmation and password reset', async () => {
  const user = await signUp('Meera', 'meera@example.com');
  await user.get((await lastLink(/\/verify-email\?token=\w+/)));
  assert.equal(one("SELECT email_verified v FROM users WHERE email='meera@example.com'").v, 1);
  const anon = client();
  await anon.post('/forgot', { email:'nobody@example.com' });
  await anon.post('/forgot', { email:'meera@example.com' });
  const link = await lastLink(/\/reset\?token=\w+/), token = link.split('=')[1];
  assert.equal((await anon.post('/reset', { token, password:'short' })).status, 400);
  assert.equal((await anon.post('/reset', { token, password:'brandnewpass' })).status, 303);
  assert.equal((await anon.post('/reset', { token, password:'anotherpass1' })).status, 400, 'single use');
  assert.equal((await user.get('/dashboard')).status, 303, 'old sessions end');
  assert.equal((await anon.post('/login', { email:'meera@example.com', password:'brandnewpass' })).status, 303);
});

test('saved search, specs, WhatsApp opt-in, notifications, compare, recently viewed', async () => {
  const buyer = await signUp('Buyer', 'buyer@example.com'), seller = await signUp('Seller', 'seller@example.com');
  await buyer.post('/searches', { query:'q=teak&city=Pune' });
  assert.equal((await seller.post('/post', { ...ad, whatsapp:'1', phone:'123' })).status, 400);
  const made = await seller.post('/post', { ...ad, whatsapp:'1', phone:'98765 43210', spec_furniture_material:'Teak', spec_furniture_condition:'Good', spec_cars_year:'2001' });
  const url = made.location, id = url.split('/').pop();
  assert.deepEqual(JSON.parse(one('SELECT specs FROM listings WHERE id=?', id).specs), { material:'Teak', condition:'Good' });
  assert.ok((await buyer.get('/notifications')).text.includes('New match'));
  const page = await buyer.get(url);
  assert.ok(page.text.includes('https://wa.me/919876543210?text=') && page.text.includes('rel="canonical"'));
  assert.ok((await buyer.get('/')).text.includes('Recently viewed'));
  assert.ok((await buyer.get(`/compare?ids=1,${id}`)).text.includes('Existing almirah'));
  assert.equal((await seller.post('/post', ad)).status, 400, 'duplicate title refused');
});

test('bad input that used to slip through is refused', async () => {
  const s = await signUp('Probe', 'probe@example.com');
  assert.equal((await s.post('/post', { ...ad, type:'constructor' })).status, 400);
  assert.equal((await s.post('/post', { ...ad, unit:'toString' })).status, 400);
  assert.equal((await s.get('/search?sort=constructor')).status, 200);
  assert.equal((await s.post('/post', ad, { origin:'https://evil.example' })).status, 403);
});

test('reports, moderation, expiry and permissions', async () => {
  const seller = await signUp('S2', 's2@example.com');
  const url = (await seller.post('/post', { ...ad, title:'Cane chair set' })).location, id = url.split('/').pop();
  const reporters = [];
  for (let i=0;i<3;i++) { const r = await signUp('R'+i, `r${i}@example.com`); reporters.push(r); await r.post(url+'/report', { reason:'fraud' }); }
  assert.equal(one('SELECT status s FROM listings WHERE id=?', id).s, 'held');
  assert.equal((await client().get(url)).status, 404);
  await seller.post(url+'/status', { status:'active' });
  assert.equal(one('SELECT status s FROM listings WHERE id=?', id).s, 'held', 'seller cannot release a hold');
  for (const p of ['/admin','/admin?tab=users']) assert.equal((await seller.get(p)).status, 404);
  for (const p of ['/admin/moderate/'+id,'/admin/reset-link/1','/admin/suspend/1','/admin/home','/admin/category/cars']) assert.equal((await seller.post(p, { action:'approve' })).status, 404, p);

  const boss = await signUp('Boss', 'boss@example.com');
  run("UPDATE users SET is_admin=1 WHERE email='boss@example.com'");
  for (const t of ['overview','reports','listings','users','verification','reviews','categories','home','messages']) assert.equal((await boss.get('/admin?tab='+t)).status, 200, t);
  await boss.post('/admin/moderate/'+id, { action:'approve' });
  assert.equal((await client().get(url)).status, 200);

  run('UPDATE listings SET expires=? WHERE id=?', Date.now()-1000, id);
  assert.equal((await client().get(url)).status, 404);
  assert.ok((await seller.get('/dashboard')).text.includes('data-state="expired"'));
  await seller.post(url+'/status', { status:'renew' });
  assert.equal((await client().get(url)).status, 200);

  const held = (await seller.post('/post', { ...ad, title:'Easy money offer', description:'Pay a registration fee and share your OTP to start.' })).location;
  assert.equal((await client().get(held)).status, 404);

  await seller.post('/verification', { details:'Shop 4, Main Road, Pune. Open daily.' });
  const req = one('SELECT id FROM verify_requests').id;
  await boss.post('/admin/verification/'+req, { decision:'approved' });
  assert.equal(one("SELECT verified v FROM users WHERE email='s2@example.com'").v, 1);
  await seller.post('/profile', { name:'Someone Else' });
  assert.equal(one("SELECT verified v FROM users WHERE email='s2@example.com'").v, 0, 'renaming drops the badge');

  const uid = one("SELECT id FROM users WHERE email='s2@example.com'").id;
  await boss.post('/admin/suspend/'+uid);
  assert.equal((await client().get(url)).status, 404);
  assert.equal((await client().post('/login', { email:'s2@example.com', password:'password123' })).status, 400);

  await boss.post('/admin/category/furniture', { hidden:'1' });
  assert.equal((await seller.get('/post')).status, 303);
  assert.equal((await boss.post('/post', { ...ad, title:'Hidden category try' })).status, 400);
  await boss.post('/admin/home', { home_headline:'Hello <b>Pune</b>. Shop near.' });
  assert.ok((await client().get('/')).text.includes('Hello &lt;b&gt;Pune'));
});

test('every public page and hub responds', async () => {
  const c = client();
  for (const p of ['/','/properties','/vehicles','/electronics','/home-living','/services','/rentals','/businesses','/deals','/safety','/compare','/forgot','/seller/1','/listing/1','/sitemap.xml','/robots.txt','/api/suggest?q=al'])
    assert.equal((await c.get(p)).status, 200, p);
});
