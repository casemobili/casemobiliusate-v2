# Articoli automatici

Ogni lunedì e giovedì alle 07:13 UTC il workflow `weekly-article.yml` prova a pubblicare un articolo nuovo. Pubblica solo se il tema manca davvero al sito, se le fonti ufficiali lo sostengono e se la revisione passa. Altrimenti non esce nulla e resta il rapporto.

1. **Ricerche** (`keyword-research.mjs`): raccoglie dai suggerimenti di Google le ricerche vere e toglie quelle già coperte.
2. **Tema** (`generate-article.mjs`): confronta le ricerche con tutte le guide pubblicate e ne sceglie una a cui il sito non risponde, oppure nessuna.
3. **Fonti**: cerca online sui soli siti istituzionali ammessi, scarica ogni pagina, ne estrae i fatti e ritrova nel testo la frase che li sostiene. I fatti di `fatti-verificati.json` si riaprono online prima di usarli. Sotto i sei fatti verificati, o con meno di due da fonti ufficiali, rinuncia.
4. **Scrittura**: solo con i fatti verificati, `regole-redazione.md` e `conoscenze-seo-geo.md`.
5. **Controlli automatici** (`lib/controlli.mjs`): ogni cifra deve stare nei fatti, ogni link esterno deve essere una fonte verificata, ogni link interno deve esistere. Fermano anche nomi di rivenditori, numeri di sentenza, esperienze raccontate, trattini lunghi.
6. **Revisione**: un revisore che non ha scritto il testo lo confronta con le fonti e propone correzioni puntuali. Bastano due letture se la seconda non trova errori gravi, altrimenti ce n'è una terza; poi o passa o si rinuncia.
7. **Costruzione del sito**, `check-identita.mjs` (blocca), commit e push: Cloudflare Pages aggiorna il sito, poi parte la richiesta di indicizzazione.

Il rapporto dell'ultima uscita è `last-article-report.json`: tema, fonti aperte, fatti scartati e perché, problemi trovati dal revisore, spesa.

## I file che guidano la scrittura

| File | Che cosa contiene | Chi lo usa |
|---|---|---|
| `regole-redazione.md` | voce, temi, struttura, regole sulle leggi, lingua, link | tema, scrittura, revisione |
| `conoscenze-seo-geo.md` | regole SEO e GEO con la fonte fra parentesi | scrittura |
| `fatti-verificati.json` | norme nazionali con la frase esatta e l'indirizzo della fonte | tema, scrittura, revisione |

Si aggiornano una volta a settimana con un'attività pianificata. Per ricontrollare online tutte le norme, senza usare Claude:

```bash
node scripts/auto-publish/verifica-fatti.mjs
```

«cambiato» vuol dire che la pagina si apre ma la frase non c'è più: la norma va riletta e la voce corretta. Finché non lo è, il generatore la ignora da solo.

## Pagina di statistiche mensile (`generate-stats.mjs`)

Una al mese, sul primo tema libero di `stats-themes.json`. Metodo dei linkable asset: titoli a domanda con la risposta subito, tabelle, immagine con i numeri, schema Dataset con licenza CC BY 4.0, link dagli articoli collegati.

1. **Ricerca**: la ricerca web trova 8-14 documenti di enti pubblici e federazioni (senza aprirli).
2. **Estrazione e verifica**: ogni documento si scarica e si legge da solo; un verificatore ostile, con il documento davanti, deve ritrovare la frase esatta di ogni numero e correggere la descrizione del dato (unità, totale, area, periodo).
3. **Scrittura**: solo con i dati verificati; niente calcoli, classifiche su elenchi incompleti, osservazioni o consigli.
4. **Controllo meccanico**: ogni numero del testo deve corrispondere a un dato verificato; link esterni solo agli URL esatti delle fonti di dominio ammesso.
5. **Revisione del significato**: due revisori con compiti diversi; le correzioni le applica lo script, dal secondo giro solo togliendo frasi.

Se mancano dati verificati o i controlli non passano, lo script esce con codice 3 senza scrivere nulla: quell'uscita diventa un articolo normale e la pagina di statistiche ci riprova all'uscita successiva. Rapporto di ogni tentativo in `last-stats-report.json`. Prova senza pubblicare: `DRY_RUN=1 node scripts/auto-publish/generate-stats.mjs` (scrive in `stats-dry-run/`).

## Setup iniziale (UNA TANTUM)

### 1. Aggiungi GitHub secret `ANTHROPIC_API_KEY`

