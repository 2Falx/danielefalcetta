# CLAUDE.md

Sito personale di Daniele Falcetta (AI Engineer in Accenture, PhD in deep learning per imaging medico).
Pubblicato su GitHub Pages: https://2falx.github.io/danielefalcetta/ (EN alla radice, IT sotto `/it/`).

## Stack e comandi

- **Astro 7**, output statico, zero framework UI. TypeScript strict. Node ≥ 22.23 (in uso: 24).
- Font self-hosted via `@fontsource-variable` (Source Serif 4 + Source Sans 3, le stesse famiglie del CV in LaTeX).
- Python solo per i controlli: venv gestito con **uv** in `.venv/` (Playwright + axe + Pillow + rembg).

```bash
npm install                 # dipendenze sito
npm run dev                 # http://localhost:4321/danielefalcetta/  (hot reload)
npm run build               # build statica in dist/
npm run preview             # serve dist/ su :4321 per verificare la build reale
uv venv .venv --python 3.12 && uv pip install --python .venv playwright axe-playwright-python pillow "rembg[cpu]"
.venv/Scripts/python -m playwright install chromium
.venv/Scripts/python scripts/check_site.py        # verifica (vedi sotto); richiede dev o preview attivo
.venv/Scripts/python scripts/check_site.py --motion --no-shots   # stessa verifica con le animazioni attive
.venv/Scripts/python scripts/make_og_image.py     # rigenera public/og-image.png
.venv/Scripts/python scripts/make_talk_covers.py  # copertine dei talk da Google Slides (solo in sviluppo, poi commit)
node --test scripts/scholar-fetch.test.mjs scripts/scholar-format.test.mjs scripts/odometer.test.mjs   # test del lettore di Scholar, della frase e del contatore (anche in CI)
node scripts/scholar-fetch.mjs --dry-run          # legge davvero il profilo Scholar e mostra il risultato, senza scrivere
```

