'use strict';
const $ = s => document.querySelector(s);
const KEY = 'biblio.v1', CFG = 'biblio.cfg';
const STATUS = { toread: 'Da leggere', reading: 'In lettura', read: 'Letto' };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let books = load(KEY, []);           // include tombstone {id, deleted:true, updated}
let cfg = load(CFG, { token: '', gist: '', gkey: '' });
const f = { q: '', status: '', shelf: '', tag: '', sort: 'added' };
let editing = null;
let view = load('biblio.view', 'grid'), selecting = false; const sel = new Set();

const save = () => { localStorage.setItem(KEY, JSON.stringify(books)); render(); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const live = () => books.filter(b => !b.deleted);
const list = s => (s || '').split(',').map(x => x.trim()).filter(Boolean);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2600); }

/* ---------- libreria ---------- */
function render() {
  const all = live();
  $('#count').textContent = all.length ? `${all.length} libri` : '';
  const shelves = [...new Set(all.flatMap(b => b.shelves || []))].sort();
  const tags = [...new Set(all.flatMap(b => b.tags || []))].sort();
  fillSel('#f-shelf', 'Tutti gli scaffali', shelves, 'shelf');
  fillSel('#f-tag', 'Tutti i tag', tags, 'tag');
  $('#dl-shelves').innerHTML = shelves.map(s => `<option value="${esc(s)}">`).join('');
  $('#dl-tags').innerHTML = tags.map(s => `<option value="${esc(s)}">`).join('');
  $('#status-chips').innerHTML = [['', 'Tutti'], ...Object.entries(STATUS)].map(([k, v]) =>
    `<button class="chip ${f.status === k ? 'on' : ''}" data-s="${k}">${v}${k ? ' ' + all.filter(b => b.status === k).length : ''}</button>`).join('');
  const q = f.q.toLowerCase();
  let r = all.filter(b => (!f.status || b.status === f.status) && (!f.shelf || (b.shelves || []).includes(f.shelf)) &&
    (!f.tag || (b.tags || []).includes(f.tag)) &&
    (!q || [b.title, (b.authors || []).join(' '), b.isbn, b.publisher, (b.tags || []).join(' '), (b.shelves || []).join(' '), b.notes].join(' ').toLowerCase().includes(q)));
  const cmp = {
    added: (a, b) => (b.added || '').localeCompare(a.added || ''),
    title: (a, b) => a.title.localeCompare(b.title, 'it'),
    author: (a, b) => (a.authors?.[0] || '').localeCompare(b.authors?.[0] || '', 'it'),
    rating: (a, b) => (b.rating || 0) - (a.rating || 0),
    year: (a, b) => (b.year || 0) - (a.year || 0)
  }[f.sort];
  r.sort(cmp);
  $('#empty').hidden = r.length > 0;
  shown = r;
  $('#btn-view').textContent = 'Vista: ' + (view === 'grid' ? 'griglia' : 'scaffale');
  const g = $('#grid');
  if (view === 'shelf') {
    g.className = 'shelves';
    const groups = new Map();
    for (const b of r) for (const k of (b.shelves?.length ? b.shelves : ['Senza scaffale'])) { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); }
    const keys = [...groups.keys()].sort((a, b) => a === 'Senza scaffale' ? 1 : b === 'Senza scaffale' ? -1 : a.localeCompare(b, 'it'));
    g.innerHTML = keys.map(k => `<section class="shelf"><h3>${esc(k)} <span>${groups.get(k).length}</span></h3><div class="plank">${groups.get(k).map(spine).join('')}</div></section>`).join('');
  } else {
    g.className = 'grid';
    g.innerHTML = r.map(b => `<article class="book ${sel.has(b.id) ? 'sel' : ''}" data-id="${b.id}">
    <div class="cv">${b.status !== 'toread' ? `<span class="badge ${b.status}">${STATUS[b.status]}</span>` : ''}${esc(b.title)}${b.cover ? `<img loading="lazy" src="${esc(b.cover)}" alt="" onerror="this.remove()">` : ''}</div>
    <div class="meta"><div class="t">${esc(b.title)}</div><div class="a">${esc((b.authors || []).join(', '))}</div>
    ${b.rating ? `<div class="stars">${'★'.repeat(b.rating)}${'☆'.repeat(5 - b.rating)}</div>` : ''}</div></article>`).join('');
  }
  $('#selbar').hidden = !selecting;
  $('#sel-n').textContent = sel.size + ' selezionati';
}
let shown = [];
function spine(b) {
  let h = 0; for (const c of b.title) h = (h * 31 + c.charCodeAt(0)) % 360;
  const pg = Math.min(+b.pages || 300, 900), ht = 120 + Math.round(pg / 900 * 70), w = 24 + Math.round(pg / 900 * 24);
  return `<button class="spine ${b.status} ${sel.has(b.id) ? 'sel' : ''}" data-id="${b.id}" title="${esc(b.title)}" style="height:${ht}px;width:${w}px;background:hsl(${h} 35% 32%)"><span>${esc(b.title)}</span></button>`;
}
function fillSel(sel, all, opts, key) {
  const el = $(sel); el.innerHTML = `<option value="">${all}</option>` + opts.map(o => `<option ${f[key] === o ? 'selected' : ''}>${esc(o)}</option>`).join('');
}
$('#q').oninput = e => { f.q = e.target.value; render(); };
$('#f-shelf').onchange = e => { f.shelf = e.target.value; render(); };
$('#f-tag').onchange = e => { f.tag = e.target.value; render(); };
$('#f-sort').onchange = e => { f.sort = e.target.value; render(); };
$('#status-chips').onclick = e => { const b = e.target.closest('[data-s]'); if (b) { f.status = b.dataset.s; render(); } };
$('#grid').onclick = e => {
  const a = e.target.closest('.book,.spine'); if (!a) return;
  if (selecting) { sel.has(a.dataset.id) ? sel.delete(a.dataset.id) : sel.add(a.dataset.id); render(); } else openBook(a.dataset.id);
};
$('#btn-view').onclick = () => { view = view === 'grid' ? 'shelf' : 'grid'; localStorage.setItem('biblio.view', JSON.stringify(view)); render(); };

