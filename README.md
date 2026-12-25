# StreamFlix Tracker — GitHub Pages Edition

Versione web statica pronta per **GitHub Pages** con:

- **Catalogo & Ricerca TMDB** (film, serie TV, tendenze, filtri genere/anno, saghe in ordine cronologico, cast e registi cliccabili).
- **Player integrato** con scelta fonte **Automatica** (`VixSrc`, `VidLink Pro`, `VidSrc.to`, `VidSrc.me`, `2Embed`, `MultiEmbed`), ripresa dal minuto esatto, controlli rapidi (`⏱`, `+`, `✓`, `i`, `↻`) e navigazione episodi **← Ep. prec. / Ep. succ. →**.
- **Continua a riprodurre**, **Già visti**, **Da vedere**, voti personali (1–10), like/dislike, note e persone seguite.
- **Cloud Sync (GitHub Gist privato)** con auto-discovery del Gist esistente, compatibile con StreamFlix Desktop.

## Come pubblicarlo su GitHub Pages

1. Crea un nuovo repository su [GitHub](https://github.com/new) (es. `streamflix-tracker`).
2. Carica **tutti i file e la cartella `js/`** presenti in questa directory nella root del repository (incluso il file vuoto `.nojekyll`).
3. Vai in **Settings → Pages** del repository.
4. Sotto **Build and deployment → Source**, scegli **Deploy from a branch**.
5. Seleziona il branch `main` (o `master`) e la cartella **`/ (root)`**, poi clicca **Save**.
6. Dopo 1–2 minuti il sito sarà online su:
   `https://<tuo-username>.github.io/<nome-repo>/`

## Configurare il Cloud Sync

1. Apri l'app pubblicata su GitHub Pages.
2. Clicca sull'icona **⚙ Impostazioni**.
3. Inserisci il tuo **GitHub Personal Access Token** (permesso `gist`).
4. Lascia vuoto **Gist ID** per agganciare automaticamente il tuo Gist `streamflix-sync.json` esistente (oppure inserisci l'ID manualmente).
5. Premi **Scarica e unisci** o **Sincronizza ora** (e attiva **Auto-sync** se desideri il salvataggio automatico).
   - *Nota sicurezza:* il token viene salvato **solo** nel `localStorage` del tuo browser, mai nel codice sorgente.
