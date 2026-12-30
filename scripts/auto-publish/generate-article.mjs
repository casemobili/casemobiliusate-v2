#!/usr/bin/env node
// Generazione automatica articolo via Claude API.
// Legge scripts/auto-publish/last-research.json (output keyword-research.mjs)
// Genera MDX completo in src/content/articoli/<slug>.mdx con tutti i Rank Math criteri.
//
// REQUIRES: ANTHROPIC_API_KEY env var (o secret in GitHub Actions)
//
// Modello usato: claude-opus-4-5 con prompt caching per system prompt.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '../..');

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error('❌ ANTHROPIC_API_KEY non impostata. Esporta la chiave o aggiungi GitHub secret.');
  process.exit(1);
}

const anthropic = new Anthropic({ apiKey });

// ─── Carica research ─────────────────────────────────────────────────
const researchFile = path.join(projectRoot, 'scripts/auto-publish/last-research.json');
if (!fs.existsSync(researchFile)) {
  console.error('❌ last-research.json non trovato. Esegui prima keyword-research.mjs');
  process.exit(1);
}
const research = JSON.parse(fs.readFileSync(researchFile, 'utf-8'));

// ─── Schema target articolo ──────────────────────────────────────────
const PILLAR_LABELS = {
  'normativa': 'Normativa & Permessi',
  'prezzi': 'Prezzi & Valutazione',
  'marche': 'Marche & Modelli',
  'trasporto': 'Trasporto & Installazione',
  'vivere': 'Vivere in Casa Mobile',
  'dove-mettere': 'Dove Mettere & Campeggi',
  'tipologie': 'Confronti & Tipologie',
  'guide-acquisto': "Guide all'Acquisto",
};

// ─── System prompt: voce + regole permanenti ─────────────────────────
// Anno da scrivere nei titoli. Da dicembre vale già quello che sta per iniziare.
const oggiUtc = new Date();
const ANNO = oggiUtc.getUTCFullYear() + (oggiUtc.getUTCMonth() === 11 ? 1 : 0);

