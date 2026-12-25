'use strict';
/* Logica senza interfaccia: ISBN, normalizzazione dei dati, unione, CSV.
   Caricato prima di app.js nel browser; in Node lo usano i test (node --test). */

const STATUS = { toread: 'Da leggere', reading: 'In lettura', read: 'Letto', wish: 'Desiderato' };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const list = s => String(s ?? '').split(',').map(x => x.trim()).filter(Boolean);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Giorno secondo l'orologio del dispositivo: toISOString() è in UTC e tra mezzanotte e le due darebbe il giorno prima
const isoDay = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
const today = () => isoDay(new Date());
// Da data e ora salvate (UTC) al giorno locale. La mezzanotte UTC esatta viene dagli import, dove conta solo la data
const localDay = s => { s = String(s ?? ''); return !s.includes('T') || s.endsWith('T00:00:00.000Z') || isNaN(Date.parse(s)) ? s.slice(0, 10) : isoDay(new Date(s)); };
// minuscolo e senza accenti: "Perché" trova "perche"
const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/* ---------- ISBN: cifra di controllo e forma unica ISBN-13 ---------- */
const digits = s => String(s ?? '').replace(/[-\s]/g, '').toUpperCase();
const ean = d => { let s = 0; for (let i = 0; i < 12; i++) s += +d[i] * (i % 2 ? 3 : 1); return (10 - s % 10) % 10; };
function isbn13(s) {
  const d = digits(s);
  if (/^97[89]\d{10}$/.test(d)) return ean(d) === +d[12] ? d : '';
  if (/^\d{9}[\dX]$/.test(d)) {
    let s10 = 0; for (let i = 0; i < 10; i++) s10 += (d[i] === 'X' ? 10 : +d[i]) * (10 - i);
    if (s10 % 11) return '';
    const b = '978' + d.slice(0, 9); return b + ean(b);
  }
  return '';
}
const isIsbn = s => !!isbn13(s);
const isbnKey = s => isbn13(s) || digits(s);
// ISBN valido in un testo letto con l'OCR: 978/979 a 13 cifre, oppure un ISBN-10 dopo la scritta "ISBN"
function isbnInText(t) {
  for (const m of String(t).matchAll(/97[89][\d\s-]{10,16}/g)) { const d = m[0].replace(/\D/g, '').slice(0, 13); if (isIsbn(d)) return isbn13(d); }
  for (const m of String(t).matchAll(/ISBN[:\s-]*([\dX][\dX\s-]{8,14})/gi)) { const d = m[1].replace(/[^\dX]/gi, '').slice(0, 10); if (isIsbn(d)) return isbn13(d); }
  return '';
}

/* ---------- lingue: Google usa "it", Open Library "ita" ---------- */
const LANG3 = { ita: 'it', eng: 'en', fre: 'fr', fra: 'fr', ger: 'de', deu: 'de', spa: 'es', por: 'pt', lat: 'la', rus: 'ru', jpn: 'ja', chi: 'zh', zho: 'zh',
  dut: 'nl', nld: 'nl', gre: 'el', ell: 'el', grc: 'grc', ara: 'ar', swe: 'sv', pol: 'pl', dan: 'da', nor: 'no', fin: 'fi', cze: 'cs', ces: 'cs', hun: 'hu',
  rum: 'ro', ron: 'ro', tur: 'tr', heb: 'he', kor: 'ko', cat: 'ca', slv: 'sl', hrv: 'hr', srp: 'sr', ukr: 'uk', alb: 'sq', sqi: 'sq' };
const normLang = s => { const l = String(s ?? '').trim().toLowerCase(); return LANG3[l] || l; };
const LANG_NAME = { it: 'Italiano', en: 'Inglese', fr: 'Francese', de: 'Tedesco', es: 'Spagnolo', pt: 'Portoghese', la: 'Latino', ru: 'Russo', ja: 'Giapponese',
  zh: 'Cinese', nl: 'Olandese', el: 'Greco', grc: 'Greco antico', ar: 'Arabo', sv: 'Svedese', pl: 'Polacco' };
const langName = l => LANG_NAME[l] || l;

/* ---------- copertine più grandi ---------- */
function hdCover(u) {
  u = String(u ?? '');
  if (/^https:\/\/covers\.openlibrary\.org\/.*-M\.jpg/.test(u)) return u.replace('-M.jpg', '-L.jpg');
  if (/^https:\/\/books\.google\.[a-z.]+\/books\/(content|publisher)/.test(u) && !/[?&]fife=/.test(u)) return u + '&fife=w400-h600';
  return u;
}

