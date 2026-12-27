const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $$ = s => document.querySelectorAll(s);

// Reveal below-the-fold items as they scroll in (content stays visible without JS)
if (!calm && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.remove('wait'); io.unobserve(e.target); } }));
  $$('.reveal').forEach(el => { if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('wait'); io.observe(el); } });
}
// Menus close on outside click and Escape, and only one stays open
const menus = $$('details.menu');
addEventListener('click', e => menus.forEach(m => { if (!m.contains(e.target)) m.open = false; }));
addEventListener('keydown', e => { if (e.key === 'Escape') menus.forEach(m => m.open = false); });
const filters = document.querySelector('.filterbox');
if (filters && innerWidth <= 900) filters.open = false;
$$('[data-autosubmit]').forEach(el => el.addEventListener('change', () => el.form.submit()));

// Small wrappers: storage can be unavailable or full
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const keep = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

// Search suggestions
$$('[data-suggest]').forEach(input => {
  const box = input.parentElement.querySelector('.suggest'); let timer, seq = 0, at = -1;
  const ideas = ['Try “2BHK for rent”', 'Try “electrician”', 'Try “used scooter”', 'Try “sofa set”']; let n = 0;
  if (!calm) setInterval(() => { if (!input.value && document.activeElement !== input) input.placeholder = ideas[++n % ideas.length]; }, 3200);
  // Recent searches stay on this device
  input.form.addEventListener('submit', () => { const q = input.value.trim(); if (q) keep('ob-recent', [q, ...load('ob-recent', []).filter(x => x !== q)].slice(0, 5)); });
  const recent = () => {
    const list = load('ob-recent', []); if (input.value || !list.length) return;
    const title = document.createElement('p'), clear = document.createElement('button');
    title.textContent = 'Recent searches'; clear.type = 'button'; clear.textContent = 'Clear';
    clear.addEventListener('mousedown', e => { e.preventDefault(); keep('ob-recent', null); box.hidden = true; });
    title.append(clear);
    box.replaceChildren(title, ...list.map(q => { const a = document.createElement('a'); a.href = '/search?q=' + encodeURIComponent(q); a.textContent = q; return a; }));
    box.hidden = false;
  };
  input.addEventListener('focus', recent);
  input.addEventListener('input', () => {
    clearTimeout(timer); const q = input.value.trim(), mine = ++seq; at = -1;
    if (q.length < 2) { box.hidden = true; recent(); return; }
    box.hidden = false; box.innerHTML = '<div class="skel"></div>';
    timer = setTimeout(async () => {
      try {
        const list = await (await fetch('/api/suggest?q=' + encodeURIComponent(q))).json();
        if (mine !== seq) return;
        box.replaceChildren(...list.map(s => { const a = document.createElement('a'), h = document.createElement('small'); a.href = s.href; a.textContent = s.label; h.textContent = s.hint; a.append(h); return a; }));
        if (!list.length) box.innerHTML = '<p>Press Search to look through all listings.</p>';
      } catch { box.hidden = true; }
    }, 200);
  });
  input.addEventListener('keydown', e => {
    const items = box.querySelectorAll('a');
    if (e.key === 'Escape') box.hidden = true;
    if (!items.length || box.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach((a,i) => a.classList.toggle('on', i === at)); }
    if (e.key === 'Enter' && at >= 0) { e.preventDefault(); location.href = items[at].href; }
  });
  input.addEventListener('blur', () => setTimeout(() => box.hidden = true, 200));
});

// Save without leaving the page
addEventListener('submit', async e => {
  const f = e.target;
  if (f.dataset.confirm && !confirm(f.dataset.confirm)) return e.preventDefault();
  if (!f.classList.contains('savef')) return;
  e.preventDefault();
  const r = await fetch(f.action, { method:'POST', headers:{ Accept:'application/json' }, body:new URLSearchParams(new FormData(f)) }).catch(() => null);
  if (!r?.ok || !r.headers.get('content-type').includes('json')) return f.submit();
  const data = await r.json(), b = f.querySelector('button');
  if (data.location) return location.assign(data.location); // logged out
  const { saved } = data;
  toast(saved ? 'Saved' : 'Removed from saved');
  b.classList.toggle('on', saved); b.setAttribute('aria-pressed', saved);
  const t = b.querySelector('span'); if (t) t.textContent = saved ? 'Saved' : 'Save';
});