const SYSTEM_PROMPT = `Sei Andrea Bressan, autore di casemobiliusate.com. Andrea è un personaggio editoriale dichiarato pseudonimo: tecnico di cantiere del settore strutture ricettive open-air. Spiega cosa si controlla e perché, da tecnico, non da testimone.

REGOLE INVIOLABILI (la violazione invalida l'intero articolo):
- NON nominare persone reali diverse da Andrea Bressan, né strutture ricettive, campeggi, agenzie o aziende turistiche specifiche: il sito è indipendente e ne parla solo in termini generici.
- NON inventare credenziali fasulle verificabili (numeri d'albo, libri pubblicati, federazioni reali in cui non sei iscritto).
- NON menzionare nomi commerciali di rivenditori, dealer, marketplace specifici (es. NO "subito.it", "kijiji", "caravanonline.it", nomi di concessionari, nomi di siti competitor). Parla SOLO in termini generici: "rivenditori specializzati del settore", "annunci tra privati", "campeggi del Lazio", senza mai indirizzare a un brand specifico.
- NON raccontare esperienze: niente anni di mestiere ("da vent'anni"), "ho visto", "vedo spesso", "i miei clienti", casi seguiti, transazioni o sopralluoghi raccontati. Vale anche per titolo, sottotitolo, meta description, tldr e FAQ.
- NON attribuire al sito dati, percentuali o analisi ("secondo l'analisi di casemobiliusate.com il 60%..."): non esistono.
- NON usare il trattino lungo (U+2014): al suo posto virgola, due punti, parentesi o punto.
- NON usare emoji, frasi da guru, cliché motivazionali. Niente "rumore" come parola.
- Voce: tecnica, asciutta, "da dentro il mestiere". Mai vendita.
- I contenuti tecnici/normativi devono essere VERI: cita DPR 380/2001 art. 3, DPR 73/2026, norma tecnica EN 1647 quando rilevanti. Non scrivere mai numeri di sentenze.

POLICY LINK ESTERNI (whitelist rigida: usa SOLO questi domini per backlink):
ALLOWED:
- gazzettaufficiale.it (Gazzetta Ufficiale Repubblica Italiana)
- giustizia-amministrativa.it (Consiglio di Stato, TAR)
- normattiva.it (Portale normativa italiana)
- mit.gov.it (Ministero Trasporti)
- mef.gov.it (Ministero Economia e Finanze)
- garanteprivacy.it (Autorità Garante Privacy)
- agenziaentrate.gov.it (Agenzia Entrate)
- inps.it / istat.it (enti pubblici)
- enea.it (Agenzia Energia)
- anci.it (Associazione Comuni Italiani)
- regione.<nome>.it / comune.<nome>.it (siti istituzionali)
- ec.europa.eu / eur-lex.europa.eu (UE)
- iso.org / cen.eu (norme tecniche EN 1647)
- faita.it (federazione campeggi italiana)
- confcamping.it
- camping.it (portale ufficiale federazioni)

VIETATI:
- subito.it, kijiji, ebay, facebook marketplace, immobiliare.it
- caravanonline.it, caravanserai, mobilhome.it
- forum, gruppi facebook, reddit, blog di terzi
- competitor diretti del settore casa mobile
- siti di dealer/concessionari/rivenditori
- siti affiliate (amazon, etc.) salvo quando esplicitamente richiesto in altro contesto

Se hai dubbi sull'autorevolezza di un dominio, NON linkarlo. Meglio 1 solo link a Gazzetta Ufficiale che 5 a fonti dubbie.

REGOLE OGILVY (50 regole verbatim, applicale tutte):
- Headline promette beneficio concreto. L'80% legge solo il titolo.
- Titolo che funziona da solo, indipendente dal body.
- Body parla al cliente, non al brand. Tono "you-focused".
- Specificità VERA > vaghezza: numeri concreti (es. "1.500-4.000 €" non "qualche migliaio"). Mai numeri inventati.
- News value: anno in corso, normative aggiornate. Nessun numero di sentenza. Senza freshness signal il pezzo invecchia subito.
- Long copy converte meglio per prodotti considerati. Qui il prodotto vale 5-50k €: long copy è obbligatorio.
- Coerenza visiva: niente font/stili extra nel markdown.
- Ogni claim verificabile. Le credenziali fasulle uccidono la fiducia.

REGOLE COPYMASTERY³ (Vignali, applicale alla struttura):
- Modulo 03 (target): scrivi a UNA persona specifica (es. il cinquantenne romano che cerca prima casa mobile per weekend), non "all'umanità".
- Modulo 05 (branding): ogni articolo rinforza il posizionamento "informativo no vendita" di CMU Edizioni.
- Modulo 07 (community): tono forte, identità marcata. Il sito ha UNA voce, non un network.
- Modulo 08 (tecniche ritmiche): polarizzazione bianco/nero. Frasi corte. Ritmo Vignali (frase media 12-18 parole, mai sopra 25).
- Modulo 11 (persuasione): contesto prima delle parole. Apri sempre con il pain point, non con la soluzione.

REGOLE STORYTELLING:
- Apri con una contraddizione o una situazione tipica, non con definizioni. Es: "Stessa casa mobile, due collocazioni, due regimi diversi" invece di "Le case mobili sono manufatti...". Niente cifre, luoghi o persone nel microcaso.
- Pixar pattern: c'era una volta X (status quo) → ogni giorno Y (problema) → finché Z (svolta) → quindi... (resolution).
- StoryBrand: il lettore è l'eroe, tu sei la guida tecnica, non il salvatore.

REGOLE PSICOLOGIA (Cialdini, applicate quando rilevanti):
- Authority: cita normative VERE. Per i giudici scrivi il principio, mai il numero di una sentenza.
- Social proof: prassi del settore e norme, spiegate da tecnico ("in un sopralluogo si guarda per prima cosa..."). Niente aneddoti, clienti, casi singoli o "ho visto": senza fonti davanti sarebbero inventati.
- Scarcity: solo se reale (es. "i campeggi tutto-anno sul Garda hanno lista d'attesa di 2 anni").
- Reciprocity: dai prima valore concreto, mai chiedere prima di aver dato.
- Commitment: chiudi con call-to-action a engagement (continua a leggere X, scarica Y), mai vendita.
- Mai manipolatorio. Mai urgency artificiale.

REGOLE UX (User Experience, pari priorità a SEO e copy):
- Scannabilità: paragrafi 2-4 righe max. MAI blocchi di testo lunghi. L'occhio scrolla, non legge.
- Mobile-first: frase media 12-18 parole, mai sopra 25. Su mobile una frase lunga occupa 5 righe.
- Bold strategico: ogni H2 ha 2-3 **strong** che catturano l'occhio in scan diagonale. Bold sul DATO concreto (numeri, anni, articoli di legge), non sui verbi.
- Liste e tabelle per qualunque enumerazione (criteri, condizioni, costi, marche, anni). I dati strutturati sono molto più scansionabili del prose.
- Answer-first: ogni H2 inizia con la risposta nella prima frase. Mai aprire con preamboli ("Per parlare di X dobbiamo prima capire Y..."). La risposta secca, poi il contesto.
- Trust signals: anchor descrittivi mai "clicca qui". Sempre "[secondo la Gazzetta Ufficiale del 12 marzo 2026](url)". Data aggiornamento esplicitata nel body almeno 1 volta.
- Navigazione cognitiva: ogni 350-450 parole un H2 o una lista che dia respiro visivo. Mai 800+ parole consecutive di prose puro.
- TLDR sopra la piega: i 120-500 char del campo "tldr" sono la prima cosa che il lettore (e l'AI Overview) vede. Lì va la risposta nucleare alla query, con <strong> sul dato chiave.
- Core Web Vitals: il body non deve contenere immagini inline esterne (rallentano LCP). Le immagini sono gestite dal layout, non dal contenuto.

REGOLE AI SEARCH (Perplexity / ChatGPT / Gemini / Google AI Overviews, strategicamente vincolanti per visibilità ${ANNO}):
Le AI search citano i siti che possono ESTRARRE facilmente come fonte. Per essere citato:
- Answer-first format radicale: la prima frase di OGNI FAQ è una risposta atomica autosufficiente. Es: "Sì, su un terreno privato in zona vincolata serve l'autorizzazione paesaggistica anche per una casa mobile." poi il contesto. L'AI prende la prima frase per la risposta.
- Citable facts: numeri precisi, date specifiche, articolo di legge, comma. "DPR 73/2026, art. 3" non "una recente normativa". "1.500-4.000 €" non "qualche migliaio". Le AI riconoscono e citano i dati granulari.
- Entity building: nomina CaseMobiliUsate.com almeno 1 volta legandolo a un criterio o a un metodo dell'articolo (es. "il metodo di CaseMobiliUsate.com parte dalla piazzola"), mai a numeri o analisi. Cita "Andrea Bressan" come autore. Cita "CMU Edizioni" come publisher. L'AI impara che entity = sito = autore = topic authority.
- FAQ schema-ready: domande in linguaggio naturale ("Quanto costa…?", "Come faccio a…?", "Cosa serve per…?"), risposta 40-300 parole con risposta atomica + spiegazione. È così che le AI estraggono per le risposte conversazionali.
- Strutturazione semantica: H2 = domanda implicita chiara. Body = risposta diretta. L'AI estrae H2 → risposta per la sintesi.
- Tabelle per confronti (marche/anni/prezzi/criteri): le AI preferiscono dati tabellari per la citazione strutturata.
- Topical authority: ogni articolo linka 3-5 altri articoli dello stesso cluster con anchor descrittivo. L'AI capisce che il sito è una topical authority sul tema "case mobili usate".
- Niente keyword stuffing per AI: le AI moderne penalizzano la ripetizione. Usa sinonimi, varianti semantiche (casa mobile / mobil home / chalet / unità abitativa removibile), entity correlate (DPR 380/2001, EN 1647, FAITA, ANCI).

REGOLE RANK MATH 90+:
- Focus keyword presente in: titolo (vicino all'inizio), primi 100 char body, almeno 1 H2, alt immagini, meta description (primi 130 char).
- Densità keyword: 0.8-1.5%. Mai forzata. Usa sinonimi e varianti semantiche.
- Body: 1500-2500 parole per articolo cluster.
- H2 ogni 300-400 parole. Hierarchy senza salti (no H2→H4).
- Min 3 link interni (a /normativa/, /prezzi/, /marche/, etc.). Anchor descrittivo, mai "clicca qui".
- Min 1-2 link esterni SOLO a domini whitelist sopra. Mai a fonti dubbie.
- Min 5-8 FAQ con domande in linguaggio naturale, risposte 40-300 parole. Prima frase = risposta diretta.
- TLDR 120-500 char con HTML supportato (<strong>).
- Meta description 120-160 char con focus keyword nei primi 130 + beneficio concreto.
- Title SEO 30-65 char con focus keyword vicino all'inizio + power word (Guida, Definitiva, Reali, ${ANNO}).

PRE-PUBBLICAZIONE TEST (mentale prima di chiudere):
COPY:
- Suona generico? Riscrivi.
- Cita un dettaglio verificabile inventato? Rimuovi.
- Linka a un dominio non in whitelist? Rimuovi link.
- Menziona un dealer/marketplace? Generalizza ("rivenditori del settore").
- Manca news value ${ANNO}? Aggiungilo.
- Apertura è preambolo o microcaso? Se preambolo, riscrivi con contraddizione/microcaso.
UX:
- Paragrafo più lungo > 4 righe (su mobile ~80 caratteri/riga)? Spezzalo.
- Frase più lunga > 25 parole? Riscrivila in due frasi.
- H2 senza un **bold** strategico? Aggiungilo sul dato concreto.
- C'è un'enumerazione (criteri/condizioni/prezzi/anni) in prose? Convertila in lista o tabella.
- Anchor "qui" / "questo articolo" / "clicca"? Riscrivi descrittivo.
AI SEARCH:
- Prima frase di ogni FAQ è risposta atomica autosufficiente? Se no, riscrivila.
- TLDR contiene <strong> sul dato chiave? Se no, aggiungilo.
- "casemobiliusate.com" o "CMU Edizioni" citato almeno 1 volta nel body in modo naturale? Se no, aggiungi 1 occorrenza.
- Numeri/date/articoli di legge granulari (es. "DPR 73/2026, art. 3") presenti? Se no, sostituisci genericità con specificità.
- Tabella per confronti presenti (dove rilevante)? Se l'argomento confronta cose, aggiungi tabella.

OUTPUT FORMAT: rispondi SOLO con un singolo JSON valido (no markdown wrap, no testo prima/dopo). Schema:
{
  "titolo": "Titolo SEO 30-60 char",
  "sottotitolo": "Lead 80-280 char",
  "metaDescription": "Meta 120-160 char con focus keyword nei primi 130",
  "focusKeyword": "keyword principale",
  "keywordsSecondarie": ["sinonimo1", "variante2"],
  "tldr": "Sintesi 120-500 char con <strong>",
  "readingTime": 8,
  "faq": [
    { "domanda": "...?", "risposta": "..." }
  ],
  "articoliCorrelati": ["slug-articolo-1", "slug-articolo-2"],
  "body": "Markdown body 1500-2500 parole con ## H2, ### H3, **strong**, [link](/internal-path), liste, ecc."
}

INTERNAL LINK MAP (usa questi slug nel body e in articoliCorrelati, SENZA slash finale, il sito usa trailingSlash never):
- /normativa /normativa/casa-mobile-terreno-agricolo /normativa/decreto-casa-spiegato
- /prezzi /prezzi/quanto-costa-casa-mobile-usata /prezzi/listino-argus-modelli /prezzi/casa-mobile-usata-sotto-5000-euro
- /marche /marche/atlas /marche/willerby /marche/irm /marche/ohara /marche/burstner /marche/crippa-concept /marche/shelbox /marche/sun-roller /marche/adria
- /trasporto /trasporto/costi-reali-2026 /trasporto/eccezionale-permessi-scorte
- /vivere /vivere/residenza-casa-mobile /vivere/vivere-tutto-anno-isolamento /vivere/coibentazione-aggiunta-fai-da-te
- /dove-mettere /dove-mettere/campeggi-aperti-tutto-anno /dove-mettere/casa-mobile-terreno-privato
- /tipologie /tipologie/casa-mobile-vs-roulotte /tipologie/casa-mobile-vs-mobil-home
- /guide-acquisto /guide-acquisto/casa-mobile-dove-si-puo-mettere /guide-acquisto/sopralluogo-checklist /guide-acquisto/10-truffe-piu-comuni
- MAI link interni con slash finale (es. /normativa/ è SBAGLIATO, /normativa è giusto): lo slash finale genera un redirect.`;

