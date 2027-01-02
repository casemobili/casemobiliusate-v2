#!/usr/bin/env node
// Scrive un articolo nuovo per il sito, oppure rinuncia.
//
// Il punto non negoziabile è la verifica: nessuna legge e nessuna cifra esce senza
// una fonte aperta in quel momento.
//   1. TEMA       fra le ricerche vere di Google si sceglie una domanda a cui il
//                 sito non risponde già. Se non c'è, non esce nulla.
//   2. FONTI      ricerca web sui soli siti istituzionali; lo script scarica ogni
//                 pagina, ne estrae i fatti e ritrova nel testo la frase che li
//                 sostiene. I fatti di fatti-verificati.json si riaprono online.
//   3. SCRITTURA  solo con i fatti verificati, regole-redazione.md e
//                 conoscenze-seo-geo.md.
//   4. CONTROLLI  cifre, link, nomi e parole vietate (lib/controlli.mjs).
//   5. REVISIONE  un revisore ostile, con le fonti davanti, propone correzioni
//                 puntuali; dopo tre letture o passa o si rinuncia.
//
// Ingresso: last-research.json (keyword-research.mjs).
// Uscita:   src/content/articoli/<slug>.mdx, last-article-report.json e, nel
//           workflow, «pubblicato=true|false». Rinunciare non è un errore: esce 0.
//
// Prova senza pubblicare:  DRY_RUN=1 node scripts/auto-publish/generate-article.mjs
// (scrive in prove-articolo/). Variabili: ARTICLE_MODEL, TETTO_USD.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chiama, apriConStrumento, RICERCA_WEB, spesa, MODELLO, TETTO_USD } from './lib/claude.mjs';
import { scarica, apriNorma, commaDi, contiene, passaggi, dominioAmmesso, forma, ultimeNote } from './lib/fonti.mjs';
import { RADICE, ARTICOLI, SEZIONI, ALTRE_PAGINE, catalogo, indirizziInterni, testoGuida, slugUniti } from './lib/sito.mjs';
import { controlla, pulisci, applica, senzaFonte, numeriIn, contaParole } from './lib/controlli.mjs';
import { leggiArchivio, ricontrolla } from './verifica-fatti.mjs';

const qui = path.join(RADICE, 'scripts/auto-publish');
const PROVA = process.env.DRY_RUN === '1';
const USCITA = PROVA ? path.join(RADICE, 'prove-articolo') : ARTICOLI;
const MIN_FATTI = 6;
const LETTURE = 3;

const oggi = new Date();
const DATA = oggi.toISOString().slice(0, 10);
const MESE = oggi.toLocaleDateString('it-IT', { month: 'long', year: 'numeric', timeZone: 'Europe/Rome' });
const leggi = (f) => fs.readFileSync(path.join(qui, f), 'utf-8');

const rapporto = { data: oggi.toISOString(), modello: MODELLO, prova: PROVA, esito: 'in corso', temi: [] };

function chiudi(esito, pubblicato) {
  rapporto.esito = esito;
  rapporto.spesa = spesa();
  fs.writeFileSync(path.join(PROVA ? USCITA : qui, 'last-article-report.json'), `${JSON.stringify(rapporto, null, 2)}\n`);
  console.log(`\n${esito}\nSpesa: ${rapporto.spesa.usd} $ (tetto ${TETTO_USD} $)`);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `pubblicato=${pubblicato && !PROVA}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ${esito}\n\nSpesa: ${rapporto.spesa.usd} $\n`);
}

// Schemi dell'uscita strutturata.
const testo = { type: 'string' };
const ogg = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const elenco = (items) => ({ type: 'array', items });

