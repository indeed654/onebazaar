const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ob-'));
const server = require('../server');
let base;

function client() {
  const jar = {};
  const call = async (url, opts={}) => {
    const r = await fetch(base+url, { redirect:'manual', ...opts, headers:{ cookie:Object.entries(jar).map(([k,v])=>`${k}=${v}`).join('; '), ...opts.headers } });
    for (const s of r.headers.getSetCookie()) { const [k,v] = s.split(';')[0].split('='); jar[k]=v; }
    return { status:r.status, location:r.headers.get('location'), text:await r.text() };
  };
  const post = async (url, fields, files=[]) => {
    if (!jar.csrf) await call('/');
    const body = new FormData();
    for (const [k,v] of Object.entries({ _csrf:jar.csrf, ...fields })) body.append(k,v);
    for (const f of files) body.append('photos', f, 'p.png');
    return call(url, { method:'POST', body });
  };
  return { get:call, post, jar };
}
const PNG = new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')]);

test('marketplace journeys', async t => {
  await new Promise(r => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.close());
  const anon = client(), seller = client(), buyer = client();

  for (const p of ['/','/categories','/services','/rentals','/deals','/locations','/properties','/businesses','/search','/category/cars','/about','/contact','/help','/terms','/privacy','/login','/register','/sitemap.xml','/robots.txt'])
    assert.equal((await anon.get(p)).status, 200, p);
  assert.equal((await anon.get('/nope')).status, 404);
  assert.equal((await anon.get('/admin')).status, 404);
  assert.match((await anon.get('/post')).location, /^\/login/);

  assert.equal((await seller.post('/register', { name:'Asha', email:'a@example.com', password:'password123' })).status, 303);
  assert.equal((await buyer.post('/register', { name:'Ravi', email:'r@example.com', password:'password123' })).status, 303);
  assert.equal((await anon.post('/login', { email:'a@example.com', password:'wrongpass1' })).status, 400);
  assert.equal((await client().post('/login?next=//evil.com', { email:'a@example.com', password:'password123' })).location, '/dashboard');

  const listing = { category:'electricians', type:'service', title:'Home wiring <script>', description:'Wiring, switchboards and fan fitting at home.', city:'Jaipur', locality:'Malviya Nagar', price:'300', was_price:'400', unit:'visit', phone:'' };
  assert.equal((await seller.post('/post', { ...listing, title:'x' })).status, 400);
  assert.equal((await seller.post('/post', listing, [new Blob(['not an image'])])).status, 400);
  const made = await seller.post('/post', listing, [PNG]);
  assert.equal(made.status, 303); const url = made.location;

  const page = await anon.get(url);
  assert.ok(page.text.includes('Home wiring &lt;script&gt;'));
  const img = page.text.match(/\/uploads\/[\w-]+\.png/)[0];
  assert.equal((await anon.get(img)).status, 200);

  const found = async qs => (await anon.get('/search?'+qs)).text.includes('Home wiring');
  assert.ok(await found('q=wiring&city=Jaipur&category=electricians&max=500'));
  assert.ok(await found('q=electrician'));
  assert.ok(!await found('city=Pune'));
  assert.ok(!await found('max=100'));
  assert.ok(!await found('q=%25'));
  assert.ok((await anon.get('/deals')).text.includes('Home wiring'));
  assert.equal(JSON.parse((await anon.get('/api/suggest?q=wiri')).text)[0].href, url);

  await buyer.post(url+'/save', {});
  assert.ok((await buyer.get('/saved')).text.includes('Home wiring'));
  await buyer.post(url+'/save', {});
  assert.ok(!(await buyer.get('/saved')).text.includes('Home wiring'));

  await buyer.post(url+'/inquire', { message:'Can you come Sunday?', wanted_date:'2027-01-03' });
  assert.ok((await seller.get('/dashboard')).text.includes('Can you come Sunday?'));
  await buyer.post(url+'/review', { rating:'5', body:'Neat work.' });
  assert.ok((await anon.get(url)).text.includes('Neat work.'));
  assert.equal((await seller.post(url+'/review', { rating:'5', body:'self' })).status, 404);

  assert.equal((await buyer.get(url+'/edit')).status, 404);
  assert.equal((await buyer.post(url+'/delete', {})).status, 404);
  assert.equal((await seller.post(url+'/edit', { ...listing, title:'Home wiring and repairs' })).status, 303);
  assert.equal((await seller.post(url+'/status', { status:'sold' })).status, 303);
  assert.ok(!await found('q=wiring'));
  assert.equal((await anon.get(url)).status, 404);

  assert.equal((await anon.get('/contact', { method:'POST', body:new URLSearchParams({ name:'x' }) })).status, 403);
  assert.equal((await anon.post('/contact', { name:'N', email:'n@example.com', message:'Hi' })).status, 303);
  require('../src/db').db.prepare("UPDATE users SET is_admin=1 WHERE email='a@example.com'").run();
  assert.ok((await seller.get('/admin?tab=messages')).text.includes('n@example.com'));

  assert.equal((await seller.post(url+'/delete', {})).status, 303);
  assert.equal((await seller.get(url)).status, 404);
  await seller.post('/logout', {});
  assert.match((await seller.get('/dashboard')).location, /^\/login/);
});

test('official contact details', async t => {
  await new Promise(r => server.listen(0, r)); const url = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.close());
  for (const p of ['/', '/contact', '/help']) {
    const html = await (await fetch(url+p)).text();
    for (const link of ['mailto:nitgod10@gmail.com','tel:+919306373500','https://wa.me/919306373500']) assert.ok(html.includes(link), `${p} ${link}`);
  }
});

test('homepage photos are admin only and fonts are served', async t => {
  await new Promise(r => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.close());
  for (const f of ['serif-latin','serif-italic-latin','inter-latin']) assert.equal((await fetch(`${base}/fonts/${f}.woff2`)).status, 200, f);
  for (const f of ['hero-main','hero-side','hero-small','homes','cars','furniture','services','rentals','business']) assert.equal((await fetch(`${base}/art/${f}.svg`)).headers.get('content-type'), 'image/svg+xml', f);
  const user = client(), boss = client();
  await user.post('/register', { name:'U', email:'u@example.com', password:'password123' });
  await boss.post('/register', { name:'B', email:'b@example.com', password:'password123' });
  require('../src/db').db.prepare("UPDATE users SET is_admin=1 WHERE email='b@example.com'").run();
  assert.equal((await user.post('/admin/photo/hero-main', {}, [PNG])).status, 404);
  assert.equal((await boss.post('/admin/photo/nope', {}, [PNG])).status, 404);
  await boss.post('/admin/photo/hero-main', {}, [new Blob(['not an image'])]);
  assert.ok(!(await user.get('/')).text.includes('site-hero-main'));
  await boss.post('/admin/photo/hero-main', {}, [PNG]);
  const src = (await user.get('/')).text.match(/\/uploads\/site-hero-main--[\w-]+\.png/)[0];
  assert.equal((await user.get(src)).status, 200);
  await boss.post('/admin/photo/hero-main/remove', {});
  assert.ok(!(await user.get('/')).text.includes('site-hero-main'));
});