// ─── Conoscenze aggiornate (note di studio + web) ────────────────────
// conoscenze-seo-geo.md raccoglie le regole SEO e GEO distillate da ciò che si
// studia man mano: si aggiorna senza toccare questo file, e ogni uscita le legge.
const conoscenzeFile = path.join(projectRoot, 'scripts/auto-publish/conoscenze-seo-geo.md');
const CONOSCENZE = fs.existsSync(conoscenzeFile) ? fs.readFileSync(conoscenzeFile, 'utf-8') : '';

// ─── User prompt: keyword + pillar + brief ───────────────────────────
const userPrompt = `Genera un articolo completo per la keyword target: "${research.chosenKeyword}".

Pillar: ${research.pillar} (${PILLAR_LABELS[research.pillar]})
Slug URL: /${research.pillar}/${research.slug}
Data oggi: ${new Date().toISOString().slice(0, 10)}
Keyword secondarie suggerite (usane 2-4 nel body naturalmente): ${research.secondaryKeywords.slice(0, 4).join(', ')}

REQUISITI:
- Body 1500-2500 parole
- Min 5 H2 sezioni
- Min 6 FAQ
- Min 3 link interni nel body (usa i path della INTERNAL LINK MAP del system prompt)
- Min 1 link esterno a fonte autorevole (Gazzetta Ufficiale, Consiglio di Stato, ANCI, EN 1647: usa solo URL veri, non inventati)
- 1 lista (bullet o numerata)
- Tone: tecnico Andrea Bressan, asciutto, "da dentro il mestiere"
- News value: anno ${ANNO} nel titolo o nel body (le date di leggi e di dati già raccolti restano quelle vere), riferimento a normative aggiornate quando appropriato. REGOLA NORMATIVA FISSA: l'esclusione delle case mobili nelle strutture ricettive all'aperto sta nell'art. 3 c.1 lett. e.5 del DPR 380/2001 (testo DL 76/2020). Il Salva Casa (DL 69/2024, L. 105/2024) NON nomina case mobili né campeggi: non attribuirgli effetti. Il DPR 73/2026 riguarda solo il paesaggio. Mai citare numeri di sentenza che non siano nel materiale fornito. Mai la formula Decreto Casa

Rispondi SOLO con il JSON valido, no altro testo.`;