// ─── 1. TEMA ─────────────────────────────────────────────────────────
async function scegliTemi(ricerca, guide, archivio) {
  const { dati } = await chiama({
    nome: 'tema',
    effort: 'medium',
    maxTokens: 12000,
    sistema: leggi('regole-redazione.md'),
    schema: ogg({
      temi: elenco(ogg({
        keyword: testo,
        domanda: testo,
        slug: testo,
        pillar: { type: 'string', enum: Object.keys(SEZIONI) },
        perche_manca: testo,
        cosa_porta_in_piu: testo,
        da_cercare: elenco(testo),
        parole: elenco(testo),
        fatti: elenco(testo),
        guide: elenco(testo),
      })),
      motivo_se_nessuno: testo,
    }),
    messaggio: `Oggi è il ${DATA}. Scegli il tema del prossimo articolo di CaseMobiliUsate.com.

RICERCHE VERE fatte su Google in Italia (suggerimenti di Google):
${ricerca.allCandidates.map((c) => `- ${c.kw}`).join('\n')}

GUIDE GIÀ NEL SITO (indirizzo | titolo | risposta breve):
${guide.map((g) => `- ${g.url} | ${g.titolo} | ${g.tldr.slice(0, 160)}`).join('\n')}

FATTI GIÀ VERIFICATI (id: contenuto):
${archivio.fatti.map((f) => `- ${f.id}: ${f.affermazione.slice(0, 130)}`).join('\n')}

Restituisci al massimo due temi, dal più utile al lettore, secondo la sezione «Quale tema merita una pagina». Una ricerca che cambia solo il singolare, il plurale, la città o una parola rispetto a una guida esistente è già coperta. Scarta anche le ricerche in altre lingue, su Paesi stranieri, su un campeggio o un rivenditore preciso e quelle per cui non esistono fonti italiane ufficiali. Se nessuna merita, restituisci la lista vuota e spiega perché in motivo_se_nessuno, altrimenti lascia quel campo vuoto.

Per ogni tema:
- keyword: la ricerca, copiata dall'elenco; domanda: la domanda intera della persona;
- slug: in italiano, minuscolo, parole separate da trattini, senza anno, massimo 60 caratteri;
- da_cercare: da tre a cinque ricerche da fare sui siti istituzionali (atti, articoli, guide ufficiali) per rispondere, comprese le novità dell'ultimo anno;
- parole: da quattro a dieci parole singole che compaiono nei passaggi utili di quei documenti;
- fatti: gli id dei fatti già verificati che servono;
- guide: gli indirizzi di due, tre o quattro guide del sito più vicine al tema, da collegare e non ripetere.`,
  });
  rapporto.motivoNessunTema = dati.motivo_se_nessuno;
  const presi = new Set([...guide.flatMap((g) => [g.slug, g.file]), ...slugUniti(), ...ALTRE_PAGINE.map((u) => u.split('/').pop())]);
  const richieste = new Set(ricerca.allCandidates.map((c) => forma(c.kw)));
  return dati.temi.slice(0, 2).filter((t) => {
    const male =
      (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.slug) || t.slug.length > 60 || /20\d\d/.test(t.slug)) ? 'slug non valido'
        : presi.has(t.slug) ? 'slug già usato'
          : !richieste.has(forma(t.keyword)) ? 'ricerca non presente nell’elenco' : null;
    if (male) rapporto.temi.push({ keyword: t.keyword, slug: t.slug, esito: male });
    return !male;
  });
}