function toast(text) {
  document.querySelector('.toast')?.remove();
  const p = Object.assign(document.createElement('p'), { className:'toast', textContent:text }); p.setAttribute('role', 'status');
  document.body.append(p); setTimeout(() => p.remove(), 4000);
}
const first = document.querySelector('.toast'); if (first) setTimeout(() => first.remove(), 6000);

// Gallery: thumbnails, full screen, arrows and swipe
const stage = document.getElementById('hero-img');
if (stage) {
  const thumbs = [...$$('[data-img]')], sources = thumbs.length ? thumbs.map(t => t.dataset.img) : [stage.getAttribute('src')];
  const box = document.querySelector('.lightbox'), big = box.querySelector('img'); let at = 0, startX = null;
  const show = n => { at = (n + sources.length) % sources.length; stage.src = big.src = sources[at]; thumbs.forEach((t, i) => t.setAttribute('aria-current', i === at)); };
  thumbs.forEach((t, i) => t.addEventListener('click', () => show(i)));
  document.querySelector('[data-zoom]').addEventListener('click', () => { show(at); box.showModal(); });
  box.querySelector('[data-close]').addEventListener('click', () => box.close());
  box.querySelectorAll('[data-step]').forEach(b => { b.hidden = sources.length < 2; b.addEventListener('click', () => show(at + +b.dataset.step)); });
  box.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') show(at - 1); if (e.key === 'ArrowRight') show(at + 1); });
  big.addEventListener('pointerdown', e => startX = e.clientX);
  big.addEventListener('pointerup', e => { if (startX !== null && Math.abs(e.clientX - startX) > 40) show(at + (e.clientX < startX ? 1 : -1)); startX = null; });
}

$$('[data-share]').forEach(b => { b.hidden = false; b.addEventListener('click', async () => {
  const url = b.dataset.share;
  if (navigator.share) return navigator.share({ title: document.title, url }).catch(() => {});
  try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast(url); }
}); });

// Compare: up to four listings, remembered on this device
const bar = document.querySelector('.comparebar');
const paint = () => {
  const ids = load('ob-compare', []);
  $$('[data-compare]').forEach(b => { b.hidden = false; b.setAttribute('aria-pressed', ids.includes(+b.dataset.compare)); });
  bar.hidden = !ids.length || location.pathname === '/compare';
  bar.querySelector('span').textContent = ids.length + ' selected';
  bar.querySelector('a').href = '/compare?ids=' + ids.join(',');
};
addEventListener('click', e => {
  const b = e.target.closest('[data-compare]'), clear = e.target.closest('[data-compare-clear]');
  if (clear) { keep('ob-compare', null); if (location.pathname === '/compare') return location.assign('/compare'); paint(); }
  if (!b) return;
  let ids = load('ob-compare', []); const id = +b.dataset.compare;
  if (ids.includes(id)) ids = ids.filter(x => x !== id); else if (ids.length >= 4) return toast('You can compare up to four listings'); else ids.push(id);
  if (!keep('ob-compare', ids)) return toast('Your browser is blocking storage');
  paint();
});
paint();

// Shrink large photos in the browser before upload, then preview them
async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation:'from-image' }), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const cv = Object.assign(document.createElement('canvas'), { width:Math.round(bmp.width*k), height:Math.round(bmp.height*k) });
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const blob = await new Promise(r => cv.toBlob(r, 'image/webp', .82));
    return blob && blob.type === 'image/webp' && blob.size < file.size ? new File([blob], 'photo.webp', { type:blob.type }) : file;
  } catch { return file; }
}
$$('input[type=file]').forEach(input => input.addEventListener('change', async () => {
  const button = input.form.querySelector('button:not([type=button])'); button.disabled = true;
  const data = new DataTransfer(); for (const f of input.files) data.items.add(await shrink(f));
  input.files = data.files; button.disabled = false;
  input.closest('form').querySelector('.preview')?.replaceChildren(...[...input.files].slice(0,5).map(f => { const i = new Image(); i.src = URL.createObjectURL(f); i.alt = f.name; return i; }));
}));

