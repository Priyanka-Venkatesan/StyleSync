const view = document.getElementById('view');
const statusBox = document.getElementById('status');
const CATEGORIES = ['Clothes', 'Jewellery and accessories', 'Shawls and scarves', 'Handbags', 'Footwear'];
const OCCASIONS = ['Office', 'Casual outing', 'Party', 'Wedding', 'Festive occasion', 'Other'];
const AESTHETICS = ['No preference', 'Traditional', 'Contemporary', 'Fusion', 'Classic', 'Boho', 'Glam'];

// ---------- storage (stays in this browser) ----------
const dbReady = new Promise((ok, fail) => {
  const r = indexedDB.open('stylesync', 1);
  r.onupgradeneeded = () => ['wardrobe', 'looks', 'sessions'].forEach(s => r.result.createObjectStore(s, { keyPath: 'id' }));
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
});
async function db(store, mode, fn) {
  const d = await dbReady;
  return new Promise((ok, fail) => {
    const tx = d.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(req.result);
    tx.onerror = tx.onabort = () => fail(tx.error);
  });
}
const all = async s => (await db(s, 'readonly', o => o.getAll())).sort((a, b) => b.created - a.created);
const get = (s, id) => db(s, 'readonly', o => o.get(id));
const put = (s, v) => db(s, 'readwrite', o => o.put(v));
const del = (s, id) => db(s, 'readwrite', o => o.delete(id));

// ---------- helpers ----------
// h() sets text safely: nothing from the AI is ever treated as HTML.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat(Infinity).filter(k => k != null && k !== false && k !== ''));
  return el;
}
const say = msg => { statusBox.textContent = msg; };
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const day = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const select = (name, options, value) => h('select', { name }, options.map(o => h('option', { value: o, selected: o === value }, o)));

async function api(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'The server did not respond.');
  return data;
}

// Run an action with a progress message, and show any error.
async function busy(button, message, fn) {
  button.disabled = true; say(message);
  try { await fn(); say(''); }
  catch (e) { say(e.message); setTimeout(() => say(''), 8000); }
  finally { button.disabled = false; }
}

