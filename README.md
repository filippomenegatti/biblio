# Biblio

Catalogo personale della libreria, PWA statica (nessun server, nessuna build).

- Ricerca per titolo, autore o ISBN (Google Books + Open Library) con scelta dell'edizione
- Scansione codice a barre da fotocamera e foto della copertina (codice a barre, poi OCR con Tesseract.js)
- Scaffali, tag, stato (da leggere / in lettura / letto), voto, note, filtri e ordinamenti
- Dati nel browser; sincronizzazione opzionale su un Gist privato GitHub; export/import JSON

Per provarla in locale: `python3 -m http.server` e apri http://localhost:8000