/* ---------- normalizzazione dei libri (archivio, import, Gist) ---------- */
const date10 = v => /^\d{4}-\d{2}-\d{2}/.test(String(v ?? '')) ? String(v).slice(0, 10) : '';
const num = v => { const n = Math.round(+v); return Number.isFinite(n) && n > 0 ? n : ''; };
function clean(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  const id = String(b.id ?? '').trim() || uid();
  const arr = v => Array.isArray(v) ? [...new Set(v.map(x => String(x ?? '').trim()).filter(Boolean))] : list(typeof v === 'string' ? v : '');
  const str = v => typeof v === 'string' ? v : v == null ? '' : String(v);
  const out = { ...b, id,
    title: str(b.title).trim() || (b.deleted ? '' : 'Senza titolo'), authors: arr(b.authors), shelves: arr(b.shelves), tags: arr(b.tags),
    isbn: b.isbn ? isbnKey(b.isbn) : '', status: b.status in STATUS ? b.status : 'toread',
    rating: Math.max(0, Math.min(5, Math.round(+b.rating) || 0)), year: num(b.year), pages: num(b.pages),
    seriesNo: b.seriesNo === '' || b.seriesNo == null || !Number.isFinite(+b.seriesNo) || +b.seriesNo <= 0 ? '' : +b.seriesNo,
    lang: normLang(b.lang), finished: date10(b.finished), loanDate: date10(b.loanDate),
    added: str(b.added), updated: str(b.updated), deleted: !!b.deleted };
  for (const k of ['publisher', 'cover', 'desc', 'notes', 'series', 'loanTo']) out[k] = str(b[k]);
  if (b.purged) out.purged = true;
  delete out.loading;
  return out;
}
function cleanAll(a) {
  if (!Array.isArray(a)) throw new Error('il file non contiene un elenco di libri');
  return a.map(clean).filter(Boolean);
}

/* ---------- unione: per ogni libro vince la versione modificata più di recente ---------- */
// restituisce l'elenco unito e quante voci locali sono cambiate
function mergeLists(local, remote) {
  const m = new Map(local.map(b => [b.id, b])); let changed = 0;
  for (const r of cleanAll(remote)) { const l = m.get(r.id); if (!l || r.updated > (l.updated || '')) { m.set(r.id, r); changed++; } }
  return { books: [...m.values()], changed };
}
/* ---------- ripristino: la libreria torna com'era nel backup ---------- */
// Ciò che cambia riceve una data nuova: con quella del backup, alla prima sincronizzazione vincerebbero di nuovo le versioni successive.
// I libri che nel backup non ci sono finiscono nel cestino, da cui si possono recuperare.
function restoreLists(local, backup, now = new Date().toISOString()) {
  const m = new Map(local.map(b => [b.id, b])), want = new Map(cleanAll(backup).map(b => [b.id, b]));
  const stamp = b => { const t = Date.parse(b?.updated); return t >= Date.parse(now) ? new Date(t + 1).toISOString() : now; };
  const content = b => JSON.stringify(Object.entries(b).filter(([k]) => k !== 'updated').sort());
  let restored = 0, trashed = 0, changed = 0;
  for (const l of local) { const b = want.get(l.id); if (!l.deleted && (!b || b.purged)) { m.set(l.id, { ...l, deleted: true, updated: stamp(l) }); trashed++; changed++; } }
  for (const b of want.values()) {
    const l = m.get(b.id);
    if (b.purged) { if (!l) m.set(b.id, b); continue; }
    if (l && content(l) === content(b)) continue;
    m.set(b.id, { ...b, updated: stamp(l) }); changed++;
    if (!b.deleted) restored++; else if (!l || !l.deleted || l.purged) trashed++; // torna nel cestino, anche se era stato svuotato
  }
  return { books: [...m.values()], restored, trashed, changed };
}
// Il ripristino toglie ciò che nel file non c'è: un elenco vuoto o con voci non riconosciute si può solo unire
const isBackup = a => Array.isArray(a) && a.length > 0 && a.every(b => b && typeof b === 'object' && typeof b.id === 'string' && b.id.trim() && (b.deleted || typeof b.title === 'string'));
// svuota un libro eliminato lasciando solo il segno dell'eliminazione (serve alla sincronizzazione)
const purgeFields = (b, now = new Date().toISOString()) => ({ id: b.id, title: '', deleted: true, purged: true, updated: now });

/* ---------- CSV (separatore ; con BOM per Excel in italiano; in lettura si riconosce , o ;) ---------- */
function parseCSV(text) {
  text = String(text).replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0], sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}