/* ---------- scheda libro ---------- */
function openBook(id, draft) {
  editing = draft || books.find(b => b.id === id);
  const form = $('#book-form'), b = editing;
  $('#book-head').textContent = draft ? 'Nuovo libro' : 'Modifica libro';
  for (const k of ['title', 'isbn', 'year', 'pages', 'publisher', 'lang', 'cover', 'status', 'rating', 'finished', 'notes', 'desc'])
    form.elements[k].value = b[k] ?? (k === 'status' ? 'toread' : k === 'rating' ? 0 : '');
  form.elements.authors.value = (b.authors || []).join(', ');
  form.elements.shelves.value = (b.shelves || []).join(', ');
  form.elements.tags.value = (b.tags || []).join(', ');
  $('#f-cover-img').src = b.cover || '';
  $('#btn-del').hidden = !!draft;
  $('#dlg-add').close(); $('#dlg-book').showModal();
}
$('#book-form').elements.cover.oninput = e => $('#f-cover-img').src = e.target.value;
$('#book-form').onsubmit = e => {
  e.preventDefault();
  const el = e.target.elements, now = new Date().toISOString();
  const b = Object.assign(editing, {
    title: el.title.value.trim(), authors: list(el.authors.value), isbn: el.isbn.value.replace(/[-\s]/g, ''),
    year: +el.year.value || '', pages: +el.pages.value || '', publisher: el.publisher.value.trim(), lang: el.lang.value.trim(),
    cover: el.cover.value.trim(), status: el.status.value, rating: +el.rating.value, finished: el.finished.value,
    shelves: list(el.shelves.value), tags: list(el.tags.value), notes: el.notes.value, desc: el.desc.value, updated: now
  });
  if (b.status === 'read' && !b.finished) b.finished = now.slice(0, 10);
  if (!books.includes(b)) books.push(b);
  save(); $('#dlg-book').close(); toast('Salvato'); autoSync();
};
$('#btn-del').onclick = () => {
  if (!confirm('Eliminare questo libro?')) return;
  Object.assign(editing, { deleted: true, updated: new Date().toISOString() });
  save(); $('#dlg-book').close(); autoSync();
};