// ─── 2. FONTI ────────────────────────────────────────────────────────
async function raccogliFatti(tema, guide, archivio, nota) {
  // a) I fatti già noti, riaperti adesso.
  nota.fattiNoti = [];
  const fatti = [];
  const aggiungiNoti = async (scelti) => {
    const esiti = await ricontrolla(scelti);
    for (const [i, e] of esiti.entries()) {
      nota.fattiNoti.push({ id: e.id, esito: e.esito, ...(e.nota ? { nota: e.nota } : {}) });
      const { id, affermazione, citazione, citazione_2, atto, url, manuale } = scelti[i];
      if (e.usabile) fatti.push({ id, affermazione, citazione: manuale ? '' : citazione, citazione_2, atto, url });
    }
  };
  await aggiungiNoti(archivio.fatti.filter((f) => tema.fatti.includes(f.id)));

  // b) Documenti nuovi dalla ricerca web.
  const { dati } = await chiama({
    nome: 'ricerca web',
    effort: 'medium',
    maxTokens: 16000,
    strumenti: [RICERCA_WEB(4)],
    schema: ogg({
      norme: elenco(ogg({ urn: testo, articolo: testo, comma: testo })),
      documenti: elenco(ogg({ url: testo, titolo: testo, contiene: testo })),
    }),
    messaggio: `Oggi è il ${DATA}. Cerca sul web le fonti ufficiali per rispondere a questa domanda di un lettore italiano: «${tema.domanda}»

Ricerche suggerite:
${tema.da_cercare.map((q) => `- ${q}`).join('\n')}

Restituisci due elenchi.

norme: gli articoli delle leggi nazionali che servono per rispondere, al massimo dieci. Uno script apre da solo su Normattiva il testo oggi in vigore di ognuno e scarta quelli che non esistono, quindi indicali anche se non compaiono nei risultati della ricerca.
- urn: per esempio urn:nir:stato:decreto.legislativo:1992-04-30;285 oppure urn:nir:stato:decreto.del.presidente.della.repubblica:2001-06-06;380 oppure urn:nir:stato:legge:2019-12-27;160 (data dell'atto e numero); per il codice civile urn:nir:stato:regio.decreto:1942-03-16;262:2;
- articolo: solo il numero, per esempio 56 oppure 7-quinquies; comma: vuoto, tranne nelle leggi di bilancio, dove un articolo ha centinaia di commi e va indicato quello che serve.

documenti: da due a cinque pagine trovate con la ricerca che spiegano o completano le norme: leggi regionali, guide, circolari e risposte di enti pubblici, documenti delle federazioni dei campeggi. L'indirizzo è quello esatto, copiato dai risultati. Non mettere copie di leggi nazionali né vecchie pagine della Gazzetta Ufficiale: il testo in vigore arriva dall'altro elenco. La Gazzetta va bene solo per gli atti degli ultimi dodici mesi. Cerca anche se negli ultimi dodici mesi è cambiato qualcosa. Se non trovi nulla di utile, lascia l'elenco vuoto.`,
  });
  nota.documenti = [];
  const letti = [];
  const norme = await Promise.all(dati.norme.slice(0, 10).map((x) => apriNorma(x)));
  norme.forEach((x, i) => {
    const gia = letti.some((l) => l.url === x.url);
    nota.documenti.push({ url: x.url ?? dati.norme[i].urn, esito: x.errore ? `scartato (${x.errore})` : gia ? 'ripetuto' : 'letto' });
    if (!x.errore && !gia) letti.push({ nome: x.atto, url: x.url, pieno: x.testo, estratto: passaggi(x.testo, tema.parole, 9000), norma: x.atto, note: x.note });
  });
  // Se un articolo è già nell'archivio si usano sempre anche quelle voci, che tengono
  // conto delle modifiche scritte altrove (per esempio le ammende raddoppiate).
  const chiave = (u) => u.match(/(\d{4})(?:-\d\d-\d\d)?;(\d+)(?::\d+)?~art([a-z0-9]+)/)?.slice(1).join('-');
  const aperte = new Set(letti.map((l) => chiave(l.url)));
  await aggiungiNoti(archivio.fatti.filter((f) => !tema.fatti.includes(f.id) && aperte.has(chiave(f.url))));
  const importiNoti = (u) => archivio.fatti.filter((f) => chiave(f.url) && chiave(f.url) === chiave(u)).flatMap((f) => [f.affermazione, f.citazione, f.citazione_2].filter(Boolean));
  const annoFa = new Date(oggi - 365 * 86400000).toISOString().slice(0, 10);
  // Una pagina della Gazzetta è il testo di allora; un atto intero su Normattiva mostra solo l'articolo 1.
  const superata = (u) => (/normattiva\.it/.test(u) && !/~art\d/.test(u)) || (/gazzettaufficiale\.it/.test(u) && (u.match(/dataPubblicazioneGazzetta=(\d{4}-\d\d-\d\d)/)?.[1] ?? u.match(/\/eli\/id\/(\d{4}\/\d\d\/\d\d)/)?.[1].replace(/\//g, '-') ?? '') < annoFa);
  const documenti = dati.documenti.filter((d, i, a) => dominioAmmesso(d.url) && a.findIndex((x) => x.url === d.url) === i).slice(0, 5);
  for (const d of documenti) {
    if (superata(d.url)) { nota.documenti.push({ url: d.url, esito: 'scartato (testo non aggiornato)' }); continue; }
    const r = await scarica(d.url);
    const pieno = r.testo ?? (await apriConStrumento(d.url));
    nota.documenti.push({ url: d.url, esito: r.testo ? 'letto' : pieno ? 'letto con lo strumento' : `non leggibile (${r.errore})` });
    if (pieno) letti.push({ nome: d.titolo, url: d.url, pieno, estratto: passaggi(pieno, tema.parole) });
  }

  // c) Le guide del sito con cifre di costo dichiarate come stime.
  const stime = new Set(archivio.guide_di_riferimento.map((u) => `/${u}`));
  for (const g of guide.filter((x) => tema.guide.includes(x.url) && stime.has(x.url)).slice(0, 3)) {
    const pieno = testoGuida(g);
    letti.push({ nome: `guida del sito: ${g.titolo}`, url: g.url, pieno, estratto: pieno.slice(0, 9000), guida: true });
  }
  if (!letti.length) return fatti;

  const { dati: estratti } = await chiama({
    nome: 'estrazione',
    effort: 'medium',
    maxTokens: 20000,
    schema: ogg({ fatti: elenco(ogg({ documento: { type: 'integer' }, affermazione: testo, citazione: testo, atto: testo })) }),
    messaggio: `Domanda del lettore: «${tema.domanda}»

Dai documenti qui sotto estrai da otto a venti fatti che servono a rispondere. Solo ciò che il documento dice: niente conoscenze tue, niente calcoli, niente conclusioni.
- documento: il numero del documento;
- citazione: la frase, o la parte di frase, che lo sostiene, copiata alla lettera e senza tagli interni, fra 30 e 500 caratteri;
- affermazione: lo stesso fatto in italiano semplice, con tutte le condizioni e i limiti della frase e con le stesse cifre;
- atto: per una legge tipo, numero, anno e articolo; per una pagina l'ente e il titolo; per una guida del sito «guida del sito».
Le note di aggiornamento in fondo a un articolo non si citano, ma vanno lette: se dicono che un importo o una regola sono cambiati, quel fatto non si estrae. Non usare articoli abrogati, testi non più in vigore, proposte di legge, numeri di sentenza, nomi di persone, campeggi o rivenditori. Dalle guide del sito prendi solo fasce di prezzo e passaggi pratici, mai conteggi di preventivi o di casi.

${letti.map((l, i) => `<documento numero="${i + 1}" titolo="${l.nome}" indirizzo="${l.url}">\n${l.estratto}${l.note ? `\n\nNOTE DI AGGIORNAMENTO (da leggere, non da citare): ${ultimeNote(l.note, 3000)}` : ''}\n</documento>`).join('\n\n')}`,
  });

  nota.fattiScartati = [];
  let n = 0;
  for (const f of estratti.fatti) {
    const d = letti[f.documento - 1];
    // Per le leggi atto, articolo e comma li scrive lo script, non il modello.
    const comma = d?.norma ? commaDi(d.pieno, f.citazione) : '';
    const atto = d?.norma ? `${d.norma}${comma ? `, comma ${comma}` : ''}` : f.atto;
    const estranea = senzaFonte(f.affermazione, [f.citazione, atto])[0];
    const attoDubbio = d && !d.norma ? senzaFonte(atto, [d.nome, d.url, d.pieno])[0] : null;
    // Un importo diverso da quello già verificato per lo stesso articolo non si usa.
    const archiviati = d?.norma ? importiNoti(d.url) : [];
    const importo = archiviati.some((t) => numeriIn(t).some((n) => n.genere === 'euro')) ? senzaFonte(f.citazione, archiviati).find((n) => n.genere === 'euro') : null;
    const male = !d ? 'documento sconosciuto'
      : !contiene(d.pieno, f.citazione) ? 'citazione non trovata nel documento'
        : estranea ? `cifra non presente nella citazione: ${estranea.scritto}`
          : attoDubbio ? `riferimento non presente nel documento: ${attoDubbio.scritto}`
            : importo ? `importo diverso da quello già verificato: ${importo.scritto}` : null;
    const doppio = (a, b) => b && (forma(a).includes(forma(b)) || forma(b).includes(forma(a)));
    if (!male && fatti.some((x) => doppio(f.citazione, x.citazione) || doppio(f.citazione, x.citazione_2))) continue;
    if (male) nota.fattiScartati.push({ affermazione: f.affermazione.slice(0, 140), motivo: male });
    else fatti.push({ id: `${d.guida ? 'guida' : 'web'}-${++n}`, affermazione: f.affermazione, citazione: f.citazione, atto, url: d.url });
  }
  nota.avvertenze = letti.filter((l) => l.note && fatti.some((f) => f.url === l.url)).map((l) => `${l.norma}: ${ultimeNote(l.note, 2000)}`);
  return fatti;
}

// ─── 3. SCRITTURA ────────────────────────────────────────────────────
function materiale(tema, fatti, guide, avvertenze = []) {
  const vicine = guide.filter((g) => tema.guide.includes(g.url) && !g.noindex).slice(0, 4);
  return `DOMANDA DEL LETTORE: «${tema.domanda}»
RICERCA SU GOOGLE: ${tema.keyword}
INDIRIZZO DELLA PAGINA: /${tema.pillar}/${tema.slug} (sezione: ${SEZIONI[tema.pillar]})
DATA DI OGGI: ${DATA} (${MESE})
CHE COSA PORTA IN PIÙ: ${tema.cosa_porta_in_piu}

FATTI VERIFICATI, gli unici da cui prendere leggi, cifre, scadenze e prezzi:
${fatti.map((f) => `[${f.id}] ${f.affermazione}\n   atto: ${f.atto}\n   link: ${f.url}${f.citazione ? `\n   testo della fonte: «${f.citazione}»` : ''}`).join('\n')}${avvertenze.length ? `\n\nNOTE DI AGGIORNAMENTO delle leggi qui sopra, da leggere e non da citare: se cambiano un importo o una regola, quel fatto non si usa.\n${avvertenze.map((x) => `- ${x}`).join('\n')}` : ''}

GUIDE DEL SITO VICINE AL TEMA, da collegare senza ripeterle e senza contraddirle:
${vicine.map((g) => `<guida indirizzo="${g.url}">\n${testoGuida(g).slice(0, 5500)}\n</guida>`).join('\n')}`;
}

async function scrivi(tema, base, guide, rimando = '') {
  const { dati } = await chiama({
    nome: 'scrittura',
    effort: 'medium',
    maxTokens: 32000,
    sistema: `${leggi('regole-redazione.md')}\n\n${leggi('conoscenze-seo-geo.md')}`,
    schema: ogg({
      titolo: testo, sottotitolo: testo, metaDescription: testo, focusKeyword: testo, keywordsSecondarie: elenco(testo),
      tldr: testo, body: testo, faq: elenco(ogg({ domanda: testo, risposta: testo })), articoliCorrelati: elenco(testo),
    }),
    messaggio: `Scrivi l'articolo che risponde a questa domanda, secondo le regole di redazione.

${base}

INDIRIZZI INTERNI AMMESSI (usali scritti così):
${Object.entries(SEZIONI).map(([p, n]) => `- /${p} | sezione ${n}`).join('\n')}
- /mappa-campeggi | mappa dei campeggi
- /guide-acquisto#garanzia | garanzia sull'usato, da privato e da impresa
${guide.filter((g) => !g.noindex).map((g) => `- ${g.url} | ${g.titolo}`).join('\n')}

FORMA:
- body in Markdown: prima l'apertura senza titolo, poi sezioni ## ed eventuali ###, elenchi, tabelle Markdown, **grassetto**, [testo](indirizzo). Niente titolo H1, niente HTML, niente domande frequenti nel corpo;
- tldr e risposte delle faq in HTML semplice: solo <strong> e <a href="/indirizzo">;
- titolo, sottotitolo e metaDescription senza grassetti; titolo fra 30 e 60 caratteri, sottotitolo fra 80 e 250, metaDescription fra 120 e 158, tldr fra 200 e 480;
- almeno tre link interni nel body, fra cui /${tema.pillar}, e almeno un link esterno preso dai fatti;
- focusKeyword: la ricerca su Google; keywordsSecondarie: da due a cinque varianti naturali;
- articoliCorrelati: da tre a cinque, solo l'ultima parte dell'indirizzo delle guide.
Ogni cifra del testo deve trovarsi nei fatti verificati: uno script le confronta una per una, con la loro unità di misura.${rimando}`,
  });
  const a = pulisci(dati);
  const esistenti = new Set(guide.filter((g) => !g.noindex).map((g) => g.url.split('/').pop()));
  a.articoliCorrelati = a.articoliCorrelati.filter((s) => esistenti.has(s)).slice(0, 5);
  // Un testo troppo corto o senza domande non si aggiusta con le correzioni: si riscrive una volta.
  const manca = a.faq.length < 5 ? 'le domande frequenti erano meno di cinque' : contaParole(a.body) < 800 ? 'il testo era sotto le 800 parole' : (a.body.match(/^## /gm) || []).length < 4 ? 'i titoli ## erano meno di quattro' : null;
  return manca && !rimando ? scrivi(tema, base, guide, `\nLa prima stesura è stata scartata perché ${manca}.`) : a;
}

// ─── 5. REVISIONE ────────────────────────────────────────────────────
async function rivedi(articolo, base, esito, giro) {
  const { dati } = await chiama({
    nome: `revisione ${giro}`,
    effort: giro === 1 ? 'high' : 'medium',
    maxTokens: 24000,
    sistema: leggi('regole-redazione.md'),
    schema: ogg({
      verdetto: { type: 'string', enum: ['pubblica', 'correggi', 'scarta'] },
      motivo: testo,
      problemi: elenco(ogg({ gravita: { type: 'string', enum: ['alta', 'media', 'bassa'] }, campo: testo, motivo: testo, da: testo, a: testo })),
    }),
    messaggio: [
      { type: 'text', text: `Sei il revisore. Non hai scritto tu l'articolo e non devi difenderlo: cerca gli errori che farebbero danno a un lettore che si fida.\n\n${base}`, cache_control: { type: 'ephemeral' } },
      {
        type: 'text',
        text: `ARTICOLO DA RIVEDERE (JSON):
${JSON.stringify(articolo, null, 1)}

CONTROLLI AUTOMATICI NON SUPERATI (vanno risolti tutti):
${esito.bloccanti.map((x) => `- ${x}`).join('\n') || '- nessuno'}
AVVISI:
${esito.avvisi.map((x) => `- ${x}`).join('\n') || '- nessuno'}

Confronta ogni frase che parla di leggi, obblighi, divieti, scadenze, importi, misure o prezzi con il testo della fonte nei fatti verificati. Gravità:
- alta: la frase è falsa, dice più della fonte, perde una condizione che cambia la risposta, attribuisce qualcosa all'atto sbagliato, contraddice una guida del sito, racconta esperienze, nomina chi non si può nominare, oppure un controllo automatico non è superato;
- media: il lettore può capire male o non trova la risposta dove la cerca; una regola di redazione è violata in modo evidente;
- bassa: preferenze di stile.
Per ogni problema dai la correzione: campo (titolo, sottotitolo, metaDescription, tldr, body, faq.0.domanda, faq.0.risposta e così via, contando da zero), da (il pezzo esatto da sostituire, copiato alla lettera e abbastanza lungo da comparire una volta sola), a (il testo nuovo; vuoto per togliere). Le correzioni possono rimettere una condizione che sta nei fatti verificati, mai aggiungere altro: nel dubbio si toglie. Gli indirizzi dei link li controlla lo script, non segnalarli. Dai una sola correzione per ogni punto del testo, senza sovrapposizioni.
Verdetto: pubblica se non restano problemi alti o medi; correggi se le tue correzioni bastano; scarta se l'articolo non risponde alla domanda, ripete una guida esistente o poggia su fatti che non ci sono.`,
      },
    ],
  });
  return dati;
}

// ─── Scrittura del file ──────────────────────────────────────────────
const y = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s*\n\s*/g, ' ')}"`;

function inMdx(a, tema) {
  const righe = [
    '---',
    `titolo: ${y(a.titolo)}`,
    `sottotitolo: ${y(a.sottotitolo)}`,
    `pillar: "${tema.pillar}"`,
    `slug: "${tema.slug}"`,
    `legacyPath: "/${tema.pillar}/${tema.slug}"`,
    `focusKeyword: ${y(a.focusKeyword)}`,
    ...(a.keywordsSecondarie.length ? ['keywordsSecondarie:', ...a.keywordsSecondarie.map((k) => `  - ${y(k)}`)] : []),
    `metaDescription: ${y(a.metaDescription)}`,
    `dataPubblicazione: ${DATA}`,
    `dataAggiornamento: ${DATA}`,
    'autore: "andrea-bressan"',
    `readingTime: ${Math.max(3, Math.ceil(contaParole(a.body) / 200))}`,
    `tldr: ${y(a.tldr)}`,
    'faq:',
    ...a.faq.flatMap((f) => [`  - domanda: ${y(f.domanda)}`, `    risposta: ${y(f.risposta)}`]),
    ...(a.articoliCorrelati.length ? ['articoliCorrelati:', ...a.articoliCorrelati.map((s) => `  - ${y(s)}`)] : []),
    '---',
  ];
  return `${righe.join('\n')}\n\n${a.body}\n`;
}

// ─── Un tema, dall'inizio alla fine ──────────────────────────────────
async function lavora(tema, guide, archivio, nota) {
  console.log(`\nTema: «${tema.domanda}»\n  /${tema.pillar}/${tema.slug}`);
  console.log('2/5 Fonti...');
  const fatti = await raccogliFatti(tema, guide, archivio, nota);
  const esterni = fatti.filter((f) => !f.url.startsWith('/')).length;
  nota.fatti = fatti.map((f) => ({ id: f.id, atto: f.atto, url: f.url }));
  console.log(`   ${fatti.length} fatti verificati, ${esterni} da fonti ufficiali`);
  if (fatti.length < MIN_FATTI || esterni < 2) return { motivo: `fatti verificati insufficienti (${fatti.length}, di cui ${esterni} da fonti ufficiali)` };

  console.log('3/5 Scrittura...');
  const base = materiale(tema, fatti, guide, nota.avvertenze);
  let articolo = await scrivi(tema, base, guide);
  const contesto = { fatti, indirizzi: indirizziInterni(guide), titoli: guide.map((g) => g.titolo), pillar: tema.pillar, oggi };

  console.log('4/5 Controlli e 5/5 revisione...');
  nota.letture = [];
  for (let giro = 1; giro <= LETTURE; giro++) {
    const esito = controlla(articolo, contesto);
    const r = await rivedi(articolo, base, esito, giro);
    const gravi = r.problemi.filter((p) => p.gravita !== 'bassa');
    const alti = r.problemi.filter((p) => p.gravita === 'alta');
    nota.letture.push({ giro, controlli: esito.bloccanti, verdetto: r.verdetto, motivo: r.motivo, problemi: r.problemi.map(({ gravita, campo, motivo }) => ({ gravita, campo, motivo })) });
    console.log(`   lettura ${giro}: ${esito.bloccanti.length} controlli non superati, ${alti.length} problemi alti, ${gravi.length - alti.length} medi (${r.verdetto})`);
    if (r.verdetto === 'scarta') return { motivo: `scartato dal revisore: ${r.motivo}`, articolo };
    const ultima = giro === LETTURE;
    if (!esito.bloccanti.length && !gravi.length) return { articolo };
    if (giro > 1 && !esito.bloccanti.length && !alti.length) {
      // Restano solo problemi medi: si esce se le correzioni entrano tutte e i controlli
      // passano ancora. La terza lettura serve solo quando la seconda trova errori gravi.
      const fine = applica(articolo, gravi);
      const pulito = pulisci(fine.articolo);
      if (!fine.fallite.length && !controlla(pulito, contesto).bloccanti.length) return { articolo: pulito };
    }
    if (ultima) return { motivo: `problemi rimasti dopo ${LETTURE} letture: ${[...esito.bloccanti, ...gravi.map((p) => p.motivo)].slice(0, 4).join(' / ')}`, articolo };
    const fatto = applica(articolo, r.problemi);
    nota.letture.at(-1).correzioniNonApplicate = fatto.fallite.length;
    articolo = pulisci(fatto.articolo);
  }
}

// ─── Avvio ───────────────────────────────────────────────────────────
async function main() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY non impostata.');
  if (PROVA) fs.mkdirSync(USCITA, { recursive: true });
  const fileRicerca = path.join(qui, 'last-research.json');
  const ricerca = JSON.parse(fs.readFileSync(fileRicerca, 'utf-8'));
  const guide = catalogo();
  const archivio = leggiArchivio();

  console.log(`1/5 Scelta del tema fra ${ricerca.allCandidates.length} ricerche e ${guide.length} guide...`);
  const temi = await scegliTemi(ricerca, guide, archivio);
  if (!temi.length) return chiudi(`Nessun articolo: nessun tema nuovo che meriti una pagina. ${rapporto.motivoNessunTema}`.trim(), false);

  for (const tema of temi) {
    const nota = { keyword: tema.keyword, domanda: tema.domanda, slug: tema.slug, pillar: tema.pillar };
    rapporto.temi.push(nota);
    let r;
    try {
      r = await lavora(tema, guide, archivio, nota);
    } catch (e) {
      if (!['tetto', 'rifiuto', 'formato'].includes(e.tipo)) throw e;
      r = { motivo: e.message, tetto: e.tipo === 'tetto' };
    }
    if (!r.motivo) {
      const file = path.join(USCITA, `${tema.slug}.mdx`);
      fs.writeFileSync(file, inMdx(r.articolo, tema));
      try {
        execFileSync(process.execPath, [path.join(RADICE, 'scripts/check-identita.mjs'), file], { stdio: 'pipe' });
      } catch {
        fs.rmSync(file);
        nota.esito = 'contiene un nome estraneo al progetto';
        continue;
      }
      nota.esito = 'scritto';
      if (!PROVA) fs.writeFileSync(fileRicerca, `${JSON.stringify({ ...ricerca, chosenKeyword: tema.keyword, slug: tema.slug, pillar: tema.pillar }, null, 2)}\n`);
      return chiudi(`Articolo scritto: /${tema.pillar}/${tema.slug}`, true);
    }
    nota.esito = r.motivo;
    console.log(`   Rinuncio: ${r.motivo}`);
    // Con un testo già scritto il secondo tema costerebbe troppo: si riprova alla prossima uscita.
    if (r.articolo && PROVA) fs.writeFileSync(path.join(USCITA, `scartato-${tema.slug}.mdx`), inMdx(r.articolo, tema));
    if (r.articolo || r.tetto) break;
  }
  chiudi(`Nessun articolo: ${rapporto.temi.map((t) => `«${t.keyword}»: ${t.esito}`).join('; ')}`, false);
}

main().catch((e) => {
  console.error(`\nERRORE: ${e.message}`);
  try { chiudi(`Errore: ${e.message.slice(0, 300)}`, false); } catch { /* il rapporto non è indispensabile */ }
  process.exit(1);
});
