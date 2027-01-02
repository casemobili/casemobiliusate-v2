// Fonti ufficiali: quali domini sono ammessi, come si scarica una pagina, come si
// controlla che una citazione ci sia davvero.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REGIONI = [
  'abruzzo', 'basilicata', 'calabria', 'campania', 'emilia-romagna', 'fvg', 'lazio', 'liguria', 'lombardia', 'marche',
  'molise', 'piemonte', 'puglia', 'sardegna', 'sicilia', 'toscana', 'umbria', 'vda', 'veneto',
];

// Domini in cui si cerca. Sono gli stessi che si possono linkare.
export const DOMINI_RICERCA = [
  'gazzettaufficiale.it', 'normattiva.it', 'giustizia-amministrativa.it', 'mit.gov.it', 'mef.gov.it',
  'agenziaentrate.gov.it', 'garanteprivacy.it', 'enea.it', 'anci.it', 'ec.europa.eu', 'eur-lex.europa.eu',
  'faita.it', 'confcamping.it', 'camping.it',
  ...REGIONI.map((r) => `regione.${r}.it`),
  // Banche dati ufficiali delle leggi regionali e provinciali.
  'provincia.tn.it', 'provincia.bz.it', 'consiglioveneto.it', 'consiglio.vda.it', 'consiglio.marche.it',
  'alumbria.it', 'consiglio.puglia.it', 'ars.sicilia.it', 'cr.piemonte.it', 'consiglioregionale.piemonte.it',
];

const AMMESSI = [
  ...DOMINI_RICERCA.map((d) => new RegExp(`(^|\\.)${d.replace(/[.]/g, '\\.')}$`)),
  /^(www\.)?comune\.[a-z0-9-]+(\.[a-z]{2})?\.it$/,
  /(^|\.)iso\.org$/, /(^|\.)cen\.eu$/, /(^|\.)cencenelec\.eu$/,
];

export function dominioAmmesso(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && AMMESSI.some((re) => re.test(u.hostname.toLowerCase()));
  } catch {
    return false;
  }
}

const ENTITA = {
  nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”',
  lsquo: "'", rsquo: "'", agrave: 'à', egrave: 'è', eacute: 'é', igrave: 'ì', ograve: 'ò', ugrave: 'ù',
  Agrave: 'À', Egrave: 'È', Eacute: 'É', euro: '€', deg: '°', ordm: 'º', ordf: 'ª', ndash: '-', hellip: '...',
};

export function htmlInTesto(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|p|div|tr|li|h\d)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-zA-Z]+);/g, (m, n) => ENTITA[n] ?? m)
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