1. Vai su https://github.com/casemobili/casemobiliusate-v2/settings/secrets/actions
2. Click "New repository secret"
3. Name: `ANTHROPIC_API_KEY`
4. Secret: la tua API key Anthropic (https://console.anthropic.com/settings/keys)
5. "Add secret"

### 2. Uscite a mano

Actions → Weekly auto-article generation → Run workflow, poi scegli:

- **prova**: scrive l'articolo e lo mostra nel riepilogo, senza pubblicarlo (usa credito API);
- **pubblica**: come l'uscita automatica;
- **verifica-fonti**: prova i controlli e riapre online le norme di `fatti-verificati.json` (gratis). Parte da sola a ogni push che cambia questi file.

## Esecuzione locale

```bash
export ANTHROPIC_API_KEY="..."
node scripts/auto-publish/keyword-research.mjs
DRY_RUN=1 node scripts/auto-publish/generate-article.mjs   # scrive in prove-articolo/
```

Per un tema deciso a mano, metti in `last-research.json` un solo elemento in `allCandidates`: `{"allCandidates":[{"kw":"la ricerca","score":100}]}`.

## Modello e costi

- Modello: `claude-opus-5-6` (variabile `ARTICLE_MODEL`, e `STATS_MODEL` per le statistiche). Richiede la conservazione dei dati per 30 giorni presso Anthropic. Se rifiuta una richiesta, l'API la passa da sola a un altro modello.
- Le richieste partono in differita (Message Batches API), a metà prezzo: la risposta di solito arriva entro un'ora, quindi un'uscita può durare qualche ora. Se una richiesta non arriva in un'ora si rifà subito a prezzo pieno. `DIFFERITA=0` le manda tutte subito.
- Spesa prevista: 0,60-1,20 $ per articolo, ricerche web comprese (stima). Quella vera è in `last-article-report.json`, voce `spesa`. Tetto di 2 $ per uscita (`TETTO_USD`): oltre, lo script si ferma e non pubblica.
- GitHub Actions: gratis, il repository è pubblico.

## Pausa

- **Fermare**: pagina del workflow, «...», «Disable workflow».
- **Cambiare i giorni**: riga `cron` in `weekly-article.yml`.

## Modifica articoli generati

Tutti gli articoli auto-generati finiscono in `src/content/articoli/<slug>.mdx`. Sono **modificabili da CMS Sveltia** all'admin/ → categoria "Articoli". Dal CMS si può:

- Editare titolo, body, FAQ, focus keyword, meta description
- Aggiungere coverImage personalizzata (override del default og-default.jpg)
- Linkare articoliCorrelati pertinenti

## Indicizzazione automatica (request-indexing.mjs)

Dopo ogni pubblicazione, il workflow notifica i motori di ricerca dell'URL nuovo (+ home).
Due canali:

### 1. IndexNow: attivo, nessun setup
Notifica Bing, Yandex, Seznam, Naver (e alcuni crawler AI). Funziona già.
- Chiave: `c8f7e87cf88cb237a0269d17d8a74d24`
- File di verifica: `public/c8f7e87cf88cb237a0269d17d8a74d24.txt` (servito su `https://www.casemobiliusate.com/<key>.txt`)
- NON cancellare quel file: IndexNow verifica la proprietà del dominio leggendolo.

### 2. Google Indexing API: opzionale, attivazione una-tantum
È il canale che conta per Google. Si attiva da solo appena esiste il secret `GOOGLE_INDEXING_SA_KEY`.
Setup (una volta sola, richiede Google Cloud + Search Console):

1. Google Cloud Console → crea un progetto → abilita "Indexing API".
2. Crea un **Service Account** → crea una **chiave JSON** → scaricala.
3. In Search Console (proprietà casemobiliusate.com) → Impostazioni → Utenti e autorizzazioni → aggiungi l'**email del service account** come **Proprietario**.
4. In GitHub → repo → Settings → Secrets and variables → Actions → New secret:
   - Nome: `GOOGLE_INDEXING_SA_KEY`
   - Valore: incolla l'intero contenuto del file JSON.
5. Fatto. Dal commit successivo ogni articolo nuovo viene sottoposto a Google automaticamente.

NB: l'Indexing API di Google è ufficialmente per JobPosting/BroadcastEvent ma è prassi diffusa per URL generici e accelera molto la scoperta. Se non attivi questo canale, Google scopre comunque gli articoli via sitemap (più lento).

### Esecuzione manuale (per sottomettere subito un URL già pubblicato)
```bash
node scripts/auto-publish/request-indexing.mjs   # usa last-research.json
```
