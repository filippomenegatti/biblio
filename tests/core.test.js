// Test della logica senza interfaccia: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const c = require('../core.js');

test('ISBN: cifra di controllo e conversione a ISBN-13', () => {
  assert.equal(c.isbn13('88-04-66823-7'), '9788804668237');
  assert.equal(c.isbn13('9788804668237'), '9788804668237');
  assert.equal(c.isbn13('0-306-40615-2'), '9780306406157');
  assert.equal(c.isbn13('080442957X'), '9780804429573');
  assert.equal(c.isbn13('9788804668238'), '', 'cifra di controllo sbagliata');
  assert.equal(c.isbn13('978880466823X'), '', 'la X vale solo per ISBN-10');
  assert.equal(c.isbnKey('8804668237'), c.isbnKey('978-88-04-66823-7'));
});

test('ISBN nel testo letto con OCR', () => {
  assert.equal(c.isbnInText('€ 12,00 ISBN 978-88-04-66823-7 Stampato'), '9788804668237');
  assert.equal(c.isbnInText('ISBN 0-306-40615-2'), '9780306406157');
  assert.equal(c.isbnInText('Codice 9788804668238 errato'), '');
});

test('clean: dati non validi resi innocui', () => {
  const b = c.clean({ id: 7, title: '  ', rating: 9, status: 'boh', lang: 'ita', authors: 'A, B', isbn: '8804668237', year: 'x', loading: true });
  assert.equal(b.id, '7');
  assert.equal(b.title, 'Senza titolo');
  assert.equal(b.rating, 5);
  assert.equal(b.status, 'toread');
  assert.equal(b.lang, 'it');
  assert.deepEqual(b.authors, ['A', 'B']);
  assert.equal(b.isbn, '9788804668237');
  assert.equal(b.year, '');
  assert.ok(!('loading' in b));
  assert.equal(c.clean({ rating: -3 }).rating, 0);
  assert.ok(c.clean({}).id, 'senza id ne riceve uno');
  assert.equal(c.clean('x'), null);
  assert.throws(() => c.cleanAll({ a: 1 }));
});

test('unione: vince la versione più recente, si contano le modifiche', () => {
  const local = c.cleanAll([{ id: 'a', title: 'A', updated: '2026-01-02' }, { id: 'b', title: 'B', updated: '2026-01-01' }]);
  const r = c.mergeLists(local, [{ id: 'a', title: 'A vecchio', updated: '2026-01-01' }, { id: 'b', title: 'B nuovo', updated: '2026-01-03' }, { id: 'c', title: 'C' }]);
  const t = Object.fromEntries(r.books.map(b => [b.id, b.title]));
  assert.deepEqual(t, { a: 'A', b: 'B nuovo', c: 'C' });
  assert.equal(r.changed, 2);
  const p = c.purgeFields({ id: 'x', title: 'Segreto', notes: 'n' }, '2026-02-01');
  assert.deepEqual([p.deleted, p.purged, p.title, p.notes], [true, true, '', undefined]);
});

test('CSV: esporta e reimporta i dati di Biblio', () => {
  const books = c.cleanAll([{ id: 'a', title: 'Il nome; della "rosa"', authors: ['Umberto Eco'], isbn: '9788845292613', status: 'read', rating: 5,
    finished: '2024-03-01', shelves: ['Soggiorno', 'Romanzi'], series: 'S', seriesNo: 2, loanTo: 'Anna', notes: 'riga 1\nriga 2' }]);
  const csv = c.toCSV(books);
  assert.ok(csv.startsWith('\uFEFFTitolo;Autori;'));
  const [b] = c.fromCSV(csv);
  assert.equal(b.title, 'Il nome; della "rosa"');
  assert.deepEqual(b.authors, ['Umberto Eco']);
  assert.deepEqual([b.status, b.rating, b.finished, b.seriesNo, b.loanTo, b.notes, b.id], ['read', 5, '2024-03-01', 2, 'Anna', 'riga 1\nriga 2', 'a']);
  assert.deepEqual(b.shelves, ['Soggiorno', 'Romanzi']);
});

test('CSV: esportazione di Goodreads', () => {
  const gr = 'Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies\n' +
    '1,"The Way of Kings (The Stormlight Archive, #1)",Brandon Sanderson,"Sanderson, Brandon",,"=""0765326353""","=""9780765326355""",5,4.6,Tor,Hardcover,1007,2010,2010,2023/05/14,2023/01/02,"fantasy, to-read",,read,Grande,,,1,0\n' +
    '2,Senza ISBN,Autore X,,"Co Autore",="",="",0,3,,,,,,,2024/02/03,,,to-read,,,,0,0\n';
  const [a, b] = c.fromCSV(gr);
  assert.deepEqual([a.title, a.series, a.seriesNo, a.isbn, a.status, a.rating, a.finished, a.pages, a.year], ['The Way of Kings', 'The Stormlight Archive', 1, '9780765326355', 'read', 5, '2023-05-14', 1007, 2010]);
  assert.deepEqual(a.tags, ['fantasy']);
  assert.equal(a.notes, 'Grande');
  assert.deepEqual([b.title, b.isbn, b.status, b.finished], ['Senza ISBN', '', 'toread', '']);
  assert.deepEqual(b.authors, ['Autore X', 'Co Autore']);
});

