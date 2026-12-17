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
