'use strict';
const $ = s => document.querySelector(s);
const KEY = 'biblio.v1', CFG = 'biblio.cfg';
const STATUS = { toread: 'Da leggere', reading: 'In lettura', read: 'Letto' };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let books = load(KEY, []);           // include tombstone {id, deleted:true, updated}
let cfg = load(CFG, { token: '', gist: '', gkey: '' });
const f = { q: '', status: '', shelf: '', tag: '', sort: 'added' };
let editing = null;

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
  $('#grid').innerHTML = r.map(b => `<article class="book" data-id="${b.id}">
    <div class="cv">${b.status !== 'toread' ? `<span class="badge ${b.status}">${STATUS[b.status]}</span>` : ''}${esc(b.title)}${b.cover ? `<img loading="lazy" src="${esc(b.cover)}" alt="" onerror="this.remove()">` : ''}</div>
    <div class="meta"><div class="t">${esc(b.title)}</div><div class="a">${esc((b.authors || []).join(', '))}</div>
    ${b.rating ? `<div class="stars">${'★'.repeat(b.rating)}${'☆'.repeat(5 - b.rating)}</div>` : ''}</div></article>`).join('');
}
function fillSel(sel, all, opts, key) {
  const el = $(sel); el.innerHTML = `<option value="">${all}</option>` + opts.map(o => `<option ${f[key] === o ? 'selected' : ''}>${esc(o)}</option>`).join('');
}
$('#q').oninput = e => { f.q = e.target.value; render(); };
$('#f-shelf').onchange = e => { f.shelf = e.target.value; render(); };
$('#f-tag').onchange = e => { f.tag = e.target.value; render(); };
$('#f-sort').onchange = e => { f.sort = e.target.value; render(); };
$('#status-chips').onclick = e => { const b = e.target.closest('[data-s]'); if (b) { f.status = b.dataset.s; render(); } };
$('#grid').onclick = e => { const a = e.target.closest('.book'); if (a) openBook(a.dataset.id); };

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
$('#search-form').onsubmit = e => { e.preventDefault(); stopScan(); doSearch($('#search-q').value); };
$('#results').onclick = e => {
  const li = e.target.closest('li'); if (!li) return;
  const x = found[+li.dataset.i];
  const dup = live().find(b => x.isbn && b.isbn === x.isbn);
  if (dup && !confirm('Hai già questa edizione. Aggiungerla di nuovo?')) return;
  openBook(null, { id: uid(), ...x, status: 'toread', rating: 0, shelves: [], tags: [], added: new Date().toISOString(), updated: new Date().toISOString() });
};
$('#btn-add').onclick = () => { $('#results').innerHTML = ''; $('#add-msg').textContent = ''; $('#search-q').value = ''; $('#dlg-add').showModal(); };
$('#dlg-add').addEventListener('close', stopScan);
$('#btn-manual').onclick = () => openBook(null, { id: uid(), title: '', authors: [], status: 'toread', rating: 0, shelves: [], tags: [], added: new Date().toISOString() });

/* ---------- codice a barre ---------- */
let stream = null, scanning = false;
function stopScan() { scanning = false; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('#video').hidden = true; }
let zxingP;
const loadScript = src => new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.append(s); });
async function detectorFor() {
  if ('BarcodeDetector' in window) {
    let d;
    try { d = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] }); } catch { d = new BarcodeDetector(); }
    return async el => (await d.detect(el))[0]?.rawValue;
  }
  zxingP ??= loadScript('https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js');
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
$('#btn-scan').onclick = async () => {
  const msg = $('#add-msg'); msg.textContent = 'Avvio fotocamera…';
  try {
    const detect = await detectorFor();
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch {}
    const v = $('#video'); v.muted = true; v.srcObject = stream; v.hidden = false; await v.play(); scanning = true;
    const how = 'BarcodeDetector' in window ? 'nativo' : 'ZXing';
    const base = 'Inquadra il codice a barre sul retro del libro, ben a fuoco e con buona luce. ';
    msg.textContent = base + `(lettore ${how})`;
    while (scanning) {
      let code = null;
      try { code = await detect(v); } catch (err) { msg.textContent = 'Errore lettore: ' + err.message; }
      if (code && isIsbn(code)) { stopScan(); toast('ISBN ' + code); return doSearch(code); }
      if (code) msg.textContent = base + `Letto ${code}, ma non è un ISBN: cerca il codice che inizia con 978 o 979.`;
      await new Promise(r => setTimeout(r, 200));
    }
  } catch (e) { stopScan(); msg.textContent = 'Fotocamera non disponibile: ' + e.message; }
};

/* ---------- foto copertina (codice a barre, poi OCR) ---------- */
$('#photo').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  const msg = $('#add-msg'); $('#results').innerHTML = '';
  const img = new Image(); img.src = URL.createObjectURL(file); await img.decode();
  try {
    msg.textContent = 'Cerco un codice a barre nella foto…';
    const code = await (await detectorFor())(img).catch(() => null);
    if (code && isIsbn(code)) { toast('ISBN ' + code); return doSearch(code); }
  } catch (err) { console.warn(err); }
  try {
    msg.textContent = 'Leggo il testo della copertina (la prima volta scarica il modello, ~15 MB)…';
    await (window.Tesseract ? 0 : loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'));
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

render();
if (cfg.token && cfg.gist) sync().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
$('#btn-gkey').onclick = () => { cfg.gkey = $('#s-gkey').value.trim(); localStorage.setItem(CFG, JSON.stringify(cfg)); toast(cfg.gkey ? 'Chiave salvata' : 'Chiave rimossa'); };
