'use strict';
/* Interfaccia. Le funzioni pure (ISBN, normalizzazione, unione, CSV) sono in core.js */
const $ = s => document.querySelector(s);
const KEY = 'biblio.v1', CFG = 'biblio.cfg';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

let books = (() => { try { return cleanAll(load(KEY, [])); } catch { return []; } })();   // include i libri eliminati {deleted:true}
let cfg = { token: '', gist: '', gkey: '', ...load(CFG, {}) };
const saveCfg = () => localStorage.setItem(CFG, JSON.stringify(cfg));
const f = { q: '', status: '', shelf: '', tag: '', sort: 'added' };
let editing = null;
let view = load('biblio.view', 'grid'), selecting = false; const sel = new Set();

/* Avviso in basso, con un pulsante facoltativo (es. "Annulla").
   È un popover, così resta visibile anche sopra le finestre di dialogo aperte. */
const POPOVER = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;
function toast(m, label, fn) {
  const t = $('#toast'); t.replaceChildren(m);
  if (label) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = () => { hideToast(); fn(); }; t.append(b); }
  t.hidden = false;
  if (POPOVER) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); }
  clearTimeout(toast.t); toast.t = setTimeout(hideToast, label ? 6000 : 2600);
}
function hideToast() { const t = $('#toast'); t.hidden = true; if (POPOVER && t.matches(':popover-open')) t.hidePopover(); }

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(books)); return true; }
  catch { toast('Spazio del browser esaurito: le modifiche non sono salvate. Esporta un backup JSON.'); return false; }
}
const save = () => { persist(); render(); };
const live = () => books.filter(b => !b.deleted);
const owned = () => live().filter(b => b.status !== 'wish');
// Inserisce o sostituisce per id: l'oggetto in modifica può essere stato rimpiazzato da una sincronizzazione
function put(b) { const i = books.findIndex(x => x.id === b.id); if (i >= 0) books[i] = b; else books.push(b); }

/* ---------- libreria ---------- */
const CHIPS = [['', 'In libreria', b => b.status !== 'wish'], ['toread', 'Da leggere', b => b.status === 'toread'], ['reading', 'In lettura', b => b.status === 'reading'],
  ['read', 'Letti', b => b.status === 'read'], ['lent', 'Prestati', b => !!b.loanTo && b.status !== 'wish'], ['wish', 'Desiderati', b => b.status === 'wish']];