const CSV_COLS = [['title', 'Titolo'], ['authors', 'Autori'], ['isbn', 'ISBN'], ['year', 'Anno'], ['pages', 'Pagine'], ['publisher', 'Editore'], ['lang', 'Lingua'],
  ['series', 'Serie'], ['seriesNo', 'Numero nella serie'], ['status', 'Stato'], ['rating', 'Voto'], ['finished', 'Finito il'],
  ['shelves', 'Scaffali'], ['tags', 'Tag'], ['loanTo', 'Prestato a'], ['loanDate', 'Prestato il'], ['notes', 'Note'],
  ['added', 'Aggiunto il'], ['id', 'ID']];
function toCSV(books) {
  const cell = v => { const s = String(v ?? ''); return /[";\n\r,]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const val = (b, k) => Array.isArray(b[k]) ? b[k].join(', ') : k === 'status' ? STATUS[b[k]] : k === 'added' ? localDay(b.added) : b[k] || '';
  return '\uFEFF' + [CSV_COLS.map(c => c[1]), ...books.map(b => CSV_COLS.map(([k]) => val(b, k)))].map(r => r.map(cell).join(';')).join('\r\n');
}
// Importa un CSV di Biblio o l'esportazione di Goodreads ("My Books" → Export)
function fromCSV(text) {
  const rows = parseCSV(text); if (rows.length < 2) throw new Error('il CSV è vuoto');
  const head = rows[0].map(h => fold(h.trim()));
  const col = (...names) => { for (const n of names) { const i = head.indexOf(fold(n)); if (i >= 0) return i; } return -1; };
  const goodreads = col('Exclusive Shelf') >= 0;
  const statusOf = v => { const s = fold(v).trim(); return { 'read': 'read', 'currently-reading': 'reading', 'to-read': 'toread', 'letto': 'read', 'in lettura': 'reading',
    'da leggere': 'toread', 'desiderato': 'wish', 'desiderati': 'wish', toread: 'toread', reading: 'reading', wish: 'wish' }[s] || 'toread'; };
  const unq = v => String(v ?? '').replace(/^="?|"$/g, '').trim();          // Goodreads scrive ="9788804668237"
  const gdate = v => date10(unq(v).replace(/\//g, '-'));
  const c = goodreads ? {
    title: col('Title'), author: col('Author'), more: col('Additional Authors'), isbn13: col('ISBN13'), isbn: col('ISBN'), rating: col('My Rating'),
    publisher: col('Publisher'), pages: col('Number of Pages'), year: col('Year Published'), year0: col('Original Publication Year'), finished: col('Date Read'),
    added: col('Date Added'), shelves: col('Bookshelves'), status: col('Exclusive Shelf'), review: col('My Review'), notes: col('Private Notes')
  } : Object.fromEntries(CSV_COLS.map(([k, label]) => [k, col(label, k)]));
  if (c.title < 0) throw new Error('manca la colonna del titolo');
  const g = (r, i) => i >= 0 ? (r[i] ?? '').trim() : '';
  return rows.slice(1).map(r => {
    if (goodreads) {
      let title = g(r, c.title), series = '', seriesNo = '';
      const m = title.match(/^(.*?)\s*\(([^()]+?),?\s*#([\d.]+)\)\s*$/); if (m) [, title, series, seriesNo] = m;
      const st = statusOf(g(r, c.status));
      const notes = [g(r, c.review), g(r, c.notes)].filter(Boolean).join('\n\n');
      return clean({ title, series, seriesNo, authors: [g(r, c.author), ...list(g(r, c.more))].filter(Boolean), isbn: unq(g(r, c.isbn13)) || unq(g(r, c.isbn)),
        rating: g(r, c.rating), publisher: g(r, c.publisher), pages: g(r, c.pages), year: g(r, c.year) || g(r, c.year0), status: st,
        finished: st === 'read' ? gdate(g(r, c.finished)) : '', added: gdate(g(r, c.added)) ? new Date(gdate(g(r, c.added))).toISOString() : '',
        tags: list(g(r, c.shelves)).filter(s => !['read', 'currently-reading', 'to-read'].includes(s)), notes });
    }
    const o = {}; for (const [k] of CSV_COLS) if (c[k] >= 0) o[k] = g(r, c[k]);
    if (o.status !== undefined) o.status = statusOf(o.status);
    if (o.added) o.added = date10(o.added) ? new Date(date10(o.added)).toISOString() : '';
    return clean(o);
  }).filter(b => b && b.title !== 'Senza titolo');
}

if (typeof module !== 'undefined') module.exports = { STATUS, uid, today, localDay, list, esc, fold, digits, isbn13, isIsbn, isbnKey, isbnInText, normLang, langName, hdCover,
  clean, cleanAll, mergeLists, restoreLists, isBackup, purgeFields, parseCSV, toCSV, fromCSV, CSV_COLS };