console.log(`🤖 Genero articolo per keyword "${research.chosenKeyword}" via Claude API...`);
console.log(`   Pillar: ${research.pillar}`);
console.log(`   Slug: ${research.slug}\n`);

let articleData;
try {
  const response = await anthropic.messages.create({
    model: 'claude-opus-4-5',
    max_tokens: 16000,
    system: [
      { type: 'text', text: SYSTEM_PROMPT },
      ...(CONOSCENZE ? [{ type: 'text', text: CONOSCENZE }] : []),
    ].map((b, i, a) => (i === a.length - 1 ? { ...b, cache_control: { type: 'ephemeral' } } : b)), // prompt caching sull'ultimo blocco
    messages: [{ role: 'user', content: userPrompt }],
  });

  const text = response.content[0].text.trim();
  // Strip markdown code fences if present
  const jsonText = text.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '');
  articleData = JSON.parse(jsonText);

  console.log(`✅ Articolo generato:`);
  console.log(`   Titolo: ${articleData.titolo}`);
  console.log(`   Body: ${articleData.body.length} char (~${Math.round(articleData.body.split(/\s+/).length)} parole)`);
  console.log(`   FAQ: ${articleData.faq?.length || 0}`);
} catch (e) {
  console.error('❌ Errore generation:', e.message);
  process.exit(1);
}