// Forma di confronto: minuscole, apostrofi e virgolette uguali, accenti scritti con
// l'apostrofo («attivita'») portati all'accento, spazi e doppie parentesi di
// Normattiva («((testo modificato))») tolti.
export function forma(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”«»„]/g, '"')
    .replace(/[àáèéìíòóùú]/g, (c) => ({ à: "a'", á: "a'", è: "e'", é: "e'", ì: "i'", í: "i'", ò: "o'", ó: "o'", ù: "u'", ú: "u'" })[c])
    .replace(/\(\(|\)\)/g, ' ')
    .replace(/[\s\u00a0]+/g, ' ')
    .replace(/\s+([,.;:)])/g, '$1')
    .replace(/\(\s+/g, '(')
    .replace(/'\s+/g, "'")
    .trim();
}

export function contiene(testo, citazione) {
  const c = forma(citazione).replace(/[.;,:]$/, '');
  if (c.length < 20) return false;
  const t = forma(testo);
  // Nei PDF le parole si spezzano a fine riga: «autoriz- zazione».
  const unito = (x) => x.replace(/-\s?/g, '');
  return t.includes(c) || unito(t).includes(unito(c));
}

function testoPdf(buf) {
  const f = path.join(os.tmpdir(), `fonte-${process.pid}-${Date.now()}.pdf`);
  try {
    fs.writeFileSync(f, buf);
    return execFileSync('pdftotext', [f, '-'], { maxBuffer: 64 * 1024 * 1024 }).toString('utf-8');
  } catch {
    return null; // pdftotext assente o PDF di sole immagini
  } finally {
    fs.rmSync(f, { force: true });
  }
}

const TESTATE = {
  'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36',
  accept: 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8',
  'accept-language': 'it-IT,it;q=0.9',
};

// Restituisce { testo } oppure { errore }. Segue i reindirizzamenti portandosi dietro
// i cookie: senza, alcune banche dati di leggi rispondono con una pagina vuota.
// «poi», se c'è, riceve l'HTML e può indicare una seconda pagina da aprire nella
// stessa sessione; il testo della prima torna in «prima».
export async function scarica(url, { tentativi = 2, attesaMs = 45000, poi } = {}) {
  let errore = 'sconosciuto';
  for (let t = 0; t < tentativi; t++) {
    if (t) await new Promise((r) => setTimeout(r, 4000));
    try {
      const biscotti = new Map();
      let dove = url;
      let prima;
      for (let salto = 0; salto < 8; salto++) {
        const res = await fetch(dove, {
          redirect: 'manual',
          signal: AbortSignal.timeout(attesaMs),
          headers: { ...TESTATE, ...(biscotti.size ? { cookie: [...biscotti].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) },
        });
        for (const c of res.headers.getSetCookie?.() ?? []) {
          const [kv] = c.split(';');
          const i = kv.indexOf('=');
          if (i > 0) biscotti.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim());
        }
        if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
          dove = new URL(res.headers.get('location'), dove).href;
          continue;
        }
        if (!res.ok) { errore = `risposta ${res.status}`; break; }
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 25 * 1024 * 1024) { errore = 'documento troppo grande'; break; }
        if (buf.subarray(0, 5).toString() === '%PDF-') {
          const testo = testoPdf(buf);
          if (testo && testo.trim().length > 200) return { testo, tipo: 'pdf' };
          errore = 'PDF non leggibile';
          break;
        }
        const tipo = res.headers.get('content-type') || '';
        const latino = /charset=(iso-8859-1|windows-1252)/i.test(tipo) || /<meta[^>]+charset=["']?(iso-8859-1|windows-1252)/i.test(buf.subarray(0, 2000).toString('latin1'));
        const html = latino ? new TextDecoder('windows-1252').decode(buf) : buf.toString('utf-8');
        const testo = htmlInTesto(html);
        const seconda = poi && !prima ? poi(html) : null;
        if (seconda) {
          prima = testo;
          dove = new URL(seconda, dove).href;
          continue;
        }
        if (testo.length > 200) return { testo, tipo: 'html', prima };
        errore = 'pagina vuota';
        break;
      }
    } catch (e) {
      errore = e.name === 'TimeoutError' ? 'tempo scaduto' : String(e.cause?.code || e.message).slice(0, 120);
    }
  }
  return { errore };
}

// Un articolo di legge nel testo oggi in vigore, da Normattiva. La pagina di un atto
// intero contiene solo il primo articolo, e un articolo inesistente apre l'articolo 1:
// per questo si chiede un articolo alla volta e si controlla quale si è aperto.
const nudo = (x) => String(x).toLowerCase().replace(/[^a-z0-9]/g, '');

// Le note sono in ordine di data: contano le ultime.
export function ultimeNote(note, massimo) {
  const pezzi = String(note || '').split(/(?=AGGIORNAMENTO\b)/);
  let out = '';
  while (pezzi.length && out.length + pezzi.at(-1).length <= massimo) out = pezzi.pop() + out;
  return out || String(note || '').slice(-massimo);
}