/* ---------- ricerca ---------- */
const isIsbn = s => /^(97[89])?\d{9}[\dXx]$/.test(s.replace(/[-\s]/g, ''));
async function gbSearch(q) {
  const qq = isIsbn(q) ? 'isbn:' + q.replace(/[-\s]/g, '') : q;
  const r = await tfetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(qq)}&maxResults=20&printType=books${cfg.gkey ? '&key=' + encodeURIComponent(cfg.gkey) : ''}`);
  if (r.status === 429) throw new Error('quota giornaliera esaurita: aggiungi una chiave API Google nelle impostazioni (⚙︎)');
  if (!r.ok) throw new Error('errore ' + r.status);
  const j = await r.json();
  return (j.items || []).map(it => {
    const v = it.volumeInfo, ids = v.industryIdentifiers || [];
    const isbn = (ids.find(i => i.type === 'ISBN_13') || ids.find(i => i.type === 'ISBN_10') || {}).identifier || '';
    return { title: [v.title, v.subtitle].filter(Boolean).join(': '), authors: v.authors || [], publisher: v.publisher || '', year: parseInt(v.publishedDate) || '',
      pages: v.pageCount || '', lang: v.language || '', isbn, desc: v.description || '',
      cover: (v.imageLinks?.thumbnail || '').replace('http:', 'https:').replace('&edge=curl', '') || (isbn ? `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false` : '') };
  });
}
async function olSearch(q) {
  if (isIsbn(q)) {
    const i = q.replace(/[-\s]/g, '');
    const r = await tfetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${i}&jscmd=data&format=json`);
    const d = (await r.json())['ISBN:' + i];
    if (!d) return olSearch('isbn:' + i);
    return d ? [{ title: d.title + (d.subtitle ? ': ' + d.subtitle : ''), authors: (d.authors || []).map(a => a.name), publisher: d.publishers?.[0]?.name || '',
      year: parseInt(d.publish_date) || '', pages: d.number_of_pages || '', lang: '', isbn: i, desc: '', cover: d.cover?.medium || `https://covers.openlibrary.org/b/isbn/${i}-M.jpg?default=false` }] : [];
  }
  const r = await tfetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=15&fields=title,author_name,first_publish_year,isbn,cover_i,publisher,number_of_pages_median,language`);
  return ((await r.json()).docs || []).map(d => ({ title: d.title, authors: d.author_name || [], publisher: d.publisher?.[0] || '', year: d.first_publish_year || '',
    pages: d.number_of_pages_median || '', lang: d.language?.[0] || '', isbn: (d.isbn || []).find(x => x.length === 13) || d.isbn?.[0] || '', desc: '',
    cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '' }));
}
const tfetch = (u, ms = 8000) => fetch(u, { signal: AbortSignal.timeout(ms) });
let found = [];
async function doSearch(q) {
  q = q.trim(); if (!q) return;
  $('#search-q').value = q; $('#add-msg').textContent = 'Cerco…'; $('#results').innerHTML = '';
  const errs = [], seen = new Set(); found = [];
  const run = (n, fn) => fn(q).catch(e => { errs.push(`${n}: ${e.name === 'TimeoutError' ? 'timeout' : e.message}`); return []; })
    .then(r => { for (const x of r) { const k = x.isbn || x.title + x.publisher + x.year; if (!seen.has(k)) { seen.add(k); found.push(x); } } show(false); });
  const show = done => {
    $('#add-msg').textContent = found.length ? 'Scegli l’edizione da aggiungere:' + (done ? '' : ' (altre fonti in caricamento…)')
      : done ? 'Nessun risultato' + (errs.length ? ' (' + errs.join('; ') + ')' : '') + '. Prova con altre parole, l’ISBN, o aggiungi a mano.' : 'Cerco…';
    $('#results').innerHTML = found.map((x, i) => `<li data-i="${i}">${x.cover ? `<img src="${esc(x.cover)}" alt="" onerror="this.outerHTML='<div class=ph></div>'">` : '<div class="ph"></div>'}
      <div><div class="t">${esc(x.title)}</div><div class="s">${esc(x.authors.join(', '))}</div>
      <div class="s">${esc([x.publisher, x.year, x.lang, x.pages && x.pages + ' pp.', x.isbn].filter(Boolean).join(' · '))}</div></div></li>`).join('');
  };
  await Promise.all([run('Google Books', gbSearch), run('Open Library', olSearch)]);
  show(true);
}
$('#search-form').onsubmit = e => { e.preventDefault(); endBatch(); doSearch($('#search-q').value); };
$('#results').onclick = e => {
  const li = e.target.closest('li'); if (!li) return;
  const x = found[+li.dataset.i];
  const dup = live().find(b => x.isbn && b.isbn === x.isbn);
  if (dup && !confirm('Hai già questa edizione. Aggiungerla di nuovo?')) return;
  openBook(null, { id: uid(), ...x, status: 'toread', rating: 0, shelves: [], tags: [], added: new Date().toISOString(), updated: new Date().toISOString() });
};
$('#btn-add').onclick = () => { endBatch(); $('#results').innerHTML = ''; $('#add-msg').textContent = ''; $('#search-q').value = ''; $('#dlg-add').showModal(); };
$('#dlg-add').addEventListener('close', endBatch);
$('#btn-manual').onclick = () => openBook(null, { id: uid(), title: '', authors: [], status: 'toread', rating: 0, shelves: [], tags: [], added: new Date().toISOString() });

/* ---------- codice a barre ---------- */
let stream = null, scanning = false;
function stopScan() { scanning = false; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('#video').hidden = true; }
let zxingP;
const loadScript = (src, integrity) => new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.integrity = integrity; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = ko; document.head.append(s); });
async function detectorFor() {
  if ('BarcodeDetector' in window) {
    let d;
    try { d = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] }); } catch { d = new BarcodeDetector(); }
    return async el => (await d.detect(el))[0]?.rawValue;
  }
  zxingP ??= loadScript('https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js', 'sha384-BzBxP10ZE72aitqj5UMmUsbKFliP/DZqA8Wq+BNNhlIJDGoEd1tpkMYXOg9+n6sB');
  await zxingP;
  const hints = new Map([[ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8, ZXing.BarcodeFormat.UPC_A]], [ZXing.DecodeHintType.TRY_HARDER, true]]);
  const rd = new ZXing.MultiFormatReader(); rd.setHints(hints);
  const cv = document.createElement('canvas');
  return async el => {
    const w = el.videoWidth || el.naturalWidth, h = el.videoHeight || el.naturalHeight;
    cv.width = w; cv.height = h; const c = cv.getContext('2d'); c.drawImage(el, 0, 0, w, h);
    try {
      const src = new ZXing.HTMLCanvasElementLuminanceSource(cv);
      return rd.decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(src))).getText();
    } catch { return null; }
  };
}
async function startScan(onCode, hint) {
  const msg = $('#add-msg'); msg.textContent = 'Avvio fotocamera…';
  try {
    const detect = await detectorFor();
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch {}
    const v = $('#video'); v.muted = true; v.srcObject = stream; v.hidden = false; await v.play(); scanning = true;
    const how = 'BarcodeDetector' in window ? 'nativo' : 'ZXing';
    const base = hint + ' (lettore ' + how + ') ';
    msg.textContent = base;
    while (scanning) {
      let code = null;
      try { code = await detect(v); } catch (err) { msg.textContent = 'Errore lettore: ' + err.message; }
      if (code && isIsbn(code)) { if (onCode(code.replace(/[-\s]/g, '')) === 'stop') return; }
      else if (code) msg.textContent = base + `Letto ${code}, ma non è un ISBN: cerca il codice che inizia con 978 o 979.`;
      await new Promise(r => setTimeout(r, 200));
    }
  } catch (e) { stopScan(); msg.textContent = 'Fotocamera non disponibile: ' + e.message; }
}
$('#btn-scan').onclick = () => { endBatch(); startScan(code => { stopScan(); toast('ISBN ' + code); doSearch(code); return 'stop'; }, 'Inquadra il codice a barre sul retro del libro, ben a fuoco e con buona luce.'); };

/* ---------- scansione multipla ---------- */
let queue = [];
const renderQueue = () => {
  $('#queue').innerHTML = queue.map((x, i) => `<li data-q="${i}">${x.cover ? `<img src="${esc(x.cover)}" alt="" onerror="this.outerHTML='<div class=ph></div>'">` : '<div class="ph"></div>'}
    <div><div class="t">${esc(x.title)}</div><div class="s">${esc([(x.authors || []).join(', '), x.publisher, x.year, x.isbn].filter(Boolean).join(' · '))}</div></div>
    <button type="button" class="ghost q-x" data-rm="${i}">✕</button></li>`).join('');
  $('#b-save').textContent = `Aggiungi ${queue.filter(x => !x.loading).length} libri alla libreria`;
};
function endBatch() { stopScan(); queue = []; $('#batch-box').hidden = true; }
$('#btn-batch').onclick = () => {
  queue = []; $('#results').innerHTML = ''; $('#batch-box').hidden = false; renderQueue();
  startScan(async code => {
    if (queue.some(x => x.isbn === code)) return;
    navigator.vibrate?.(80);
    const it = { isbn: code, title: 'Cerco ' + code + '…', loading: true }; queue.push(it); renderQueue();
    let r = await gbSearch(code).catch(() => []);
    if (!r.length) r = await olSearch(code).catch(() => []);
    delete it.loading; Object.assign(it, r[0] || { title: 'ISBN ' + code + ' (da completare)', authors: [] }, { isbn: code });
    renderQueue();
  }, 'Scansiona un libro dopo l’altro: ogni ISBN finisce in coda qui sotto.');
};
$('#queue').onclick = e => { const x = e.target.closest('[data-rm]'); if (x) { queue.splice(+x.dataset.rm, 1); renderQueue(); } };
$('#b-stop').onclick = endBatch;
$('#b-save').onclick = () => {
  const shelves = list($('#b-shelf').value), tags = list($('#b-tag').value), now = new Date().toISOString();
  let n = 0, dup = 0;
  for (const x of queue) {
    if (x.loading) continue;
    if (live().some(b => b.isbn === x.isbn)) { dup++; continue; }
    const { loading, ...d } = x;
    books.push({ id: uid(), ...d, authors: d.authors || [], status: 'toread', rating: 0, shelves, tags, added: now, updated: now }); n++;
  }
  endBatch(); save(); $('#dlg-add').close(); toast(`${n} libri aggiunti` + (dup ? `, ${dup} già presenti` : '')); autoSync();
};

/* ---------- foto copertina (codice a barre, poi OCR) ---------- */
$('#photo').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return; endBatch();
  const msg = $('#add-msg'); $('#results').innerHTML = '';
  const img = new Image(); img.src = URL.createObjectURL(file); await img.decode();
  try {
    msg.textContent = 'Cerco un codice a barre nella foto…';
    const code = await (await detectorFor())(img).catch(() => null);
    if (code && isIsbn(code)) { toast('ISBN ' + code); return doSearch(code); }
  } catch (err) { console.warn(err); }
  try {
    msg.textContent = 'Leggo il testo della copertina (la prima volta scarica il modello, ~15 MB)…';
    await (window.Tesseract ? 0 : loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js', 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F'));
    const { data } = await Tesseract.recognize(downscale(img), 'ita+eng');
    const isbn = (data.text.match(/97[89][\d\s-]{10,16}/) || [])[0];
    if (isbn && isIsbn(isbn)) return doSearch(isbn);
    const lines = data.lines.filter(l => l.confidence > 55 && /[a-zà-ù]{3,}/i.test(l.text))
      .map(l => ({ t: l.text.replace(/[^\p{L}\p{N}' ]/gu, ' ').replace(/\s+/g, ' ').trim(), h: l.bbox.y1 - l.bbox.y0 }))
      .filter(l => l.t.length > 2).sort((a, b) => b.h - a.h).slice(0, 3);
    if (!lines.length) { msg.textContent = 'Non riesco a leggere il testo. Prova con una foto più nitida o scrivi il titolo.'; return; }
    const q = lines.map(l => l.t).join(' ').slice(0, 80);
    $('#search-q').value = q; toast('Letto: ' + q);
    await doSearch(q);
    $('#add-msg').textContent = 'Testo letto dalla foto: “' + q + '”. Se non trovi il libro correggi la ricerca. Scegli l’edizione:';
  } catch (err) { msg.textContent = 'Lettura foto non riuscita (serve connessione): ' + err.message; }
};
function downscale(img, max = 1600) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = img.naturalWidth * s; c.height = img.naturalHeight * s;
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c;
}

/* ---------- impostazioni, import/export, sync ---------- */
$('#btn-sync').onclick = () => { $('#s-token').value = cfg.token; $('#s-gkey').value = cfg.gkey || ''; $('#s-gist').value = cfg.gist; $('#s-msg').textContent = ''; $('#dlg-set').showModal(); };
$('#btn-export').onclick = () => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(books, null, 1)], { type: 'application/json' }));
  a.download = `biblio-${new Date().toISOString().slice(0, 10)}.json`; a.click();
};
$('#imp').onchange = async e => {
  try { merge(JSON.parse(await e.target.files[0].text())); save(); $('#s-msg').textContent = 'Importato.'; } catch { $('#s-msg').textContent = 'File non valido.'; }
  e.target.value = '';
};
function merge(remote) {
  const m = new Map(books.map(b => [b.id, b]));
  for (const r of remote) { const l = m.get(r.id); if (!l || (r.updated || '') > (l.updated || '')) m.set(r.id, r); }
  books = [...m.values()];
}
async function gh(path, opt = {}) {
  const r = await fetch('https://api.github.com' + path, { ...opt, headers: { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' } });
  if (!r.ok) throw new Error('GitHub ' + r.status); return r.json();
}
async function sync() {
  if (!cfg.token) throw new Error('Inserisci il token');
  if (cfg.gist) {
    const g = await gh('/gists/' + cfg.gist), file = g.files['biblio.json'];
    if (file) merge(JSON.parse(file.truncated ? await (await fetch(file.raw_url)).text() : file.content));
    localStorage.setItem(KEY, JSON.stringify(books));
    await gh('/gists/' + cfg.gist, { method: 'PATCH', body: JSON.stringify({ files: { 'biblio.json': { content: JSON.stringify(books) } } }) });
  } else {
    const g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: 'Biblio – dati libreria', public: false, files: { 'biblio.json': { content: JSON.stringify(books) } } }) });
    cfg.gist = g.id;
  }
  localStorage.setItem(CFG, JSON.stringify(cfg)); render();
}
$('#btn-syncnow').onclick = async () => {
  cfg.gkey = $('#s-gkey').value.trim(); cfg.token = $('#s-token').value.trim(); localStorage.setItem(CFG, JSON.stringify(cfg)); cfg.gist = $('#s-gist').value.trim();
  $('#s-msg').textContent = 'Sincronizzo…';
  try { await sync(); $('#s-gist').value = cfg.gist; $('#s-msg').textContent = 'Fatto. ID Gist: ' + cfg.gist + ' (usalo sugli altri dispositivi).'; }
  catch (e) { $('#s-msg').textContent = 'Errore: ' + e.message; }
};
let st; function autoSync() { if (!cfg.token || !cfg.gist) return; clearTimeout(st); st = setTimeout(() => sync().catch(e => toast('Sync: ' + e.message)), 1500); }

/* ---------- selezione e modifica in blocco ---------- */
$('#btn-sel').onclick = () => { selecting = !selecting; sel.clear(); render(); };
$('#sel-cancel').onclick = () => { selecting = false; sel.clear(); render(); };
$('#sel-all').onclick = () => { if (sel.size === shown.length) sel.clear(); else shown.forEach(b => sel.add(b.id)); render(); };
$('#sel-edit').onclick = () => {
  if (!sel.size) return toast('Seleziona almeno un libro');
  $('#bulk-head').textContent = `Modifica ${sel.size} libri`; $('#bulk-form').reset(); $('#dlg-bulk').showModal();
};
$('#bulk-form').onsubmit = e => {
  e.preventDefault(); const el = e.target.elements, now = new Date().toISOString();
  const addS = list(el.addShelves.value), addT = list(el.addTags.value), delS = list(el.delShelves.value), delT = list(el.delTags.value);
  for (const b of books) if (sel.has(b.id) && !b.deleted) {
    if (el.status.value) { b.status = el.status.value; if (b.status === 'read' && !b.finished) b.finished = now.slice(0, 10); }
    b.shelves = [...new Set([...(b.shelves || []), ...addS])].filter(x => !delS.includes(x));
    b.tags = [...new Set([...(b.tags || []), ...addT])].filter(x => !delT.includes(x));
    b.updated = now;
  }
  const n = sel.size; selecting = false; sel.clear(); save(); $('#dlg-bulk').close(); toast(`${n} libri modificati`); autoSync();
};
$('#bulk-del').onclick = () => {
  if (!confirm(`Eliminare ${sel.size} libri?`)) return;
  const now = new Date().toISOString();
  for (const b of books) if (sel.has(b.id)) Object.assign(b, { deleted: true, updated: now });
  selecting = false; sel.clear(); save(); $('#dlg-bulk').close(); autoSync();
};

/* ---------- riepilogo ---------- */
const MONTHS = ['G', 'F', 'M', 'A', 'M', 'G', 'L', 'A', 'S', 'O', 'N', 'D'];
function topN(arr, n = 5) { const m = {}; arr.forEach(k => m[k] = (m[k] || 0) + 1); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n); }
$('#btn-stats').onclick = () => {
  const all = live(), yr = new Date().getFullYear(), read = all.filter(b => b.status === 'read');
  const thisYear = read.filter(b => (b.finished || '').startsWith(yr));
  const perMonth = Array(12).fill(0); thisYear.forEach(b => perMonth[+b.finished.slice(5, 7) - 1]++);
  const mx = Math.max(1, ...perMonth), rated = read.filter(b => b.rating);
  const list2 = (t, rows) => rows.length ? `<h3 class="stats-h">${t}</h3>` + rows.map(([k, v]) => `<div class="row" style="justify-content:space-between"><span>${esc(k)}</span><b>${v}</b></div>`).join('') : '';
  $('#stats').innerHTML = `<div class="stat-grid">
    <div class="stat"><b>${all.length}</b>libri in libreria</div>
    <div class="stat"><b>${thisYear.length}</b>letti nel ${yr}</div>
    <div class="stat"><b>${thisYear.reduce((a, b) => a + (+b.pages || 0), 0)}</b>pagine lette nel ${yr}</div>
    <div class="stat"><b>${rated.length ? (rated.reduce((a, b) => a + b.rating, 0) / rated.length).toFixed(1) : '—'}</b>voto medio</div>
    <div class="stat"><b>${all.filter(b => b.status === 'toread').length}</b>da leggere</div>
    <div class="stat"><b>${all.filter(b => b.status === 'reading').length}</b>in lettura</div></div>
    <h3 class="stats-h">Letti per mese nel ${yr} (serve la data “Finito il”)</h3>
    <div class="bars">${perMonth.map(v => `<div style="height:${v / mx * 100}%" title="${v}"></div>`).join('')}</div>
    <div class="bars-l">${MONTHS.map(m => `<span>${m}</span>`).join('')}</div>
    ${list2('Autori più presenti', topN(all.flatMap(b => b.authors || [])))}
    ${list2('Scaffali', topN(all.flatMap(b => b.shelves || []), 8))}
    ${list2('Lingue', topN(all.map(b => b.lang).filter(Boolean)))}`;
  $('#dlg-stats').showModal();
};

render();
if (cfg.token && cfg.gist) sync().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
$('#btn-gkey').onclick = () => { cfg.gkey = $('#s-gkey').value.trim(); localStorage.setItem(CFG, JSON.stringify(cfg)); toast(cfg.gkey ? 'Chiave salvata' : 'Chiave rimossa'); };