test('copertine più grandi e lingue', () => {
  assert.equal(c.hdCover('https://covers.openlibrary.org/b/id/1-M.jpg'), 'https://covers.openlibrary.org/b/id/1-L.jpg');
  assert.match(c.hdCover('https://books.google.com/books/content?id=x&img=1&zoom=1'), /fife=w400-h600$/);
  assert.equal(c.hdCover('https://example.com/a.jpg'), 'https://example.com/a.jpg');
  assert.equal(c.normLang('ITA'), 'it');
  assert.equal(c.langName('it'), 'Italiano');
  assert.equal(c.fold('Perché Città'), 'perche citta');
});

test('ripristino: la libreria torna come nel backup e regge alla sincronizzazione', () => {
  const backup = [{ id: 'a', title: 'A', notes: 'preziose', updated: '2026-01-01' }, { id: 'p', title: 'P', updated: '2026-01-01' }, { id: 'u', title: 'Uguale', updated: '2026-01-01' }];
  const later = c.cleanAll([{ id: 'a', title: 'A', notes: '', updated: '2026-02-01' }, c.purgeFields({ id: 'p' }, '2026-02-01'), { id: 'u', title: 'Uguale', updated: '2026-02-01' }, { id: 'n', title: 'Nuovo', updated: '2026-02-01' }]);
  const now = '2026-03-01T10:00:00.000Z', r = c.restoreLists(later, backup, now);
  assert.deepEqual([r.restored, r.trashed], [2, 1]);
  // l'altro dispositivo ha ancora le versioni successive al backup: non devono vincere
  const t = Object.fromEntries(c.mergeLists(r.books, later).books.map(b => [b.id, b]));
  assert.equal(t.a.notes, 'preziose');
  assert.deepEqual([t.p.title, t.p.deleted, t.p.purged], ['P', false, undefined], 'torna anche un libro eliminato definitivamente');
  assert.deepEqual([t.n.deleted, t.n.title], [true, 'Nuovo'], 'aggiunto dopo: nel cestino, non perso');
  assert.equal(t.u.updated, '2026-02-01', 'se è uguale non si tocca');
});

test('ripristino: il cestino svuotato per errore torna, anche se è l’unica differenza', () => {
  const live = { id: 'a', title: 'A', updated: '2026-01-01' }, trash = { id: 't', title: 'T', deleted: true, updated: '2026-01-01' };
  const r = c.restoreLists(c.cleanAll([live, c.purgeFields({ id: 't' }, '2026-02-01')]), [live, trash], '2026-03-01T10:00:00.000Z');
  assert.deepEqual([r.restored, r.trashed, r.changed], [0, 1, 1]);
  assert.deepEqual(r.books.map(b => [b.id, b.title, b.deleted, b.purged]), [['a', 'A', false, undefined], ['t', 'T', true, undefined]]);
  assert.equal(c.restoreLists(r.books, [live, trash]).changed, 0);
});

test('ripristino: solo con un backup completo', () => {
  assert.ok(c.isBackup([{ id: 'a', title: 'A' }, c.purgeFields({ id: 'b' })]));
  assert.ok(c.isBackup(JSON.parse(JSON.stringify(c.cleanAll([{ title: 'Senza id' }])))));
  for (const x of [[], [1, 2], [{ x: 1 }], [{ id: 'a', title: 'A' }, null], [{ id: 'a' }], { a: 1 }]) assert.ok(!c.isBackup(x), JSON.stringify(x));
});

test('ripristino: libri già eliminati nel backup e orologi avanti', () => {
  const live = c.cleanAll([{ id: 'a', title: 'A', updated: '2026-02-01' }, { id: 'b', title: 'B', updated: '2026-02-01' }, { id: 'f', title: 'Futuro', updated: '2030-01-01T00:00:00.000Z' }]);
  const r = c.restoreLists(live, [{ id: 'a', title: 'A', deleted: true }, c.purgeFields({ id: 'b' }, '2026-01-01'), { id: 'f', title: 'F' }], '2026-03-01T10:00:00.000Z');
  const t = Object.fromEntries(r.books.map(b => [b.id, b]));
  assert.deepEqual([r.restored, r.trashed], [1, 2]);
  assert.equal(t.a.deleted, true);
  assert.deepEqual([t.b.deleted, t.b.title], [true, 'B'], 'resta recuperabile dal cestino');
  assert.equal(t.f.updated, '2030-01-01T00:00:00.001Z');
});

test('giorno locale: tra mezzanotte e le due non risulta il giorno prima', () => {
  const tz = process.env.TZ, D = Date;
  try {
    process.env.TZ = 'Europe/Rome';
    for (const [utc, day] of [['2026-07-14T22:30:00.000Z', '2026-07-15'], ['2026-12-31T23:30:00.000Z', '2027-01-01'], ['2026-12-31T22:30:00.000Z', '2026-12-31']]) {
      global.Date = class extends D { constructor(...a) { super(...(a.length ? a : [utc])); } };
      assert.equal(c.today(), day);
      assert.equal(c.localDay(utc), day);
    }
    global.Date = D;
    process.env.TZ = 'America/New_York';
    assert.equal(c.localDay('2020-03-05T00:00:00.000Z'), '2020-03-05', 'data importata: resta il giorno scritto nel file');
    assert.equal(c.localDay('2020-03-05'), '2020-03-05');
    assert.equal(c.localDay(''), '');
    assert.equal(c.localDay(undefined), '');
  } finally { global.Date = D; if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});