export async function apriNorma({ urn, articolo, comma = '' }) {
  const u = String(urn).trim().replace(/~.*$/, '');
  const n = nudo(articolo);
  const c = nudo(comma);
  if (!/^urn:nir:[a-z.]+:[a-z.]+:\d{4}(-\d\d-\d\d)?;\d+(:\d+)?$/.test(u) || !/^\d+[a-z]*$/.test(n) || (c && !/^\d+([ -]?[a-z]+)?$/i.test(String(comma).trim()))) return { errore: 'riferimento scritto male' };
  const url = `https://www.normattiva.it/uri-res/N2Ls?${u}~art${n}${c ? `-com${c}` : ''}`;
  // Gli articoli con centinaia di commi sono divisi in pagine: si apre quella giusta.
  const pagina = (html) => {
    const m = [...html.matchAll(/showArticle\('([^']+)'[^>]*>\s*(\d+[a-z -]*) \(commi (\d+)-(\d+)\)/g)]
      .find((x) => nudo(x[2]) === n && parseInt(c, 10) >= Number(x[3]) && parseInt(c, 10) <= Number(x[4]));
    return m ? m[1].replace(/&amp;/g, '&') : null;
  };
  const r = await scarica(url, c ? { poi: pagina } : {});
  if (!r.testo) return { url, errore: r.errore };
  const nome = (r.prima ?? r.testo).split('\n')[0].replace(/ - Normattiva.*/, '').trim();
  const numero = u.match(/;(\d+)/)[1];
  const anno = u.match(/:(\d{4})/)[1];
  if (!new RegExp(`${anno}, n\\. ${numero}$`).test(nome)) return { url, errore: 'si è aperto un altro atto' };
  let testo;
  if (c) {
    // Si tiene il comma chiesto con quelli che seguono.
    const i = r.testo.search(new RegExp(`\\n[\\s(]*${String(comma).trim()}\\.\\s`));
    if (i < 0) return { url, errore: 'comma non trovato' };
    testo = r.testo.slice(i, i + 6000);
  } else {
    // L'ultima occorrenza: prima viene l'indice laterale, che elenca tutti gli articoli.
    const titolo = [...r.testo.matchAll(/\n[\s(]*Art(?:icolo|\.)? *(\d+(?:[ -]*(?:bis|ter|quater|[a-z]+ies))?)[ .)]*(?=\n(?!\s*(?:art\.|orig\.|agg\.)))/gi)].filter((m) => nudo(m[1]) === n).at(-1);
    if (!titolo) return { url, errore: 'articolo non trovato' };
    testo = r.testo.slice(titolo.index);
  }
  testo = testo.replace(/\n(articolo precedente|articolo successivo|approfondimenti|atti aggiornati)(\n[\s\S]*)?$/i, '').trim();
  // Le note in fondo dicono se importi e parole sono cambiati: servono a chi legge, ma
  // non sono il testo della legge e non si citano.
  const taglio = testo.search(/\n[-\s]*AGGIORNAMENTO\b/);
  const note = taglio > 0 ? testo.slice(taglio).replace(/\s*\n\s*/g, ' ').trim() : '';
  if (taglio > 0) testo = testo.slice(0, taglio).trim();
  if (/^.{0,200}(ARTICOLO ABROGATO|PROVVEDIMENTO ABROGATO)/s.test(testo)) return { url, errore: 'articolo abrogato' };
  return { url, testo, note, atto: `${nome.charAt(0)}${nome.slice(1).replace(/^[A-Z' -]+/, (x) => x.toLowerCase())}, art. ${articolo}` };
}

// Il comma in cui sta una citazione, letto dal testo dell'articolo.
export function commaDi(testo, citazione) {
  const pezzi = testo.split(/\n[\s(]*(?=\d{1,4}(?:-[a-z]+)?\.\s)/);
  const p = pezzi.find((x) => /^\d/.test(x) && contiene(x, citazione));
  return p ? p.match(/^[\da-z-]+/)[0] : '';
}

// Passaggi di un documento lungo che parlano del tema: finestre attorno alle parole
// cercate, unite quando si toccano, fino al limite di caratteri.
export function passaggi(testo, parole, limite = 14000) {
  if (testo.length <= limite) return testo;
  const basso = testo.toLowerCase();
  const finestre = [];
  for (const p of parole.map((x) => x.toLowerCase()).filter((x) => x.length > 3)) {
    for (let i = basso.indexOf(p), n = 0; i >= 0 && n < 12; i = basso.indexOf(p, i + p.length), n++) {
      finestre.push([Math.max(0, i - 500), Math.min(testo.length, i + 1100)]);
    }
  }
  if (!finestre.length) return testo.slice(0, limite);
  finestre.sort((a, b) => a[0] - b[0]);
  const unite = [finestre[0]];
  for (const [a, b] of finestre.slice(1)) {
    const u = unite[unite.length - 1];
    if (a <= u[1]) u[1] = Math.max(u[1], b);
    else unite.push([a, b]);
  }
  let out = '';
  for (const [a, b] of unite) {
    if (out.length + (b - a) > limite) break;
    out += `${out ? '\n[...]\n' : ''}${testo.slice(a, b)}`;
  }
  return out || testo.slice(unite[0][0], unite[0][0] + limite);
}