Rete aziendale: il proxy fa ispezione SSL, Python/requests può fallire con `CERTIFICATE_VERIFY_FAILED`.
Non disattivare la verifica SSL: scarica i file con `curl` (usa l'archivio certificati di Windows).

## Struttura

- `src/data/*.ts` – **tutti i contenuti**, bilingui (`{ en, it }`). Qui si modificano testi, pubblicazioni, talk, esperienze.
  - `profile.ts` identità, link, intro, "di cosa mi occupo oggi", competenze (con il logo dello strumento, se c'è)
  - `research.ts` progetti (con figure) e pubblicazioni
  - `career.ts` il "vaso" dell'Esperienza (tappe di lavoro e formazione, rami per i periodi paralleli) e i riconoscimenti
  - `talks.ts` interventi (slug, ID dei deck Google Slides; il gruppo "seminari" raccoglie più deck)
  - `scholar.json` le citazioni su Google Scholar con la data di lettura (`fetchedAt`): il file committato è la base; in CI
    `scripts/scholar-fetch.mjs` lo riscrive solo nel runner. `scholar.ts` lo valida e formatta numero e data.
- `src/i18n/ui.ts` – stringhe dell'interfaccia, helper `t()`, `pick()`, `route()`, `asset()`, `enIfSame()` (mette `lang="en"` sui titoli rimasti in inglese nelle pagine IT).
- `src/views/*.astro` – una vista per pagina, parametrizzata da `lang`. `src/pages/` e `src/pages/it/` sono solo wrapper.
- `src/components/`
  - `Header`, `Footer` (il footer ha anche i link alle pagine, compreso Interventi)
  - `EmbeddingHero` – la scena 3D della home ("recupero in uno spazio di embedding")
  - `WillisGraph` – il Circolo di Willis come grafo 3D (home, blocco "Dal dottorato", e testata di Ricerca; una volta per pagina)
  - `ScenePause` – pulsante pausa/play delle scene che si ripetono
  - `VesselStop` – una tappa del vaso dell'Esperienza (ricorsiva per i rami)
  - `TalkRail` – card dei talk con copertina (griglia in Interventi, fila scorrevole in Ricerca)
  - `DeckDialog` – anteprima locale delle slide (Interventi e Ricerca): su desktop si apre col clic sulla card; Google si
    carica solo dopo "Carica le slide da Google"
  - `CitationCount` – la frase con le citazioni su Google Scholar nella testata di Ricerca (cifre che scorrono, solo CSS)
  - `Logo` (organizzazioni), `TechLogo` (framework e strumenti), `Icon`
- `src/lib/` – `willis.ts` (geometria del Circolo di Willis), `embedding.ts` (dati sintetici, grafo k-NN, ricerca e proiezione della scena; condivisi server/client), `scene-pause.ts` (logica del pulsante di pausa), `odometer.ts` (strisce del contatore delle citazioni), `scholar-format.ts` (numero e data della frase sulle citazioni; "all’1", "all’8", "all’11", altrimenti "al").
- `src/pages/scholar.json.ts` – pubblica `/scholar.json` (il valore usato dalla build), che la build successiva rilegge come
  ultimo valore buono. Nessuna pagina lo richiede; fuori dalla sitemap.
- `src/scripts/reveal.ts` – rivelazioni a tempo (`data-reveal`), caricato una volta dal layout.
- `src/scripts/inline/` – i due script classici in `<head>` (tema prima del primo frame, transizioni tra pagine): Base.astro
  li inserisce così come sono e `astro.config.mjs` ne calcola l'hash per la CSP.
- `src/styles/global.css` – token di design e stili base. Vedi `DESIGN.md`.
- `src/assets/` – immagini ottimizzate da Astro: ritratto, figure dei paper, `logos/` (organizzazioni) e `logos/tech/` (strumenti, metadati in `simple-icons.json`), `talks/` (copertine dei talk, generate da `make_talk_covers.py` e committate). `public/` – file serviti così come sono (CV, favicon, og-image).
- `scripts/` – `check_site.py` (verifica nel browser; `--motion` per le animazioni attive; controlla anche i target tattili su mobile e il contatore delle citazioni, anche senza JavaScript), `make_og_image.py`, `make_talk_covers.py` (solo in sviluppo, mai in CI), `scholar-fetch.mjs` (citazioni da Google Scholar, in CI; test in `scholar-fetch.test.mjs` con le fixture scritte a mano in `fixtures/`).

## Regole sui contenuti (obbligatorie)

1. **Non inventare nulla.** Ogni affermazione deve venire da una fonte: CV (`Daniele_Falcetta_AI_Engineer_CV.tex` in `OneDrive - Accenture/Documents/PROGETTI/2026-09/ATS/SOURCE/`; le versioni successive sono in `2026-11/` e `2026-12/`, ognuna con `ATS/SOURCE` e `ATS/PDF`), il report sul profilo LinkedIn (`PROGETTI/REFERENCE/`), i paper pubblicati, o l'utente. Se manca un dato, chiedi o lascia fuori; non riempire con testo plausibile.
   Unica fonte automatica: il numero di citazioni in Ricerca viene dal profilo pubblico di Google Scholar, letto in CI, e
   compare sempre con la data della lettura ("as of" / "al"), mai la data della build. Solo lì: mai nella meta description,
   nell'og-image, nel JSON-LD, nel CV o in altre pagine (non si aggiornerebbe). Usa la colonna "All", non "Since 20xx".
2. **Niente promesse non dimostrabili.** Vietati superlativi e numeri senza fonte ("SOTA", "top 1%", "drasticamente", "tra i migliori al mondo"). Una percentuale entra solo se è nel CV o in un paper, e va segnalata all'utente da verificare.
3. **Riservatezza Accenture.** Non pubblicare nomi di clienti, nomi interni di progetti/repository, endpoint, metriche su dati interni. Usa solo le formulazioni generiche già nel CV (es. "vehicle damage estimation", "enterprise application search"). I file in `PROGETTI/REFERENCE/PROJECT_DOCS/` (`CLAUDE_*.md`) e `PROGETTI/REFERENCE/PROJECT_NOTES/` sono documentazione interna di progetti cliente: **non usarli come fonte per il sito**.
4. **Bilingue sempre.** Ogni testo nuovo va in `en` e `it`, con lo stesso significato (niente "con lode" se l'inglese non dice "with honours").
5. **Niente emoji** nei contenuti e nell'interfaccia. Icone solo come SVG disegnati.
6. Il proprio nome negli autori delle pubblicazioni viene evidenziato automaticamente (`D. Falcetta`).
7. **Posizionamento solo aziendale.** Il sito presenta un AI engineer / consulente in azienda; il dottorato e la ricerca sono
   retroterra passato, compatto. Niente segnali di disponibilità per posizioni accademiche, collaborazioni di ricerca o
   consulenze. Navigazione principale: Home · Esperienza · Ricerca; Interventi resta online ma si raggiunge da Ricerca e dal footer.
8. **Loghi degli strumenti solo se nel CV.** Nelle competenze e nei chip compaiono solo strumenti presenti nel CV
   (`Daniele_Falcetta_AI_Engineer_CV.tex` o `General.tex`, in `PROGETTI/2026-09/ATS/SOURCE/`). OpenCV, MONAI, VTK, nibabel, SimpleITK non ci sono: restano fuori.
9. Le cifre del lavoro di ricerca seguono il paper, non il CV: per l'active learning one-shot "si avvicina alle prestazioni
   del modello completamente supervisionato usando solo il 30% delle etichette" (MICCAI 2025, paper 2457); non "70%".

## Regole privacy e legali (obbligatorie)

Lo stato attuale, garantito dal codice e dichiarato in `src/views/Privacy.astro`: **nessun cookie, nessuna statistica, nessun modulo, nessuna risorsa di terze parti al caricamento.**

- Non aggiungere analytics, pixel, widget, font o script da CDN senza: (a) valutare se serve il consenso (banner), (b) aggiornare l'informativa in EN e IT, (c) dirlo esplicitamente all'utente.
- Contenuti esterni (Google Slides, video, mappe) solo **click-to-load**, con avviso prima del click. Mai iframe che si caricano da soli.
- La **CSP** (`security.csp` in `astro.config.mjs`, emessa come `<meta>`) fa bloccare al browser ogni richiesta verso altri
  server; l'unica eccezione è `frame-src https://docs.google.com` per le slide. Esiste solo nella build: per verificarla
  `npm run build && npm run preview` e poi `check_site.py` (un errore CSP compare come errore di console).
- Prefetch delle pagine del sito (speculation rules in `Base.astro`): solo stessa origine, solo pagine, mai prerender;
  dichiarato nell'informativa.
- Nessun modulo di contatto: si usa `mailto:`. Se un giorno serve un modulo: solo i campi necessari, informativa accanto al pulsante, nessuna casella pre-spuntata.
- Niente numero di telefono né indirizzo sul sito (minimizzazione).
- Immagini: rimuovi i metadati EXIF/GPS prima di pubblicarle (la pipeline di Astro li toglie dalle immagini in `src/assets/`; i file in `public/` vanno puliti a mano).
- L'utente è una persona fisica senza Partita IVA né iscrizione ad albi: **non** aggiungere P.IVA, REA, albo o "note legali" aziendali. Se cambia (es. apre P.IVA per consulenze), va aggiornato il footer e rifatto il controllo pre-pubblicazione.
- Prima di ogni pubblicazione: skill `prepublish-check`.

## Accessibilità e responsive (obbligatorie)

- Obiettivo **WCAG 2.2 AA**: contrasto ≥ 4.5:1 (testo) e ≥ 3:1 (testo grande/UI), focus visibile, tutto usabile da tastiera, `alt` che descrive cosa mostra davvero l'immagine (guardala prima di scriverlo), link e bottoni con testo chiaro, `lang` corretto, `prefers-reduced-motion` rispettato.
- Ogni modifica va verificata su **desktop (1440×900) e smartphone (390×844)**, in tema chiaro e scuro: `scripts/check_site.py` fa screenshot, axe, overflow orizzontale, errori console e richieste a terze parti. Deve finire con 0 problemi.
- Target tattili ≥ 44px su mobile (anche i link negli elenchi; `check_site.py` lo controlla).
- Ogni animazione che si ripete per più di 5 secondi ha un **pulsante di pausa** (`ScenePause`, WCAG 2.2.2); con
  `prefers-reduced-motion` la scena è ferma e il pulsante non compare. Senza JavaScript nessun contenuto resta nascosto
  e la navigazione funziona anche su mobile.

## Supporto dei browser (Baseline)

- Obiettivo: Baseline *Widely available*. *Newly available* e *Limited* solo come miglioramento progressivo: senza di esse la pagina funziona e si legge; se il JavaScript ne dipende, feature detection.
- Niente polyfill o fallback oltre circa 20 righe, niente nuove dipendenze, niente CDN.
- Contenuti e navigazione funzionano negli ultimi Safari e Firefox e senza JavaScript.
- Mai RUM, beacon o analytics, anche se una guida lo consiglia: valgono le regole privacy.
- GitHub Pages non permette header HTTP: equivalenti `<meta>` solo dove la specifica li ammette (CSP sì, `frame-ancestors` no).

## Design

Leggi `DESIGN.md` prima di toccare la UI. In breve: "tavola anatomica" (bianco freddo, inchiostro blu venoso, rosso
arterioso come unico accento). In home l'elemento forte è la scena 3D dello spazio di embedding (blu il corpus, rosso il
recupero); il Circolo di Willis è il retroterra di ricerca. Movimento sì, ma con regole: solo `transform`/`opacity` per il
movimento continuo, rAF solo quando visibile, pausa sui loop, fotogramma statico con `reduced-motion`. Il resto è sobrio:
liste e figure con didascalia, l'unica griglia di card è quella delle copertine in Interventi, niente eyebrow, niente
contatori, niente gradienti decorativi, niente loghi a muro.

## Skill e MCP disponibili

Skill di progetto (scritte per questo sito):
- `prepublish-check` – controllo privacy/cookie/accessibilità/contenuti/diritti prima di pubblicare.
- `site-content` – aggiornare contenuti da CV/LinkedIn (esperienze, pubblicazioni, talk).
- `scholar-sync` – aggiungere le pubblicazioni nuove dal profilo Google Scholar, verificate alla fonte
  (`scripts/scholar_diff.py` trova quelle mancanti; `scripts/scholar_ignore.json` elenca i duplicati gestiti).
- `modern-web-guidance` – copia fissata (Apache-2.0) delle guide «Modern Web Guidance» di Google Chrome: si leggono i file in `guides/`, mai la CLI `npx`. Le regole di questo file hanno la precedenza.

Nessuna skill di terze parti installata nel repo (le 18 installate all'inizio sono state rimosse il 2026-11-28
perché quasi mai usate). Se ne serve una, valuta prima se basta `modern-web-guidance`; le regole di questo file
hanno comunque la precedenza.

MCP in `.mcp.json`: `playwright` (navigare e testare il sito) e `chrome-devtools` (performance, rete, Lighthouse).

## Deploy

- Push su `main` → GitHub Actions (`.github/workflows/deploy.yml`) builda e pubblica.
- Lo stesso workflow parte anche il lunedì, il mercoledì e il sabato alle 05:17 UTC (`schedule`) per aggiornare le citazioni senza commit né push:
  prima i test (`node --test`), poi `scripts/scholar-fetch.mjs`, poi la build. Lo script controlla `robots.txt` (longest
  match, RFC 9309) prima di ogni richiesta, usa un User-Agent onesto, non riprova, e su captcha, 429 o 5xx si ferma. Se la
  lettura non va, usa l'ultimo valore buono: `/scholar.json` del sito pubblicato, poi `src/data/scholar.json` committato
  (vince il più recente). Sui push non contatta Scholar se l'ultimo valore ha meno di 6 giorni.
- GitHub avvia le esecuzioni programmate anche con molte ore di ritardo (a dicembre 2026 tra 11 e 13 ore): è normale.
  Scholar a volte risponde ai server di GitHub con un 403 o un captcha: la build tiene l'ultimo valore con la sua data e
  lascia un `::warning::`. Di solito il blocco passa da solo e la lettura successiva arriva entro 2-3 giorni, quindi un
  fallimento isolato non richiede interventi; se il blocco dura, dopo 30 giorni scatta l'allarme (punto sotto).
- Calo delle citazioni oltre il 10% (per esempio Scholar unisce i doppioni di TopCoW): resta il valore pubblicato. Le
  esecuzioni programmate e manuali falliscono con un `::error::` (GitHub manda l'email); per pubblicare il valore nuovo:
  Actions → "Deploy to GitHub Pages" → "Run workflow", spuntando "Accept a big change in the Google Scholar count"
  (l'input `accept_drop`). Lo stesso per un salto oltre 3× + 100 (prima controlla il profilo su Scholar).
  I push non falliscono mai per Scholar. Le esecuzioni programmate falliscono anche se il valore in uso ha più di 30 giorni.
- Regola dei 60 giorni: GitHub disattiva i workflow programmati nei repo pubblici dopo 60 giorni senza attività. Il job
  `keepalive` (solo `actions: write`, solo sulle esecuzioni programmate) richiama l'API "enable" sul workflow; GitHub non
  documenta se questo azzera il conteggio. Se il workflow risulta disattivato: Actions → "Enable workflow". Intanto il sito
  mostra l'ultimo numero con la sua data, quindi resta vero. Se in Actions non compare nessuna esecuzione programmata
  per più di una settimana, controlla che il workflow sia attivo: senza esecuzioni programmate anche l'allarme dei 30
  giorni resta muto.
- Permessi del token per job (minimo indispensabile): build `contents: read`; deploy `pages: write`, `id-token: write`;
  keepalive `actions: write`. Nessun job scrive nel repository.
- In GitHub → Settings → Pages, la sorgente deve essere **"GitHub Actions"** (non "Deploy from a branch").
- Non fare commit o push senza che l'utente lo chieda.