const CMP = {
  added: (a, b) => (b.added || '').localeCompare(a.added || ''),
  title: (a, b) => a.title.localeCompare(b.title, 'it'),
  author: (a, b) => (a.authors[0] || '').localeCompare(b.authors[0] || '', 'it'),
  rating: (a, b) => b.rating - a.rating,
  year: (a, b) => (b.year || 0) - (a.year || 0),
  finished: (a, b) => (b.status === 'read' ? b.finished || '0' : '').localeCompare(a.status === 'read' ? a.finished || '0' : ''),
  series: (a, b) => (!a.series - !b.series) || a.series.localeCompare(b.series, 'it') || (a.seriesNo || 0) - (b.seriesNo || 0) || a.title.localeCompare(b.title, 'it')
};
let shown = [];
function render() {
  const all = live(), mine = all.filter(b => b.status !== 'wish'), wish = all.length - mine.length;
  $('#count').textContent = mine.length ? `${mine.length} libri` + (wish ? ` · ${wish} desiderati` : '') : '';
  const shelves = [...new Set(all.flatMap(b => b.shelves))].sort();
  const tags = [...new Set(all.flatMap(b => b.tags))].sort();
  // un filtro su uno scaffale o tag che non esiste più resterebbe attivo ma invisibile
  if (f.shelf && !shelves.includes(f.shelf)) f.shelf = '';
  if (f.tag && !tags.includes(f.tag)) f.tag = '';
  fillSel('#f-shelf', 'Tutti gli scaffali', shelves, 'shelf');
  fillSel('#f-tag', 'Tutti i tag', tags, 'tag');
  $('#dl-shelves').innerHTML = shelves.map(s => `<option value="${esc(s)}">`).join('');
  $('#dl-tags').innerHTML = tags.map(s => `<option value="${esc(s)}">`).join('');
  $('#dl-series').innerHTML = [...new Set(all.map(b => b.series).filter(Boolean))].sort().map(s => `<option value="${esc(s)}">`).join('');
  $('#status-chips').innerHTML = CHIPS.map(([k, v, fn]) => { const n = all.filter(fn).length;
    return (k === 'lent' || k === 'wish') && !n && f.status !== k ? '' : `<button class="chip ${f.status === k ? 'on' : ''}" data-s="${k}" aria-pressed="${f.status === k}">${v} ${n}</button>`; }).join('');
  const pass = CHIPS.find(c => c[0] === f.status)?.[2] || CHIPS[0][2];
  const q = fold(f.q).trim();
  const r = all.filter(b => pass(b) && (!f.shelf || b.shelves.includes(f.shelf)) && (!f.tag || b.tags.includes(f.tag)) &&
    (!q || fold([b.title, b.authors.join(' '), b.isbn, b.publisher, b.tags.join(' '), b.shelves.join(' '), b.notes, b.series, b.loanTo].join(' ')).includes(q)));
  r.sort(CMP[f.sort] || CMP.added);
  shown = r;
  // in selezione restano solo i libri visibili: le modifiche in blocco non toccano libri nascosti dai filtri
  if (selecting) { const ids = new Set(r.map(b => b.id)); for (const id of sel) if (!ids.has(id)) sel.delete(id); }
  $('#empty').hidden = r.length > 0;
  $('#empty').innerHTML = all.length ? 'Nessun libro corrisponde alla ricerca o ai filtri. <button type="button" id="btn-clear" class="ghost">Azzera filtri</button>'
    : 'Nessun libro. Premi “+ Aggiungi” per cercare per titolo, ISBN o foto.';
  $('#btn-view').textContent = 'Vista: ' + (view === 'grid' ? 'griglia' : 'scaffale');
  const g = $('#grid');
  if (view === 'shelf') {
    g.className = 'shelves';
    const groups = new Map();
    for (const b of r) for (const k of (b.shelves.length ? b.shelves : ['Senza scaffale'])) { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); }
    const keys = [...groups.keys()].sort((a, b) => a === 'Senza scaffale' ? 1 : b === 'Senza scaffale' ? -1 : a.localeCompare(b, 'it'));
    g.innerHTML = keys.map(k => `<section class="shelf"><h3>${esc(k)} <span>${groups.get(k).length}</span></h3><div class="plank">${groups.get(k).map(spine).join('')}</div></section>`).join('');
  } else {
    g.className = 'grid';
    g.innerHTML = r.map(card).join('');
  }
  $('#selbar').hidden = !selecting;
  $('#sel-n').textContent = sel.size + ' selezionati';
  checkBackup();
}
function card(b) {
  const label = [b.title, b.authors.join(', '), STATUS[b.status], b.loanTo && 'prestato a ' + b.loanTo].filter(Boolean).join(', ');
  return `<article class="book ${sel.has(b.id) ? 'sel' : ''}" data-id="${esc(b.id)}" tabindex="0" role="button" aria-label="${esc(label)}"${selecting ? ` aria-pressed="${sel.has(b.id)}"` : ''}>
    <div class="cv">${b.status !== 'toread' ? `<span class="badge ${esc(b.status)}">${esc(STATUS[b.status])}</span>` : ''}${b.loanTo ? `<span class="badge lent">Prestato</span>` : ''}${esc(b.title)}${b.cover ? `<img loading="lazy" src="${esc(hdCover(b.cover))}" alt="" onerror="this.remove()">` : ''}</div>
    <div class="meta"><div class="t">${esc(b.title)}</div><div class="a">${esc(b.authors.join(', '))}</div>
    ${b.series ? `<div class="a">${esc(b.series)}${b.seriesNo ? ' #' + esc(b.seriesNo) : ''}</div>` : ''}
    ${b.rating ? `<div class="stars" aria-hidden="true">${'★'.repeat(b.rating)}${'☆'.repeat(5 - b.rating)}</div>` : ''}</div></article>`;
}
function spine(b) {
  let h = 0; for (const c of b.title) h = (h * 31 + c.charCodeAt(0)) % 360;
  const pg = Math.min(+b.pages || 300, 900), ht = 120 + Math.round(pg / 900 * 70), w = 24 + Math.round(pg / 900 * 24);
  return `<button class="spine ${esc(b.status)} ${b.loanTo ? 'lent' : ''} ${sel.has(b.id) ? 'sel' : ''}" data-id="${esc(b.id)}" title="${esc(b.title + (b.loanTo ? ' — prestato a ' + b.loanTo : ''))}" style="height:${ht}px;width:${w}px;background:hsl(${h} 35% 32%)"><span>${esc(b.title)}</span></button>`;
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
  if (selecting) { sel.has(a.dataset.id) ? sel.delete(a.dataset.id) : sel.add(a.dataset.id); render(); restoreFocus(a.dataset.id); } else openBook(a.dataset.id);
};
// le schede in griglia si aprono anche da tastiera
$('#grid').onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.book')) { e.preventDefault(); e.target.click(); } };
const restoreFocus = id => [...document.querySelectorAll('#grid [data-id]')].find(x => x.dataset.id === id)?.focus();
$('#empty').onclick = e => {
  if (!e.target.closest('#btn-clear')) return;
  Object.assign(f, { q: '', status: '', shelf: '', tag: '' }); $('#q').value = ''; render();
};
$('#btn-view').onclick = () => { view = view === 'grid' ? 'shelf' : 'grid'; localStorage.setItem('biblio.view', JSON.stringify(view)); render(); };