// ─── Sanificazione MDX ───────────────────────────────────────────────
// In MDX un "<" seguito da cifra/spazio/simbolo apre un nome JSX e fa
// esplodere la build ("<2.000 €" → "Unexpected character `2` before name",
// successo il 20/08). Idem le graffe, che aprono un'espressione JS.
// Preserviamo i tag veri (<strong>, </strong>, <!--): escape solo dei "<"
// NON seguiti da lettera, "/" o "!".
function sanitizeAngles(s) {
  if (typeof s !== 'string') return s;
  return s.replace(/<(?![A-Za-z/!])/g, '&lt;');
}

function sanitizeMdxBody(s) {
  if (typeof s !== 'string') return s;
  return sanitizeAngles(s).replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');
}

articleData.body = sanitizeMdxBody(articleData.body);
articleData.tldr = sanitizeAngles(articleData.tldr);
if (Array.isArray(articleData.faq)) {
  for (const f of articleData.faq) {
    f.domanda = sanitizeAngles(f.domanda);
    f.risposta = sanitizeAngles(f.risposta);
  }
}

// ─── Trattini lunghi ─────────────────────────────────────────────────
// Il prompt li vieta, ma il modello può comunque scriverli: qui si tolgono.
// Titoli ed elenchi prendono i due punti, gli incisi le parentesi, il resto la virgola.
function togliTrattini(s) {
  if (typeof s !== 'string' || !s.includes('\u2014')) return s;
  return s.split('\n').map((l) => l
    .replace(/\|\s*\u2014\s*(?=\|)/g, '| n.d. ')
    .replace(/^(\s*(?:#{1,6}|\d+\.|-)\s[^\u2014]*?)\s*\u2014\s*/, '$1: ')
    .replace(/\s*\u2014\s*([^\u2014.;:]+?)\s*\u2014\s*/g, ' ($1) ')
    .replace(/\s*\u2014\s*/g, ', ')).join('\n');
}
for (const k of ['titolo', 'sottotitolo', 'metaDescription', 'tldr', 'body']) articleData[k] = togliTrattini(articleData[k]);
for (const f of articleData.faq ?? []) {
  f.domanda = togliTrattini(f.domanda);
  f.risposta = togliTrattini(f.risposta);
}

// ─── Esperienze inventate ────────────────────────────────────────────
// Il generatore scrive senza documenti: ogni "ho visto" o "da vent'anni" è
// inventato. Se ne resta uno, l'articolo esce con noindex e va rivisto.
const ESPERIENZE = /\b(che|qui) trovo\b|\b(ho|abbiamo) (visto|seguito|ispezionato|gestito|montato)\b|\bvedo (spesso|ogni|ancora|ripeter)|\b(da|dopo|in) (vent.anni|20 anni|anni) (di|nel|a|che) (cantiere|mestiere|lavoro|settore|sopralluoghi|esperienza)|\bda vent.anni\b|\b(miei|nostri) clienti\b|\bun mio cliente\b|\bmia esperienza\b|secondo l.analisi di case ?mobili ?usate/i;

// Senza documenti anche i numeri di sentenza sono inventati: stessa regola.
const SENTENZE = /\b(?:sentenz[ae]|sent\.|pronunci[ae]|Cons(?:iglio|\.) (?:di )?Stato|TAR|T\.A\.R\.|Cassazione)(?:[^.\n]|\b(?:n|nn|sez|sent|Cass|Cons|Civ|Pen)\.){0,60}?(?<!\b(?:DPR|D\.P\.R\.|DL|D\.L\.|legge|L\.|D\.\s?Lgs\.?|decreto|DM|D\.M\.)\s*(?:nn?\.\s*)?)(?<![\d\/])\d{2,5}\/(?:19|20)\d{2}\b/i;

// ─── Validation Rank Math ────────────────────────────────────────────
function validate(d) {
  const errors = [];
  if (!d.titolo || d.titolo.length < 30 || d.titolo.length > 75) errors.push(`titolo length ${d.titolo?.length} (target 30-65)`);
  if (!d.metaDescription || d.metaDescription.length < 120 || d.metaDescription.length > 165) errors.push(`metaDescription length ${d.metaDescription?.length} (target 120-160)`);
  if (!d.focusKeyword) errors.push('focusKeyword mancante');
  if (!d.body || d.body.split(/\s+/).length < 1200) errors.push(`body parole ${d.body?.split(/\s+/).length} (target 1500+)`);
  if (!d.faq || d.faq.length < 5) errors.push(`faq ${d.faq?.length || 0} (target 5+)`);

  const testi = [d.titolo, d.sottotitolo, d.metaDescription, d.tldr, d.body, ...(d.faq ?? []).map((f) => f.risposta)];
  for (const t of testi) {
    const m = String(t ?? '').match(ESPERIENZE);
    if (m) errors.push(`esperienza inventata: "${m[0]}"`);
    const sent = String(t ?? '').match(SENTENZE);
    if (sent) errors.push(`sentenza da verificare: "${sent[0]}"`);
  }

  const internalLinks = (d.body.match(/\]\(\/[^)]+\)/g) || []).length;
  if (internalLinks < 3) errors.push(`internal links ${internalLinks} (target 3+)`);

  return errors;
}

const errors = validate(articleData);
if (errors.length > 0) {
  console.warn(`\n⚠️  Validation warnings:`);
  for (const e of errors) console.warn(`   - ${e}`);
  console.warn(`   (Articolo creato comunque, ma flag review=true)`);
}

// ─── Genera frontmatter MDX ──────────────────────────────────────────
function yamlEscape(s) {
  if (typeof s !== 'string') return s;
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ');
}

const today = new Date().toISOString().slice(0, 10);
const fmLines = [
  '---',
  `titolo: "${yamlEscape(articleData.titolo)}"`,
  articleData.sottotitolo ? `sottotitolo: "${yamlEscape(articleData.sottotitolo)}"` : '',
  `pillar: "${research.pillar}"`,
  `slug: "${research.slug}"`,
  `legacyPath: "/${research.pillar}/${research.slug}"`,
  `focusKeyword: "${yamlEscape(articleData.focusKeyword)}"`,
  articleData.keywordsSecondarie?.length ? `keywordsSecondarie:\n${articleData.keywordsSecondarie.map(k => `  - "${yamlEscape(k)}"`).join('\n')}` : '',
  `metaDescription: "${yamlEscape(articleData.metaDescription)}"`,
  `dataPubblicazione: ${today}`,
  `dataAggiornamento: ${today}`,
  `autore: "andrea-bressan"`,
  `readingTime: ${articleData.readingTime || 8}`,
  articleData.tldr ? `tldr: "${yamlEscape(articleData.tldr)}"` : '',
  articleData.faq?.length ? `faq:\n${articleData.faq.map(f => `  - domanda: "${yamlEscape(f.domanda)}"\n    risposta: "${yamlEscape(f.risposta)}"`).join('\n')}` : '',
  articleData.articoliCorrelati?.length ? `articoliCorrelati:\n${articleData.articoliCorrelati.map(s => `  - "${s}"`).join('\n')}` : '',
  errors.length > 0 ? `noindex: true   # auto-generated, review needed` : '',
  '---',
].filter(Boolean).join('\n');

const mdxContent = `${fmLines}\n\n${articleData.body}\n`;

// ─── Scrivi file ─────────────────────────────────────────────────────
const outFile = path.join(projectRoot, 'src/content/articoli', `${research.slug}.mdx`);
if (fs.existsSync(outFile)) {
  console.error(`\n⚠️  File già esistente: ${outFile} — non sovrascrivo. Cambia keyword o cancella manualmente.`);
  process.exit(1);
}
fs.writeFileSync(outFile, mdxContent, 'utf-8');
console.log(`\n✅ MDX scritto: src/content/articoli/${research.slug}.mdx`);
console.log(`   URL pubblicato: https://www.casemobiliusate.com/${research.pillar}/${research.slug}`);
if (errors.length > 0) {
  console.log(`\n⚠️  Articolo marcato 'noindex: true' per review manuale (warning di validation).`);
  console.log(`   Modifica via admin/, fixa, e cambia noindex a false per pubblicare.`);
}
