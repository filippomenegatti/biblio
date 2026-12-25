# Biblio

Catalogo personale della libreria, PWA statica (nessun server, nessuna build).

- Ricerca per titolo, autore o ISBN (Google Books + Open Library) con scelta dell'edizione; "Completa da ISBN" riempie i campi vuoti
- Scansione codice a barre (singola o multipla) e foto della copertina (codice a barre, poi OCR con Tesseract.js)
- **Ce l'ho già?**: scansione che dice se un libro è già in libreria o nei desiderati, senza aggiungerlo
- Scaffali, tag, serie, stato (da leggere / in lettura / letto / desiderato), voto, note, prestiti (a chi e da quando)
- Filtri, ricerca che ignora gli accenti, ordinamenti, vista a griglia o a scaffale, modifica in blocco
- Cestino con ripristino e "Annulla" dopo l'eliminazione
- Riepilogo con letture dell'anno, prestiti, autori, scaffali e lingue
- Dati nel browser; sincronizzazione opzionale su un Gist segreto di GitHub (non elencato, ma leggibile da chi ne ha l'indirizzo); backup JSON (all'importazione scegli se ripristinarlo o unirlo ai dati attuali), export CSV, import da CSV o da Goodreads; promemoria di backup

Struttura: `core.js` contiene la logica senza interfaccia (ISBN, normalizzazione, unione dei dati, CSV), `app.js` l'interfaccia.

Per provarla in locale: `python3 -m http.server` e apri http://localhost:8000
Test della logica: `node --test`

## Licenza
[MIT](LICENSE)