/* ---------- scheda libro ---------- */
const FIELDS = ['title', 'isbn', 'year', 'pages', 'publisher', 'lang', 'cover', 'status', 'rating', 'finished', 'notes', 'desc', 'series', 'seriesNo', 'loanTo', 'loanDate'];
function openBook(id, draft) {
  editing = draft || books.find(b => b.id === id); if (!editing) return;
  const form = $('#book-form'), b = editing;
  $('#book-head').textContent = draft ? 'Nuovo libro' : 'Modifica libro';
  for (const k of FIELDS) form.elements[k].value = b[k] ?? (k === 'status' ? 'toread' : k === 'rating' ? 0 : '');
  form.elements.authors.value = (b.authors || []).join(', ');
  form.elements.shelves.value = (b.shelves || []).join(', ');
  form.elements.tags.value = (b.tags || []).join(', ');
  $('#f-cover-img').src = hdCover(b.cover);
  $('#btn-del').hidden = !!draft;
  $('#dlg-add').close(); $('#dlg-book').showModal();
}
const bf = $('#book-form').elements;
bf.cover.oninput = e => $('#f-cover-img').src = e.target.value;
// Passando a "Letto" propone la data di oggi nel campo, visibile e cancellabile
bf.status.onchange = e => { if (e.target.value === 'read' && !bf.finished.value) bf.finished.value = today(); };
bf.loanTo.onchange = e => { if (e.target.value.trim() && !bf.loanDate.value) bf.loanDate.value = today(); };
$('#btn-return').onclick = () => { bf.loanTo.value = ''; bf.loanDate.value = ''; };
$('#book-form').onsubmit = e => {
  e.preventDefault();
  const el = e.target.elements, now = new Date().toISOString(), loanTo = el.loanTo.value.trim();
  const b = clean({ ...editing,
    title: el.title.value.trim(), authors: list(el.authors.value), isbn: el.isbn.value, year: el.year.value, pages: el.pages.value,
    publisher: el.publisher.value.trim(), lang: el.lang.value, cover: el.cover.value.trim(), status: el.status.value, rating: el.rating.value,
    finished: el.finished.value, shelves: list(el.shelves.value), tags: list(el.tags.value), notes: el.notes.value, desc: el.desc.value,
    series: el.series.value.trim(), seriesNo: el.seriesNo.value.replace(',', '.'), loanTo, loanDate: loanTo ? el.loanDate.value : '', updated: now });
  put(b); save(); $('#dlg-book').close(); toast('Salvato'); autoSync();
};
$('#btn-del').onclick = () => {
  const id = editing.id;
  put({ ...editing, deleted: true, updated: new Date().toISOString() });
  save(); $('#dlg-book').close(); autoSync();
  toast('Libro spostato nel cestino', 'Annulla', () => restore([id]));
};
function restore(ids) {
  const now = new Date().toISOString(); let n = 0;
  for (const id of ids) { const b = books.find(x => x.id === id); if (b?.deleted && !b.purged) { put({ ...b, deleted: false, updated: now }); n++; } }
  save(); autoSync(); return n;
}
// Completa i campi vuoti con i dati trovati per l'ISBN (prima Google Books, poi Open Library)
$('#btn-fill').onclick = async () => {
  const i = isbn13(bf.isbn.value); if (!i) return toast('Inserisci prima un ISBN valido');
  const ed = editing, filled = new Set(); toast('Cerco i dati di ' + i + '…');
  const NAMES = { title: 'titolo', authors: 'autori', publisher: 'editore', year: 'anno', pages: 'pagine', lang: 'lingua', desc: 'descrizione', cover: 'copertina' };
  for (const src of [gbSearch, olSearch]) {
    const x = (await src(i).catch(() => []))[0];
    if (editing !== ed || !$('#dlg-book').open) return;
    if (!x) continue;
    for (const k of Object.keys(NAMES)) {
      const v = k === 'authors' ? x.authors.join(', ') : k === 'cover' ? hdCover(x.cover) : k === 'lang' ? normLang(x.lang) : x[k];
      if (v && !bf[k].value.trim()) { bf[k].value = v; filled.add(NAMES[k]); }
    }
  }
  $('#f-cover-img').src = bf.cover.value;
  toast(filled.size ? 'Completati: ' + [...filled].join(', ') : 'Niente da completare (campi già pieni o nessun dato trovato)');
};