// Shrink photos before upload and storage.
async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error('That file is not a readable photo. Use JPG, PNG or WebP.'); });
  const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
  const c = h('canvas', { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}
const summary = w => ({ id: w.id, category: w.category, type: w.analysis.type, colour: w.analysis.primary_colour, pattern: w.analysis.pattern });

// ---------- screens ----------
async function home() {
  const sessions = (await all('sessions')).slice(0, 6);
  return [
    h('h1', {}, 'Your wardrobe. Your style. Your AI stylist.'),
    h('p', { className: 'row' },
      h('a', { className: 'button', href: '#style' }, 'Style an outfit'),
      h('a', { className: 'button plain', href: '#wardrobe' }, 'My wardrobe'),
      h('a', { className: 'button plain', href: '#saved' }, 'Saved looks')),
    h('h2', {}, 'Recent styling sessions'),
    sessions.length
      ? h('div', { className: 'grid' }, sessions.map(s => h('a', { className: 'tile', href: `#session/${s.id}` },
          h('img', { src: s.image, alt: s.analysis.type }), h('div', {}, s.analysis.type), h('div', { className: 'note' }, `${s.occasion}, ${day(s.created)}`))))
      : h('p', {}, 'No sessions yet. Upload a photo of one outfit to get three looks.')
  ];
}

async function styleScreen() {
  const clothes = (await all('wardrobe')).filter(w => w.category === 'Clothes');
  const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
  const pick = h('select', {}, h('option', { value: '' }, 'None, I am uploading a photo'),
    clothes.map(w => h('option', { value: w.id }, `${w.analysis.primary_colour} ${w.analysis.type}`)));
  const occasion = select('occasion', OCCASIONS, 'Casual outing');
  const aesthetic = select('aesthetic', AESTHETICS, 'No preference');
  const budget = h('input', { type: 'number', min: 50, step: 50, value: 500, list: 'budgets' });
  const go = h('button', { type: 'submit' }, 'Get three looks');

  const form = h('form', { onsubmit: e => {
    e.preventDefault();
    busy(go, 'Looking at your outfit…', async () => {
      const item = pick.value ? await get('wardrobe', pick.value) : null;
      if (!item && !file.files[0]) throw new Error('Choose a photo or a wardrobe item first.');
      const image = item ? item.image : await shrink(file.files[0]);
      const analysis = item ? item.analysis : await api('/api/analyze', { image });
      say('Putting together three looks…');
      const s = { id: uid(), created: Date.now(), image, analysis, sourceId: item?.id || null,
        occasion: occasion.value, aesthetic: aesthetic.value, budget: Number(budget.value) || 0, history: [], tab: 0 };
      const wardrobe = (await all('wardrobe')).filter(w => w.id !== s.sourceId).map(summary);
      s.looks = (await api('/api/style', { ...s, image: undefined, wardrobe })).looks;
      await put('sessions', s);
      location.hash = `#session/${s.id}`;
    });
  } },
    h('label', {}, 'Photo of your clothing item', file),
    h('label', {}, 'Or pick from your wardrobe', pick),
    h('label', {}, 'Occasion', occasion),
    h('label', {}, 'Preferred style', aesthetic),
    h('label', {}, 'Maximum budget per item (₹)', budget),
    h('datalist', { id: 'budgets' }, [300, 500, 1000, 2000].map(v => h('option', { value: v }))),
    go);
  return [h('h1', {}, 'Style an outfit'), h('div', { className: 'cols' }, form)];
}

function shopLinks(query, budget) {
  const q = budget ? `${query} under ${budget}` : query;
  const e = encodeURIComponent(q);
  const slug = encodeURIComponent(query.toLowerCase().replace(/\s+/g, '-'));
  const stores = [
    ['Amazon', `https://www.amazon.in/s?k=${e}`],
    ['Flipkart', `https://www.flipkart.com/search?q=${e}`],
    ['Myntra', `https://www.myntra.com/${slug}?rawQuery=${encodeURIComponent(query)}`]
  ];
  // One quiet control per item; the stores appear only when asked for.
  return h('details', { className: 'shop', name: 'shop' },
    h('summary', {}, 'Find online'),
    h('div', {}, stores.map(([n, url]) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Search ${n} for ${query}` }, n))));
}

async function lookItems(look, budget) {
  const owned = new Map((await all('wardrobe')).map(w => [w.id, w]));
  return h('ul', { className: 'items' }, look.items.map(it => {
    const mine = owned.get(it.owned_id);
    return h('li', {},
      mine && h('img', { src: mine.image, alt: mine.analysis.type }),
      h('div', {},
        h('strong', {}, `${it.slot}: ${it.name}`),
        h('div', {}, it.reason),
        mine ? h('div', { className: 'owned' }, 'Already in your wardrobe') : shopLinks(it.search_query || it.name, budget)));
  }));
}

async function sessionScreen(id) {
  const s = await get('sessions', id);
  if (!s) return [h('p', {}, 'That session no longer exists. '), h('a', { href: '#style' }, 'Style an outfit')];
  const a = s.analysis;
  const facts = [['Type', a.type], ['Main colour', a.primary_colour], ['Other colours', a.secondary_colours.join(', ')],
    ['Pattern', a.pattern], ['Neckline', a.neckline], ['Sleeves', a.sleeves], ['Details', a.details.join(', ')], ['Aesthetic', a.aesthetic]];
  const panel = h('section', {});
  const chatLog = h('div', { className: 'chat' });
  const tabs = h('div', { className: 'tabs', role: 'tablist' });

  async function draw() {
    const look = s.looks[s.tab];
    tabs.replaceChildren(...s.looks.map((l, i) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(i === s.tab),
      onclick: async () => { s.tab = i; await put('sessions', s); draw(); } }, l.name)));
    const save = h('button', { type: 'button', onclick: () => busy(save, 'Saving…', async () => {
      await put('looks', { id: uid(), created: Date.now(), image: s.image, analysis: a, look, occasion: s.occasion, aesthetic: s.aesthetic, budget: s.budget });
      save.textContent = 'Saved';
    }) }, 'Save this look');
    panel.replaceChildren(h('h2', {}, look.summary), h('p', {}, look.why), await lookItems(look, s.budget),
      h('p', { className: 'note' }, 'These are store searches, not product listings. Check price and availability on the store.'), save);
    chatLog.replaceChildren(...s.history.map(m => h('p', { className: m.role }, m.text)));
  }

  const input = h('input', { placeholder: 'Try: silver instead of gold', 'aria-label': 'Message your stylist', required: true });
  const send = h('button', { type: 'submit' }, 'Send');
  const chatForm = h('form', { className: 'row', onsubmit: e => {
    e.preventDefault();
    busy(send, 'Thinking…', async () => {
      const message = input.value.trim();
      if (!message) return;
      const wardrobe = (await all('wardrobe')).filter(w => w.id !== s.sourceId).map(summary);
      const r = await api('/api/chat', { ...s, image: undefined, message, wardrobe });
      s.history.push({ role: 'user', text: message }, { role: 'assistant', text: r.reply });
      if (r.looks) s.looks = r.looks;
      if (r.budget) s.budget = r.budget;
      await put('sessions', s);
      input.value = '';
      await draw();
    });
  } }, input, send);
  input.style.flex = '1'; input.style.width = 'auto';

  await draw();
  return [
    h('h1', {}, a.type),
    h('div', { className: 'cols' },
      h('img', { className: 'photo', src: s.image, alt: a.type }),
      h('div', {}, h('p', {}, `${s.occasion}, ${s.aesthetic.toLowerCase()} style`),
        h('dl', {}, facts.filter(f => f[1]).map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])))),
    tabs, panel, h('h2', {}, 'Ask your stylist'), chatLog, chatForm
  ];
}

async function wardrobeScreen() {
  const items = await all('wardrobe');
  const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, required: true });
  const category = select('category', ['Detect automatically', ...CATEGORIES], 'Detect automatically');
  const add = h('button', { type: 'submit' }, 'Add to wardrobe');
  const form = h('form', { onsubmit: e => {
    e.preventDefault();
    busy(add, 'Reading your photos…', async () => {
      const files = [...file.files];
      for (const [i, f] of files.entries()) {
        say(`Adding ${i + 1} of ${files.length}…`);
        const image = await shrink(f);
        const analysis = await api('/api/analyze', { image });
        const cat = CATEGORIES.includes(category.value) ? category.value : analysis.category;
        await put('wardrobe', { id: uid(), created: Date.now(), image, analysis, category: cat });
      }
      render();
    });
  } }, h('label', {}, 'Photos, one item in each', file), h('label', {}, 'Category', category), add);

  const groups = CATEGORIES.map(c => [c, items.filter(i => i.category === c)]).filter(g => g[1].length);
  return [h('h1', {}, 'My wardrobe'), h('div', { className: 'cols' }, form),
    !items.length && h('p', {}, 'Nothing here yet. Add your earrings, dupattas, bags and shoes so looks use them first.'),
    groups.map(([c, list]) => [h('h2', {}, c), h('div', { className: 'grid' }, list.map(w => h('div', { className: 'tile' },
      h('img', { src: w.image, alt: w.analysis.type }),
      h('div', {}, w.analysis.type),
      h('div', { className: 'note' }, [w.analysis.primary_colour, w.analysis.pattern].filter(Boolean).join(', ')),
      h('button', { className: 'plain', type: 'button', onclick: async () => {
        if (confirm(`Remove this ${w.analysis.type}?`)) { await del('wardrobe', w.id); render(); }
      } }, 'Remove'))))])];
}

async function savedScreen() {
  const looks = await all('looks');
  const cards = await Promise.all(looks.map(async l => h('div', { className: 'tile' },
    h('img', { src: l.image, alt: l.analysis.type }),
    h('h3', {}, `${l.look.name}: ${l.analysis.type}`),
    h('div', { className: 'note' }, `${l.occasion}, saved ${day(l.created)}`),
    h('details', {}, h('summary', {}, 'Accessories and shopping'), await lookItems(l.look, l.budget)),
    h('div', { className: 'row' },
      h('button', { type: 'button', onclick: async () => {
        const { look, ...rest } = l;
        const s = { ...rest, id: uid(), created: Date.now(), sourceId: null, history: [], tab: 0, looks: [look] };
        await put('sessions', s);
        location.hash = `#session/${s.id}`;
      } }, 'Use again'),
      h('button', { className: 'plain', type: 'button', onclick: async () => {
        if (confirm('Delete this saved look?')) { await del('looks', l.id); render(); }
      } }, 'Delete')))));
  return [h('h1', {}, 'Saved looks'),
    looks.length ? h('div', { className: 'grid' }, cards) : h('p', {}, 'No saved looks yet. Save one from a styling session.')];
}

// ---------- router ----------
let turn = 0;
async function render() {
  const mine = ++turn;
  const [page, id] = (location.hash.slice(1) || 'home').split('/');
  const screens = { home, style: styleScreen, wardrobe: wardrobeScreen, saved: savedScreen, session: () => sessionScreen(id) };
  try {
    const nodes = await (screens[page] || home)();
    if (mine !== turn) return;
    view.replaceChildren(...nodes.flat(3).filter(Boolean));
  } catch (e) { say(e.message); }
  document.querySelectorAll('nav a').forEach(a => a.toggleAttribute('aria-current', a.hash === `#${page}`));
}
addEventListener('hashchange', () => { say(''); render(); });
render();
