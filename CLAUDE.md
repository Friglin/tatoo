# Contesto per Claude

Rispondi in italiano. "Calco" è un'app per studi di tatuaggi: foto del cliente, disegno appoggiato sulla pelle
seguendo volume e centimetri reali, cover-up, studio stencil, stampa a misura. Come funziona è nel `README.md`.

## Dove vive
- **Artefatto** (privato, dell'utente): https://claude.ai/artifact/3PtQgsnKRTLZZQMwgVz81E
  Slug `13645262-7ef0-4ed2-a64d-177416a35a91`, capacità `downloads` e `sample` con immagini. Si aggiorna mandando solo i file cambiati
  (stessi percorsi del repo: `index.html`, `css/`, `js/`, `fonts/`, `samples/home.jpg`, `samples/braccio.jpg`, e da `vendor/` solo
  `body-model.wasm`, `pose-model.wasm`, `face-model.wasm` e i tre file `ort*`).
- **Sito** su GitHub Pages: https://friglin.github.io/calco/ (ramo `gh-pages`, si aggiorna con `sh tools/pubblica.sh`). È quello con Gemini
  collegato direttamente. Artefatto e sito hanno archivi separati. Niente zip. Il repo si chiamava `tatoo` fino al 28 dicembre 2026: il vecchio indirizzo del sito non risponde più. Cambiare ancora nome al repo cambia di nuovo l'indirizzo.

## Regole
- Questo repo è solo di Calco: niente altri progetti, neanche in rami separati.
- Nome e design: Calco, prima il computer e poi il telefono. L'identificativo interno `prova-tatuaggio` (archivio, backup, manifest) resta com'è: cambiarlo farebbe perdere i progetti salvati.
- Una funzione non si toglie per semplificare: si sposta dove si trova meglio.
- `vendor/` non è nel repo: si ricrea con `pip install onnx && sh tools/fetch_ai.sh`. Il modulo del corpo addestrato è `models/body-head.onnx`.
- Mai mettere nel repo o nell'app foto di clienti, screenshot dell'utente o foto usate per le prove.
- Mai chiavi nel codice o in chat: la chiave di Gemini si inserisce nell'app.
- Le correzioni alla rilevazione si misurano su foto diverse, non solo su quella che ha mostrato l'errore.
- Negli artefatti non esistono `alert`, `confirm`, `print` e chiamate ad altri siti: lì Gemini si usa con copia e incolla.
- Si lavora direttamente su `main`, senza pull request. **Dal 30 dicembre 2026 il sito lo usa un tatuatore vero:** le novita' vanno prima sull'artefatto, dove le prova l'utente, e sul sito di solito una volta a settimana, quando lo decide lui. Subito sul sito solo i problemi gravi. **Eccezione fino all'8 gennaio 2027 compreso** (deciso dall'utente il 2 gennaio): il sito si aggiorna insieme all'artefatto, senza chiedere, dopo le prove e dicendolo ogni volta. Dal 9 gennaio torna la regola qui sopra.
- Correzione urgente con `main` gia' avanti: si parte dal commit online (e' nel messaggio dell'ultimo commit di `gh-pages`), si porta li' solo la correzione e si pubblica quella.
- Prima di aggiornare: `npm test` e una prova nel browser, su schermo grande e da telefono.
- `v: 25` in `js/app.js` è la versione delle scansioni salvate: si alza ogni volta che cambia la rete o la lettura, così i progetti vecchi si rileggono.

## Stato e note
Stato, cose da fare, decisioni e misure dell'AI stanno nel repo privato `Friglin/Brain`, cartella `Calco/` (è l'Obsidian dell'utente). Leggi `CLAUDE.md` di quel repo, poi solo `Calco/Stato.md` e `Calco/Da fare.md`; a fine lavoro aggiornali. Se `Brain` non è nella sessione, collegalo o chiedi all'utente di aggiungerlo. Qui, che è pubblico, non si scrivono note private. Quando passare a una chat nuova e archiviare la vecchia lo decide Claude: regole nel `CLAUDE.md` di Brain, sezione "Chat nuove"; `.claude/hooks/cura.mjs` avvisa da solo quando serve una chat nuova, quando salvare il punto di ripresa e quando le note sono indietro rispetto al codice.