/* ---------- ricerca ---------- */
async function gbSearch(q) {
  const qq = isIsbn(q) ? 'isbn:' + isbn13(q) : q;
  const r = await tfetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(qq)}&maxResults=20&printType=books${cfg.gkey ? '&key=' + encodeURIComponent(cfg.gkey) : ''}`);
  if (r.status === 429) throw new Error('quota giornaliera esaurita: aggiungi una chiave API Google nelle impostazioni (⚙︎)');
  if (!r.ok) throw new Error('errore ' + r.status);
  const j = await r.json();
  return (j.items || []).map(it => {
    const v = it.volumeInfo, ids = v.industryIdentifiers || [];
    const isbn = isbnKey((ids.find(i => i.type === 'ISBN_13') || ids.find(i => i.type === 'ISBN_10') || {}).identifier || '');
    return { title: [v.title, v.subtitle].filter(Boolean).join(': '), authors: v.authors || [], publisher: v.publisher || '', year: parseInt(v.publishedDate) || '',
      pages: v.pageCount || '', lang: v.language || '', isbn, desc: v.description || '',
      cover: (v.imageLinks?.thumbnail || '').replace('http:', 'https:').replace('&edge=curl', '') || (isbn ? `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false` : '') };
  });
}
async function olSearch(q) {
  if (isIsbn(q)) {
    const i = isbn13(q);
    const r = await tfetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${i}&jscmd=data&format=json`);
    if (!r.ok) throw new Error('errore ' + r.status);
    const d = (await r.json())['ISBN:' + i];
    if (!d) return olSearch('isbn:' + i);
    return [{ title: d.title + (d.subtitle ? ': ' + d.subtitle : ''), authors: (d.authors || []).map(a => a.name), publisher: d.publishers?.[0]?.name || '',
      year: parseInt(d.publish_date) || '', pages: d.number_of_pages || '', lang: '', isbn: i, desc: '', cover: d.cover?.medium || `https://covers.openlibrary.org/b/isbn/${i}-M.jpg?default=false` }];
  }
  const r = await tfetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=15&fields=title,author_name,first_publish_year,isbn,cover_i,publisher,number_of_pages_median,language`);
  if (!r.ok) throw new Error('errore ' + r.status);
  return ((await r.json()).docs || []).map(d => ({ title: d.title, authors: d.author_name || [], publisher: d.publisher?.[0] || '', year: d.first_publish_year || '',
    pages: d.number_of_pages_median || '', lang: d.language?.[0] || '', isbn: isbnKey((d.isbn || []).find(x => x.length === 13) || d.isbn?.[0] || ''), desc: '',
    cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '' }));
}
const tfetch = (u, ms = 8000) => fetch(u, { signal: AbortSignal.timeout(ms) });
let found = [], searchGen = 0;
// Ogni nuova ricerca (o cambio di modalità) invalida le precedenti: le loro risposte tardive vengono scartate
const cancelSearch = () => ++searchGen;
async function doSearch(q) {
  q = q.trim(); if (!q) return false;
  const gen = ++searchGen, res = [];
  $('#search-q').value = q; $('#add-msg').textContent = 'Cerco…'; $('#results').innerHTML = '';
  const errs = [], seen = new Set(); found = res;
  const run = (n, fn) => fn(q).catch(e => { errs.push(`${n}: ${e.name === 'TimeoutError' ? 'timeout' : e.message}`); return []; })
    .then(r => { if (gen !== searchGen) return; for (const x of r) { const k = x.isbn || x.title + x.publisher + x.year; if (!seen.has(k)) { seen.add(k); res.push(x); } } show(false); });
  const show = done => {
    if (gen !== searchGen) return;
    $('#add-msg').textContent = found.length ? 'Scegli l’edizione da aggiungere:' + (done ? '' : ' (altre fonti in caricamento…)')
      : done ? 'Nessun risultato' + (errs.length ? ' (' + errs.join('; ') + ')' : '') + '. Prova con altre parole, l’ISBN, o aggiungi a mano.' : 'Cerco…';
    $('#results').innerHTML = found.map((x, i) => `<li data-i="${i}">${x.cover ? `<img src="${esc(x.cover)}" alt="" onerror="this.outerHTML='<div class=ph></div>'">` : '<div class="ph"></div>'}
      <div><div class="t">${esc(x.title)}</div><div class="s">${esc(x.authors.join(', '))}</div>
      <div class="s">${esc([x.publisher, x.year, x.lang, x.pages && x.pages + ' pp.', x.isbn].filter(Boolean).join(' · '))}</div></div></li>`).join('');
  };
  await Promise.all([run('Google Books', gbSearch), run('Open Library', olSearch)]);
  show(true);
  return gen === searchGen;
}
$('#search-form').onsubmit = e => { e.preventDefault(); endBatch(); doSearch($('#search-q').value); };
$('#results').onclick = e => {
  const add = e.target.closest('[data-add]'), open = e.target.closest('[data-open]');
  if (add) return addChecked(add.dataset.add);
  if (open) { $('#dlg-add').close(); return openBook(open.dataset.open); }
  const li = e.target.closest('li[data-i]'); if (!li) return;
  const x = found[+li.dataset.i];
  const dup = x.isbn && live().find(b => b.isbn && isbnKey(b.isbn) === isbnKey(x.isbn));
  if (dup?.status === 'wish') {
    if (confirm('È nei tuoi desiderati. Segnarlo come posseduto (da leggere)?')) {
      put({ ...dup, status: 'toread', updated: new Date().toISOString() }); save(); $('#dlg-add').close(); toast('Spostato in libreria'); autoSync();
    }
    return;
  }
  if (dup && !confirm('Hai già questa edizione. Aggiungerla di nuovo?')) return;
  openBook(null, { id: uid(), ...x, lang: normLang(x.lang), cover: hdCover(x.cover), status: 'toread', rating: 0, shelves: [], tags: [], added: new Date().toISOString(), updated: new Date().toISOString() });
};
$('#btn-add').onclick = () => { endBatch(); $('#results').innerHTML = ''; $('#add-msg').textContent = ''; $('#search-q').value = ''; $('#dlg-add').showModal(); };
$('#dlg-add').addEventListener('close', endBatch);
$('#btn-manual').onclick = () => openBook(null, { id: uid(), title: '', authors: [], status: 'toread', rating: 0, shelves: [], tags: [], added: new Date().toISOString() });

/* ---------- codice a barre ---------- */
let stream = null, scanning = false, scanGen = 0;
// scanGen invalida un avvio ancora in corso: se la finestra si chiude mentre si attende la fotocamera, il flusso viene spento appena arriva
function stopScan() {
  scanGen++; scanning = false;
  if (stream) stream.getTracks().forEach(t => t.stop()); stream = null;
  const v = $('#video'); v.srcObject = null; v.hidden = true;
}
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
  stopScan(); const gen = scanGen, alive = () => gen === scanGen;
  const msg = $('#add-msg'); msg.textContent = 'Avvio fotocamera…';
  try {
    const detect = await detectorFor();
    if (!alive()) return;
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if (!alive()) { s.getTracks().forEach(t => t.stop()); return; }
    stream = s;
    try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch {}
    if (!alive()) return;
    const v = $('#video'); v.muted = true; v.srcObject = stream; v.hidden = false; await v.play();
    if (!alive()) return;
    scanning = true;
    const how = 'BarcodeDetector' in window ? 'nativo' : 'ZXing';
    const base = hint + ' (lettore ' + how + ') ';
    msg.textContent = base;
    while (scanning && alive()) {
      let code = null;
      try { code = await detect(v); } catch (err) { msg.textContent = 'Errore lettore: ' + err.message; }
      if (!alive()) return;
      if (code && isIsbn(code)) { if (onCode(isbn13(code)) === 'stop') return; }
      else if (code) msg.textContent = base + `Letto ${code}, ma non è un ISBN: cerca il codice che inizia con 978 o 979.`;
      await new Promise(r => setTimeout(r, 200));
    }
  } catch (e) { if (alive()) { stopScan(); msg.textContent = 'Fotocamera non disponibile: ' + e.message; } }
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
function endBatch() { stopScan(); cancelSearch(); queue = []; $('#batch-box').hidden = true; }
$('#btn-batch').onclick = () => {
  endBatch(); $('#results').innerHTML = ''; $('#batch-box').hidden = false; renderQueue();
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
  let n = 0, dup = 0, moved = 0;
  for (const x of queue) {
    if (x.loading) continue;
    const old = live().find(b => b.isbn && isbnKey(b.isbn) === isbnKey(x.isbn));
    if (old?.status === 'wish') { put({ ...old, status: 'toread', updated: now }); moved++; continue; }
    if (old) { dup++; continue; }
    books.push(clean({ id: uid(), ...x, cover: hdCover(x.cover), status: 'toread', rating: 0, shelves: [...shelves], tags: [...tags], added: now, updated: now })); n++;
  }
  endBatch(); save(); $('#dlg-add').close();
  toast(`${n} libri aggiunti` + (moved ? `, ${moved} spostati dai desiderati` : '') + (dup ? `, ${dup} già presenti` : '')); autoSync();
};


/* ---------- foto copertina (codice a barre, poi OCR) ---------- */
$('#photo').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return; endBatch();
  const gen = searchGen, alive = () => gen === searchGen;   // un'altra azione nel frattempo annulla la lettura della foto
  const msg = $('#add-msg'); $('#results').innerHTML = '';
  const img = new Image(), url = URL.createObjectURL(file);
  try {
    img.src = url;
    try { await img.decode(); }
    catch { if (alive()) msg.textContent = 'Non riesco ad aprire questa immagine (formato non supportato?). Prova con una foto JPEG o scrivi il titolo.'; return; }
    try {
      if (alive()) msg.textContent = 'Cerco un codice a barre nella foto…';
      const code = await (await detectorFor())(img).catch(() => null);
      if (!alive()) return;
      if (code && isIsbn(code)) { toast('ISBN ' + isbn13(code)); return doSearch(isbn13(code)); }
    } catch (err) { console.warn(err); }
    await ocr(img, alive, msg);
  } finally { URL.revokeObjectURL(url); }
};
async function ocr(img, alive, msg) {
  try {
    msg.textContent = 'Leggo il testo della copertina (la prima volta scarica il modello, ~15 MB)…';
    await (window.Tesseract ? 0 : loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js', 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F'));
    if (!alive()) return;
    const { data } = await Tesseract.recognize(downscale(img), 'ita+eng');
    if (!alive()) return;
    const isbn = isbnInText(data.text);
    if (isbn) return doSearch(isbn);
    const lines = data.lines.filter(l => l.confidence > 55 && /[a-zà-ù]{3,}/i.test(l.text))
      .map(l => ({ t: l.text.replace(/[^\p{L}\p{N}' ]/gu, ' ').replace(/\s+/g, ' ').trim(), h: l.bbox.y1 - l.bbox.y0 }))
      .filter(l => l.t.length > 2).sort((a, b) => b.h - a.h).slice(0, 3);
    if (!lines.length) { msg.textContent = 'Non riesco a leggere il testo. Prova con una foto più nitida o scrivi il titolo.'; return; }
    const q = lines.map(l => l.t).join(' ').slice(0, 80);
    $('#search-q').value = q; toast('Letto: ' + q);
    if (await doSearch(q)) $('#add-msg').textContent = 'Testo letto dalla foto: “' + q + '”. Se non trovi il libro correggi la ricerca. Scegli l’edizione:';
  } catch (err) { if (alive()) msg.textContent = 'Lettura foto non riuscita (serve connessione): ' + err.message; }
}
function downscale(img, max = 1600) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = img.naturalWidth * s; c.height = img.naturalHeight * s;
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c;
}


/* ---------- "Ce l'ho già?": scansione che verifica senza aggiungere ---------- */
let checked = null;
$('#btn-check').onclick = () => {
  endBatch(); $('#results').innerHTML = ''; checked = null;
  let last = '', lastT = 0;
  startScan(async code => {
    if (code === last && Date.now() - lastT < 4000) return;   // stesso codice ancora inquadrato
    last = code; lastT = Date.now();
    const gen = searchGen, hits = live().filter(b => b.isbn && isbnKey(b.isbn) === code);
    navigator.vibrate?.(hits.length ? [60, 60, 60] : 200);
    if (hits.length) return showCheck(code, hits);
    showCheck(code, [], { isbn: code, title: 'Cerco ' + code + '…', authors: [], loading: true });
    let r = await gbSearch(code).catch(() => []);
    if (!r.length) r = await olSearch(code).catch(() => []);
    if (gen !== searchGen || last !== code) return;
    // si tiene l'ISBN letto: la ricerca può restituire un'altra edizione
    showCheck(code, [], { ...(r[0] || { title: 'ISBN ' + code + ' (titolo non trovato)', authors: [] }), isbn: code });
  }, 'Inquadra il codice a barre: ti dico se il libro è già in libreria o nei desiderati.');
};
function showCheck(code, hits, x) {
  checked = x || null;
  const where = b => [b.status === 'wish' ? 'nei desiderati' : STATUS[b.status], b.shelves.join(', '), b.loanTo && 'prestato a ' + b.loanTo].filter(Boolean).join(' · ');
  $('#results').innerHTML = hits.length
    ? hits.map(b => `<li data-open="${esc(b.id)}" class="${b.status === 'wish' ? 'check-wish' : 'check-yes'}">${b.cover ? `<img src="${esc(b.cover)}" alt="" onerror="this.outerHTML='<div class=ph></div>'">` : '<div class="ph"></div>'}
      <div><div class="verdict">${b.status === 'wish' ? '★ È nei tuoi desiderati' : '✓ Ce l’hai già'}</div><div class="t">${esc(b.title)}</div>
      <div class="s">${esc(b.authors.join(', '))}</div><div class="s">${esc(where(b))}</div></div></li>`).join('')
    : `<li class="check-no">${x.cover ? `<img src="${esc(x.cover)}" alt="" onerror="this.outerHTML='<div class=ph></div>'">` : '<div class="ph"></div>'}
      <div class="grow"><div class="verdict">✗ Non ce l’hai</div><div class="t">${esc(x.title)}</div><div class="s">${esc([x.authors.join(', '), x.publisher, x.year, code].filter(Boolean).join(' · '))}</div>
      ${x.loading ? '' : `<div class="row"><button type="button" class="ghost" data-add="wish">+ Desiderati</button><button type="button" class="ghost" data-add="toread">+ Libreria</button></div>`}</div></li>`;  $('#results').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function addChecked(status) {
  if (!checked || checked.loading) return;
  const now = new Date().toISOString();
  books.push(clean({ id: uid(), ...checked, cover: hdCover(checked.cover), status, rating: 0, shelves: [], tags: [], added: now, updated: now }));
  save(); autoSync();
  toast(status === 'wish' ? 'Aggiunto ai desiderati' : 'Aggiunto alla libreria');
  showCheck(checked.isbn, live().filter(b => b.isbn === checked.isbn));
}

/* ---------- impostazioni, import/export, cestino, sync ---------- */
$('#btn-sync').onclick = async () => {
  $('#s-token').value = cfg.token; $('#s-gkey').value = cfg.gkey || ''; $('#s-gist').value = cfg.gist; $('#s-msg').textContent = ''; $('#s-persist').textContent = '';
  $('#btn-trash').textContent = `Cestino (${trashed().length})`;
  askImport(null);
  $('#dlg-set').showModal();
  const p = await navigator.storage?.persisted?.().catch(() => null);
  if (p === false) $('#s-persist').textContent = 'Attenzione: il browser può cancellare questi dati se non usi Biblio per un po’ (soprattutto Safari su iPhone). Installala nella schermata Home, sincronizzala o esporta un backup ogni tanto.';
};
$('#btn-gkey').onclick = () => { cfg.gkey = $('#s-gkey').value.trim(); saveCfg(); toast(cfg.gkey ? 'Chiave salvata' : 'Chiave rimossa'); };
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  cfg.lastBackup = new Date().toISOString(); cfg.snooze = ''; saveCfg(); checkBackup();
}
const stampName = ext => `biblio-${today()}.${ext}`;
const exportJSON = () => download(stampName('json'), JSON.stringify(books, null, 1), 'application/json');
$('#btn-export').onclick = exportJSON;
$('#btn-csv').onclick = () => download(stampName('csv'), toCSV(live().sort(CMP.title)), 'text/csv;charset=utf-8');
// Un backup JSON si può unire o ripristinare: si sceglie dopo aver visto che cosa contiene
let pendingImp = null;
function askImport(items, complete) {
  pendingImp = items; $('#imp-box').hidden = !items; if (!items) return;
  const n = items.filter(b => !b.deleted).length;
  $('#imp-restore').disabled = !complete;
  $('#imp-info').textContent = complete ? `Il backup contiene ${n} libri. Che cosa vuoi fare?` : `Questo file non è un backup completo di Biblio (libri riconosciuti: ${n}): si può solo unire.`;
  $('#s-msg').textContent = ''; $('#imp-box').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
$('#imp-cancel').onclick = () => askImport(null);
$('#imp-merge').onclick = () => {
  const items = pendingImp; if (!items) return;
  const n = merge(items); askImport(null); save(); autoSync();
  $('#s-msg').textContent = `Importato: ${items.length} voci lette, ${n} aggiunte o aggiornate.`;
};
$('#imp-restore').onclick = async () => {
  const items = pendingImp; if (!items) return;
  // Prima si scaricano le modifiche fatte altrove: se il ripristino non le conosce, alla sincronizzazione successiva vincerebbero loro
  const linked = !!(cfg.token && cfg.gist); let fresh = true;
  if (linked) {
    const btns = document.querySelectorAll('#imp-box button'); btns.forEach(b => { b.disabled = true; });
    $('#s-msg').textContent = 'Scarico le ultime modifiche…';
    fresh = await Promise.race([sync().then(() => true, () => false), new Promise(r => setTimeout(r, 15000, false))]);
    const same = pendingImp === items; // durante l'attesa si può aver scelto un altro file, magari non ripristinabile
    btns.forEach(b => { if (same || b.id !== 'imp-restore') b.disabled = false; });
    if (!same) return;
    $('#s-msg').textContent = ''; if (!$('#dlg-set').open) return;
  }
  const r = restoreLists(books, items), stale = 'Non riesco a scaricare le ultime modifiche dal Gist: quelle fatte su altri dispositivi potrebbero prevalere sul backup.';
  if (!r.changed) { askImport(null); $('#s-msg').textContent = 'La libreria è già uguale al backup.' + (fresh ? '' : ' ' + stale); return; }
  if (!confirm(`Riportare la libreria com’era nel backup${linked && fresh ? ', anche sugli altri dispositivi sincronizzati' : ''}?\nLibri ripristinati: ${r.restored}. Libri messi nel cestino: ${r.trashed}.${fresh ? '' : '\n\n' + stale}`)) return;
  const before = books; books = r.books;
  if (!persist()) { books = before; $('#s-msg').textContent = 'Backup non ripristinato: lo spazio del browser è esaurito. La libreria non è cambiata.'; return; }
  askImport(null); render(); autoSync();
  $('#btn-trash').textContent = `Cestino (${trashed().length})`;
  $('#s-msg').textContent = `Backup ripristinato: ${r.restored} libri ripristinati, ${r.trashed} messi nel cestino.`;
};
$('#imp').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  askImport(null);
  try {
    const text = await file.text();
    if (/\.csv$/i.test(file.name) || !/^\s*[[{]/.test(text)) {
      // CSV (di Biblio o di Goodreads): aggiunge solo i libri che non ci sono già
      const items = fromCSV(text), now = new Date().toISOString();
      const has = new Set(live().flatMap(b => [b.id, b.isbn && 'i' + isbnKey(b.isbn), 't' + fold(b.title) + '|' + fold(b.authors[0])]).filter(Boolean));
      let n = 0;
      for (const b of items) {
        if (has.has(b.id) || (b.isbn && has.has('i' + b.isbn)) || has.has('t' + fold(b.title) + '|' + fold(b.authors[0]))) continue;
        if (books.some(x => x.id === b.id)) b.id = uid();
        books.push({ ...b, added: b.added || now, updated: now }); n++;
        has.add(b.isbn && 'i' + b.isbn); has.add('t' + fold(b.title) + '|' + fold(b.authors[0]));
      }
      save(); autoSync();
      $('#s-msg').textContent = `CSV: ${items.length} libri letti, ${n} aggiunti, ${items.length - n} già presenti.`;
    } else { const data = JSON.parse(text); askImport(cleanAll(data), isBackup(data)); }
  } catch (err) { $('#s-msg').textContent = 'File non valido: ' + (err instanceof SyntaxError ? 'non è un JSON' : err.message); }
};
function merge(remote) { const r = mergeLists(books, remote); books = r.books; return r.changed; }

const trashed = () => books.filter(b => b.deleted && !b.purged && b.title).sort((a, b) => b.updated.localeCompare(a.updated));
function renderTrash() {
  const t = trashed();
  $('#trash').innerHTML = t.length ? t.map(b => `<li><div class="grow"><div class="t">${esc(b.title)}</div><div class="s">${esc(b.authors.join(', '))} · eliminato il ${esc(b.updated.slice(0, 10))}</div></div>
    <button type="button" class="ghost" data-restore="${esc(b.id)}">Ripristina</button></li>`).join('') : '<li class="muted">Il cestino è vuoto.</li>';
  $('#trash-empty').disabled = !t.length;
  $('#btn-trash').textContent = `Cestino (${t.length})`;
}
$('#btn-trash').onclick = () => { renderTrash(); $('#dlg-trash').showModal(); };
$('#trash').onclick = e => { const b = e.target.closest('[data-restore]'); if (b) { restore([b.dataset.restore]); renderTrash(); toast('Ripristinato'); } };
$('#trash-empty').onclick = () => {
  const t = trashed(); if (!t.length || !confirm(`Eliminare definitivamente ${t.length} libri?`)) return;
  const now = new Date().toISOString();
  for (const b of t) put(purgeFields(b, now));
  save(); renderTrash(); autoSync();
};

async function gh(path, opt = {}) {
  const r = await fetch('https://api.github.com' + path, { ...opt, headers: { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' } });
  if (!r.ok) throw new Error('GitHub ' + r.status); return r.json();
}
// Una sola sincronizzazione alla volta: una richiesta arrivata durante quella in corso la fa ripetere subito dopo
let syncing = null, syncAgain = false;
function sync() {
  if (syncing) { syncAgain = true; return syncing; }
  syncing = (async () => { try { do { syncAgain = false; await syncOnce(); } while (syncAgain); } finally { syncing = null; } })();
  return syncing;
}
async function syncOnce() {
  if (!cfg.token) throw new Error('Inserisci il token');
  if (cfg.gist) {
    const g = await gh('/gists/' + cfg.gist), file = g.files['biblio.json'];
    if (file) merge(JSON.parse(file.truncated ? await (await fetch(file.raw_url)).text() : file.content));
    persist();
    await gh('/gists/' + cfg.gist, { method: 'PATCH', body: JSON.stringify({ files: { 'biblio.json': { content: JSON.stringify(books) } } }) });
  } else {
    const g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: 'Biblio – dati libreria', public: false, files: { 'biblio.json': { content: JSON.stringify(books) } } }) });
    cfg.gist = g.id;
  }
  saveCfg(); render();
}
$('#btn-syncnow').onclick = async () => {
  cfg.gkey = $('#s-gkey').value.trim(); cfg.token = $('#s-token').value.trim(); saveCfg(); cfg.gist = $('#s-gist').value.trim();
  $('#s-msg').textContent = 'Sincronizzo…';
  try { await sync(); $('#s-gist').value = cfg.gist; $('#s-msg').textContent = 'Fatto. ID Gist: ' + cfg.gist + ' (usalo sugli altri dispositivi).'; }
  catch (e) { $('#s-msg').textContent = 'Errore: ' + e.message; }
};
let st; function autoSync() { if (!cfg.token || !cfg.gist) return; clearTimeout(st); st = setTimeout(() => sync().catch(e => toast('Sync: ' + e.message)), 1500); }

/* ---------- selezione e modifica in blocco ---------- */
$('#btn-sel').onclick = () => { selecting = !selecting; sel.clear(); $('#btn-sel').setAttribute('aria-pressed', selecting); render(); };
$('#sel-cancel').onclick = () => { selecting = false; sel.clear(); $('#btn-sel').setAttribute('aria-pressed', false); render(); };
$('#sel-all').onclick = () => { if (shown.every(b => sel.has(b.id))) sel.clear(); else shown.forEach(b => sel.add(b.id)); render(); };
$('#sel-edit').onclick = () => {
  if (!sel.size) return toast('Seleziona almeno un libro');
  $('#bulk-head').textContent = `Modifica ${sel.size} libri`; $('#bulk-form').reset(); $('#dlg-bulk').showModal();
};
$('#bulk-form').onsubmit = e => {
  e.preventDefault(); const el = e.target.elements, now = new Date().toISOString();
  const addS = list(el.addShelves.value), addT = list(el.addTags.value), delS = list(el.delShelves.value), delT = list(el.delTags.value);
  for (const b of books) if (sel.has(b.id) && !b.deleted) {
    if (el.status.value) b.status = el.status.value;
    // la data di fine lettura si mette solo se indicata: segnare come letti libri già in casa non deve gonfiare le statistiche dell'anno
    if (el.finished.value && b.status === 'read' && !b.finished) b.finished = el.finished.value;
    b.shelves = [...new Set([...b.shelves, ...addS])].filter(x => !delS.includes(x));
    b.tags = [...new Set([...b.tags, ...addT])].filter(x => !delT.includes(x));
    b.updated = now;
  }
  const n = sel.size; selecting = false; sel.clear(); save(); $('#dlg-bulk').close(); toast(`${n} libri modificati`); autoSync();
};
$('#bulk-del').onclick = () => {
  if (!confirm(`Spostare ${sel.size} libri nel cestino?`)) return;
  const now = new Date().toISOString(), ids = [...sel];
  for (const b of books) if (sel.has(b.id)) Object.assign(b, { deleted: true, updated: now });
  selecting = false; sel.clear(); save(); $('#dlg-bulk').close(); autoSync();
  toast(`${ids.length} libri nel cestino`, 'Annulla', () => restore(ids));
};

/* ---------- riepilogo ---------- */
const MONTHS = ['G', 'F', 'M', 'A', 'M', 'G', 'L', 'A', 'S', 'O', 'N', 'D'];
function topN(arr, n = 5) { const m = {}; arr.forEach(k => m[k] = (m[k] || 0) + 1); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n); }
$('#btn-stats').onclick = () => {
  const all = live(), mine = owned(), yr = new Date().getFullYear(), read = all.filter(b => b.status === 'read');
  const thisYear = read.filter(b => b.finished.startsWith(yr));
  const perMonth = Array(12).fill(0); thisYear.forEach(b => perMonth[+b.finished.slice(5, 7) - 1]++);
  const mx = Math.max(1, ...perMonth), rated = read.filter(b => b.rating), lent = mine.filter(b => b.loanTo);
  const list2 = (t, rows) => rows.length ? `<h3 class="stats-h">${t}</h3>` + rows.map(([k, v]) => `<div class="row" style="justify-content:space-between"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('') : '';
  $('#stats').innerHTML = `<div class="stat-grid">
    <div class="stat"><b>${mine.length}</b>libri in libreria</div>
    <div class="stat"><b>${thisYear.length}</b>letti nel ${yr}</div>
    <div class="stat"><b>${thisYear.reduce((a, b) => a + (+b.pages || 0), 0)}</b>pagine lette nel ${yr}</div>
    <div class="stat"><b>${rated.length ? (rated.reduce((a, b) => a + b.rating, 0) / rated.length).toFixed(1) : '—'}</b>voto medio</div>
    <div class="stat"><b>${mine.filter(b => b.status === 'toread').length}</b>da leggere</div>
    <div class="stat"><b>${mine.filter(b => b.status === 'reading').length}</b>in lettura</div>
    <div class="stat"><b>${lent.length}</b>prestati</div>
    <div class="stat"><b>${all.length - mine.length}</b>desiderati</div></div>
    <h3 class="stats-h">Letti per mese nel ${yr} (serve la data “Finito il”)</h3>
    <div class="bars">${perMonth.map(v => `<div style="height:${v / mx * 100}%" title="${v}"></div>`).join('')}</div>
    <div class="bars-l">${MONTHS.map(m => `<span>${m}</span>`).join('')}</div>
    ${list2('Prestiti', lent.sort((a, b) => (a.loanDate || '').localeCompare(b.loanDate || '')).map(b => [b.title, b.loanTo + (b.loanDate ? ' dal ' + b.loanDate : '')]))}
    ${list2('Autori più presenti', topN(mine.flatMap(b => b.authors)))}
    ${list2('Scaffali', topN(mine.flatMap(b => b.shelves), 8))}
    ${list2('Lingue', topN(mine.map(b => langName(b.lang)).filter(Boolean)))}`;
  $('#dlg-stats').showModal();
};

/* ---------- promemoria di backup (solo senza sincronizzazione) ---------- */
function checkBackup() {
  const n = live().length, days = cfg.lastBackup ? Math.floor((Date.now() - Date.parse(cfg.lastBackup)) / 864e5) : null;
  const due = n >= 5 && !(cfg.token && cfg.gist) && (days === null || days >= 30) && !(cfg.snooze && Date.parse(cfg.snooze) > Date.now());
  $('#banner').hidden = !due;
  if (due) $('#banner-t').textContent = days === null ? `Non hai ancora salvato una copia dei tuoi ${n} libri.` : `Ultima copia di sicurezza ${days} giorni fa.`;
}
$('#banner-go').onclick = exportJSON;
$('#banner-x').onclick = () => { cfg.snooze = new Date(Date.now() + 7 * 864e5).toISOString(); saveCfg(); checkBackup(); };

/* ---------- più schede aperte: si aggiornano a vicenda ---------- */
addEventListener('storage', e => {
  if (e.key === KEY) { try { books = cleanAll(JSON.parse(e.newValue || '[]')); render(); } catch {} }
  if (e.key === CFG) cfg = { ...cfg, ...load(CFG, {}) };
});

render();
if (cfg.token && cfg.gist) sync().catch(() => {});
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