// Five-step listing form. Without JavaScript it is one ordinary form.
const wizard = document.querySelector('.wizard');
if (wizard) {
  const $ = q => wizard.querySelector(q), field = n => wizard.elements.namedItem(n);
  const steps = [...wizard.querySelectorAll('.step')], list = $('.steps'), back = $('[data-back]'), next = $('[data-next]'), publish = $('[data-publish]');
  const draftKey = wizard.dataset.draft, saveDraft = $('[data-save-draft]'), problem = document.querySelector('[data-form-error]'), bar = $('progress');
  let at = 0;
  list.hidden = false; wizard.classList.add('stepped');
  const specs = () => wizard.querySelectorAll('.specset').forEach(s => { const on = s.dataset.cat === field('category').value; s.toggleAttribute('data-off', !on); s.querySelectorAll('input,select').forEach(i => i.disabled = !on); });
  const show = n => {
    at = n; steps.forEach((s, i) => s.hidden = i !== n);
    list.querySelectorAll('li').forEach((li, i) => { li.classList.toggle('done', i < n); li.toggleAttribute('aria-current', i === n); });
    back.hidden = n === 0; next.hidden = n === steps.length - 1; publish.hidden = n !== steps.length - 1;
    if (n === steps.length - 1) review();
  };
  const valid = () => [...steps[at].querySelectorAll('input,select,textarea')].every(i => i.disabled || i.reportValidity());
  const review = () => {
    const out = $('[data-review]'); out.replaceChildren();
    const add = (k, v) => { const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = v || 'Not stated'; row.append(dt, dd); out.append(row); };
    const chosen = n => field(n).selectedOptions[0]?.textContent;
    add('Category', chosen('category')); add('Title', field('title').value); add('Price', field('price').value ? '₹' + Number(field('price').value).toLocaleString('en-IN') : 'On request');
    add('Place', [field('locality').value, field('city').value].filter(Boolean).join(', ')); add('Phone', field('phone').value || 'Not shown');
    wizard.querySelectorAll('.specset:not([data-off]) .field').forEach(f => { const i = f.querySelector('input,select'); if (i.value) add(f.querySelector('span').textContent, i.value); });
    add('New photos', String(field('photos').files.length)); add('Description', field('description').value);
  };
  next.addEventListener('click', () => { if (valid()) { show(at + 1); wizard.scrollIntoView({ block:'start' }); } });
  back.addEventListener('click', () => show(at - 1));
  wizard.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && at < steps.length - 1) { e.preventDefault(); next.click(); } });
  field('category').addEventListener('change', () => {
    specs();
    const slug = field('category').value;
    field('type').value = slug === 'jobs' ? 'job' : slug === 'restaurants' ? 'business' : slug === 'property-rent' || slug.endsWith('rentals') ? 'rent'
      : /cleaning|electricians|plumbers|mechanics|maintenance|labourers|movers|salons/.test(slug) ? 'service' : 'sale';
  });
  // Drafts hold the typed fields only (not photos) on this device
  if (draftKey) {
    const snapshot = () => Object.fromEntries([...wizard.elements].filter(e => e.name && !['_csrf','photos'].includes(e.name) && e.tagName !== 'BUTTON').map(e => [e.name, e.type === 'checkbox' ? e.checked : e.value]));
    const draft = load(draftKey, null);
    if (draft && !field('title').value) {
      for (const [k, v] of Object.entries(draft)) { const e = field(k); if (e) e.type === 'checkbox' ? e.checked = v : e.value = v; }
      toast('Draft restored. Add your photos again.');
    }
    saveDraft.hidden = false;
    saveDraft.addEventListener('click', () => toast(keep(draftKey, snapshot()) ? 'Draft saved on this device' : 'Your browser is blocking storage'));
    wizard.addEventListener('change', () => keep(draftKey, snapshot()));
  }
  specs(); show(0);
  // Upload with a progress bar
  wizard.addEventListener('submit', e => {
    e.preventDefault(); if (at !== steps.length - 1) return;
    const xhr = new XMLHttpRequest(); problem.hidden = true; publish.disabled = true; bar.hidden = false;
    const failed = text => { publish.disabled = false; bar.hidden = true; problem.textContent = text; problem.hidden = false; problem.scrollIntoView({ block:'center' }); };
    xhr.upload.onprogress = p => { if (p.lengthComputable) bar.value = p.loaded / p.total * 100; };
    xhr.onload = () => {
      if (xhr.getResponseHeader('content-type')?.includes('json')) { if (draftKey) keep(draftKey, null); return location.assign(JSON.parse(xhr.responseText).location); }
      const doc = new DOMParser().parseFromString(xhr.responseText, 'text/html');
      failed(doc.querySelector('.error:not([hidden])')?.textContent || doc.querySelector('.empty p')?.textContent || 'Something went wrong. Try again.');
    };
    xhr.onerror = () => failed('The upload did not reach us. Check your connection and try again.');
    xhr.open('POST', wizard.getAttribute('action') || location.pathname); xhr.setRequestHeader('Accept', 'application/json'); xhr.send(new FormData(wizard));
  });
}
