// Controlli meccanici sull'articolo: non giudicano lo stile, fermano ciò che non
// deve mai uscire (cifre senza fonte, link sbagliati, nomi e parole vietate).
// «bloccanti» impedisce la pubblicazione, «avvisi» va al revisore.

import { dominioAmmesso, forma } from './fonti.mjs';

// ─── Numeri ──────────────────────────────────────────────────────────
const UNITA = ['', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove'];
const DECINE = ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'];
function inLettere(n) {
  if (n < 20) return UNITA[n];
  if (n < 100) {
    const d = DECINE[Math.floor(n / 10)];
    const u = n % 10;
    return (u === 1 || u === 8 ? d.slice(0, -1) : d) + UNITA[u];
  }
  const c = Math.floor(n / 100);
  const resto = inLettere(n % 100);
  return (c === 1 ? '' : UNITA[c]) + (/^o/.test(resto) ? 'cent' : 'cento') + resto;
}
const PAROLE_NUMERO = new Map();
for (let n = 2; n < 1000; n++) PAROLE_NUMERO.set(inLettere(n), n);
for (let n = 2; n < 1000; n++) PAROLE_NUMERO.set(`${inLettere(n)}mila`, n * 1000);
for (const d of DECINE.slice(2)) PAROLE_NUMERO.set(`${d}tré`, PAROLE_NUMERO.get(d) + 3);
PAROLE_NUMERO.set('mille', 1000).set('milione', 1e6).set('miliardo', 1e9);

const SCALA = [[/^\s*mila\b/, 1e3], [/^\s*(milion[ei]|mln)\b/, 1e6], [/^\s*(miliard[oi]|mld)\b/, 1e9]];

// Di che cosa è la misura: «10 giorni» non si dimostra con «art. 10».
const MESI = 'gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre';
const GENERI = [
  ['euro', /^(€|euro\b)/], ['percento', /^(%|per ?cento\b)/], ['giorno', /^giorn[oi]\b/], ['settimana', /^settiman[ae]\b/],
  ['mese', /^mes[ei]\b/], ['anno', /^ann[oi]\b/], ['ora', /^or[ae]\b/], ['minuto', /^minut[oi]\b/], ['mq', /^(m²|mq\b|metri quadr)/],
  ['cm', /^(cm\b|centimetr)/], ['mm', /^(mm\b|millimetr)/], ['km', /^(km\b|chilometr)/], ['m', /^(m\b|metr[oi]\b)/], ['kg', /^(kg\b|chil[oi]\b)/],
  ['quintale', /^quintal[ei]\b/], ['tonnellata', /^(t\b|tonnellat[ae]\b)/], ['litro', /^litr[oi]\b/], ['grado', /^(°|grad[oi]\b)/],
  ['volt', /^(v\b|volt\b)/], ['ampere', /^(a\b(?=[.,;)]|$)|ampere\b)/], ['kw', /^(kw|kilowatt)/], ['volta', /^volt[ae]\b/],
  ['data', new RegExp(`^(${MESI})\\b`)],
];
const LEGGE_PRIMA = /(\bartt?\.|\barticol[oi]|\bcomm[ai]|\blettera|\blett\.|\bnn?\.|\bd\.?\s?p\.?\s?r\.?|\bd\.?\s?l\.?|\bd\.?\s?lgs\.?|\bd\.?\s?m\.?|\blegge(?: regionale| provinciale)?|\bl\.(?:\s?r\.|\s?p\.)?|\bdecreto(?:[- ](?:legge|legislativo|ministeriale))?|\bcirc(?:olare|\.)|\bvoce)\s*$|[;~/]$|\b[a-z]\.$/i;

function genereDi(prima, dopo, valore) {
  const d = dopo.toLowerCase().replace(/^\s+/, '').replace(/^(mila|milion[ei]|mln|miliard[oi]|mld)\b\s*(di\s+)?/, '');
  if (/(€|\beuro)\s*$/i.test(prima)) return 'euro';
  const g = GENERI.find(([, re]) => re.test(d))?.[0];
  if (g) return g;
  if (LEGGE_PRIMA.test(prima) || /^\/\d/.test(dopo) || /^-(bis|ter|quater|[a-z]+ies)\b/i.test(dopo)) return 'legge';
  if (valore >= 1900 && valore < 2100 && Number.isInteger(valore)) return 'data';
  return 'altro';
}

// Numeri di un testo italiano con la loro misura: «1.500 €», «2,55 m», «novanta giorni».
export function numeriIn(testo) {
  const t = String(testo ?? '').replace(/(\d)[\u00a0\u202f](?=\d{3}(?!\d))/g, '$1.');
  const out = [];
  const metti = (valore, scritto, i) => {
    const prima = t.slice(Math.max(0, i - 40), i);
    const dopo = t.slice(i + scritto.length, i + scritto.length + 24);
    const scala = SCALA.find(([re]) => re.test(dopo.toLowerCase()))?.[1] ?? 1;
    out.push({ valore: valore * scala, scritto, prima, dopo, i, fine: i + scritto.length, genere: genereDi(prima, dopo, valore * scala) });
  };
  for (const m of t.matchAll(/\d+(?:[.,]\d+)*/g)) {
    const v = Number(m[0].replace(/\.(?=\d{3}(?!\d))/g, '').replace(',', '.'));
    for (const p of Number.isFinite(v) ? [v] : m[0].split(/[.,]/).map(Number)) metti(p, m[0], m.index);
  }
  for (const m of t.toLowerCase().matchAll(/[a-zàèéìòù]+/g)) {
    if (!PAROLE_NUMERO.has(m[0])) continue;
    if (/^mili/.test(m[0]) && !/\bun\s*$/i.test(t.slice(Math.max(0, m.index - 6), m.index))) continue;
    if (m[0] === 'cento' && /\bper\s*$/i.test(t.slice(Math.max(0, m.index - 6), m.index))) continue;
    metti(PAROLE_NUMERO.get(m[0]), t.slice(m.index, m.index + m[0].length), m.index);
  }
  out.sort((a, b) => a.i - b.i);
  // «da 794 a 3.206 euro», «900-1.800 €»: la misura sta solo sul secondo numero.
  for (let k = out.length - 2; k >= 0; k--) {
    const fra = t.slice(out[k].fine, out[k + 1].i);
    if (out[k].genere === 'altro' && /^\s*(-|–|\/|a|e|o|ed|ai|agli|fino a|oppure)\s*(€\s*)?$/i.test(fra)) out[k].genere = out[k + 1].genere;
  }
  // «articoli 6 e 9», «commi 1, 2 e 3»: il riferimento sta solo sul primo.
  for (let k = 1; k < out.length; k++) {
    if (out[k].genere === 'altro' && out[k - 1].genere === 'legge' && /^\s*(,|e|o|,\s*e)\s*$/.test(t.slice(out[k - 1].fine, out[k].i))) out[k].genere = 'legge';
  }
  // Le parole piccole contano solo con una misura: «sei mesi» sì, «se sei già residente» no.
  return out.filter((n) => /\d/.test(n.scritto) || n.genere !== 'altro' || (n.valore > 12 && !['venti', 'mille', 'cento'].includes(n.scritto.toLowerCase())));
}

// Conteggi innocui: «3 cose da guardare», «2 passi».
const innocuo = (n) => n.genere === 'altro' && n.valore <= 12 && Number.isInteger(n.valore);
const RIFERIMENTO = ['legge', 'data'];
const sostiene = (fatto, n) =>
  fatto.valore === n.valore &&
  (fatto.genere === n.genere ||
    (RIFERIMENTO.includes(fatto.genere) && RIFERIMENTO.includes(n.genere)) ||
    // Nelle tabelle la misura sta nell'intestazione e il numero resta nudo.
    (fatto.genere === 'altro' && !innocuo(fatto) && !RIFERIMENTO.includes(n.genere)) ||
    (n.genere === 'altro' && !RIFERIMENTO.includes(fatto.genere)));

// I numeri di un testo che nessuna delle fonti sostiene, con la stessa misura.
export const senzaFonte = (testo, fonti) => {
  const noti = fonti.flatMap((f) => numeriIn(f));
  return numeriIn(testo).filter((n) => !innocuo(n) && !noti.some((f) => sostiene(f, n)));
};

// ─── Parole e forme vietate ──────────────────────────────────────────
// Ogni esperienza raccontata e ogni numero di sentenza sarebbe inventato.
const ESPERIENZE = /\b(che|qui) trovo\b|\b(ho|abbiamo) (visto|seguito|ispezionato|gestito|montato|venduto|comprato)\b|\bvedo (spesso|ogni|ancora|ripeter)|\bcapita spesso\b|\b(da|dopo|in) (vent.anni|20 anni|anni) (di|nel|a|che) (cantiere|mestiere|lavoro|settore|sopralluoghi|esperienza)|\bda vent.anni\b|\b(miei|nostri) clienti\b|\bun mio cliente\b|\bmia esperienza\b|secondo l.analisi di case ?mobili ?usate|\b(nostra|nostre) (analisi|ricerca|indagine)\b/i;
const SENTENZE = /\b(?:sentenz[ae]|sent\.|(?:la|una|questa|stessa|recente) pronuncia|Cons(?:iglio|\.) (?:di )?Stato|TAR|T\.A\.R\.|Cassazione)(?:[^.\n]|\b(?:n|nn|sez|sent|Cass|Cons|Civ|Pen)\.){0,60}?(?<!\b(?:DPR|D\.P\.R\.|DL|D\.L\.|legge|legge regionale|legge provinciale|L\.R\.|L\.P\.|L\.|D\.\s?Lgs\.?|decreto|DM|D\.M\.)\s*(?:nn?\.\s*)?)(?<![\d/])\d{2,5}\/(?:19|20)\d{2}\b/i;
const VIETATE = [
  [/\u2014|\u2013\s/, 'trattino lungo'],
  [/\brumor[ei]\b/i, 'parola vietata'],
  [/\p{Extended_Pictographic}/u, 'emoji'],
  [/\bdecreto casa\b/i, 'espressione «Decreto Casa»'],
  [/\b(subito\.it|kijiji|ebay|immobiliare\.it|idealista|facebook|marketplace|amazon|caravanonline|mobilhome\.it|autoscout|bakeca|wallapop|vinted|casa\.it)\b/i, 'portale o rivenditore nominato'],
  [/\b(nessuna garanzia|senza alcuna garanzia)\b/i, 'garanzia negata'],
  [/\b(gli esperti|studi|ricerche) (dicono|dimostrano|confermano|recenti)/i, 'fonte vaga'],
  [/\b(in questa guida (vedremo|scoprirai|ti spieg)|in questo articolo|in conclusione|è importante (notare|ricordare)|scopri (come|tutto|qui)|non perdere|clicca qui)\b/i, 'formula vuota'],
  [/\b(prossimamente|a breve pubblicheremo|in arrivo una guida|pubblicheremo)\b/i, 'promessa di contenuti'],
  [/\b(Comun[ei]) (più |meno )?(favorevol[ei]|tollerant[ei]|severi|permissivi)\b/i, 'Comuni favorevoli o severi'],
];

// ─── Articolo ────────────────────────────────────────────────────────
export const nudo = (s) => String(s ?? '').replace(/&nbsp;|&#\d+;/g, ' ').replace(/\]\([^)]*\)/g, ']').replace(/<[^>]+>/g, ' ').replace(/\|/g, ' ; ').replace(/[*[\]#]/g, ' ').replace(/&lt;/g, '<').replace(/\s+/g, ' ').trim();
export const contaParole = (s) => nudo(s).split(' ').filter((p) => /[\p{L}\d]/u.test(p)).length;

export function campi(a) {
  return [
    ['titolo', a.titolo], ['sottotitolo', a.sottotitolo], ['metaDescription', a.metaDescription], ['tldr', a.tldr], ['body', a.body],
    ...a.faq.flatMap((f, i) => [[`faq.${i}.domanda`, f.domanda], [`faq.${i}.risposta`, f.risposta]]),
  ];
}

const linkMarkdown = (s) => [...String(s ?? '').matchAll(/\[([^\]]*)\]\(([^)\s]+)\)/g)].map((m) => ({ testo: m[1], url: m[2] }));
const linkHtml = (s) => [...String(s ?? '').matchAll(/<a href="([^"]+)">(.*?)<\/a>/g)].map((m) => ({ testo: m[2], url: m[1] }));

export function controlla(a, { fatti, indirizzi, titoli = [], pillar, oggi = new Date() }) {
  const bloccanti = [];
  const avvisi = [];
  const no = (campo, testo) => bloccanti.push(`${campo}: ${testo}`);
  const tra = (campo, n, min, max, cosa) => { if (n < min || n > max) no(campo, `${n} ${cosa}, ammessi da ${min} a ${max}`); };

  tra('titolo', a.titolo.length, 30, 65, 'caratteri');
  tra('sottotitolo', a.sottotitolo.length, 60, 280, 'caratteri');
  tra('metaDescription', a.metaDescription.length, 115, 160, 'caratteri');
  tra('tldr', nudo(a.tldr).length, 120, 520, 'caratteri');
  tra('body', contaParole(a.body), 800, 2300, 'parole');
  tra('faq', a.faq.length, 5, 8, 'domande');
  if (!/<strong>/.test(a.tldr)) no('tldr', 'manca il punto che decide in <strong>');
  const h2 = a.body.match(/^## .+$/gm) || [];
  tra('body', h2.length, 4, 9, 'titoli H2');
  if (/^# /m.test(a.body)) no('body', 'titolo H1 nel testo');
  if (titoli.some((t) => forma(t) === forma(a.titolo))) no('titolo', 'già usato da un’altra guida');
  for (const [i, f] of a.faq.entries()) {
    if (!/\?$/.test(f.domanda.trim())) no(`faq.${i}.domanda`, 'non è una domanda');
    tra(`faq.${i}.risposta`, contaParole(f.risposta), 15, 110, 'parole');
  }

  // HTML: nei campi del frontmatter solo <strong>, <em> e <a>; nel corpo nessuno.
  for (const [k, v] of campi(a)) {
    const ammessi = k === 'body' ? /^$/ : /^(strong|em|a)$/;
    for (const m of String(v).matchAll(/<\/?([a-zA-Z][\w-]*)/g)) if (!ammessi.test(m[1])) no(k, `tag <${m[1]}> non ammesso`);
    if (k !== 'body' && /\*\*|\]\(/.test(v)) no(k, 'Markdown in un campo che vuole HTML');
    if (['titolo', 'sottotitolo', 'metaDescription'].includes(k) && /[<>*]/.test(v)) no(k, 'niente grassetti o tag qui');
    for (const [re, nome] of VIETATE) { const m = String(v).match(re); if (m) no(k, `${nome}: «${m[0].trim()}»`); }
    const e = String(v).match(ESPERIENZE); if (e) no(k, `esperienza raccontata: «${e[0]}»`);
    const s = nudo(v).match(SENTENZE); if (s) no(k, `numero di sentenza: «${s[0]}»`);
  }

  // Link scritti in un'altra forma sfuggirebbero al controllo degli indirizzi.
  for (const [k, v] of campi(a)) {
    const resto = k === 'body' ? v.replace(/\]\([^)\s]+\)/g, ']') : v.replace(/<a href="[^"]+">/g, '');
    const m = resto.match(/https?:\/\/\S*|\bwww\.\S*|<a\b[^>]*>?|\]\([^)]*\)|\]\s?\[|^\s*\[[^\]]+\]:.*$|!\[/im);
    if (m) no(k, `link o immagine in una forma non ammessa: «${m[0].slice(0, 60)}»`);
    if (k === 'body') continue;
    for (const t of ['strong', 'em', 'a']) {
      const quanti = (re) => (v.match(re) || []).length;
      if (quanti(new RegExp(`<${t}\\b`, 'g')) !== quanti(new RegExp(`</${t}>`, 'g'))) no(k, `tag <${t}> non chiuso`);
    }
  }

  // Link.
  const fontiAmmesse = new Set(fatti.map((f) => f.url));
  const link = campi(a).flatMap(([k, v]) => (k === 'body' ? linkMarkdown(v) : linkHtml(v)).map((l) => ({ ...l, campo: k })));
  const interni = link.filter((l) => l.url.startsWith('/'));
  const esterni = link.filter((l) => !l.url.startsWith('/'));
  for (const l of interni) if (!indirizzi.has(l.url.replace(/#.*$/, '') || '/')) no(l.campo, `pagina interna inesistente: ${l.url}`);
  for (const l of esterni) {
    if (!dominioAmmesso(l.url)) no(l.campo, `dominio non ammesso: ${l.url}`);
    else if (!fontiAmmesse.has(l.url)) no(l.campo, `link esterno che non viene dai fatti verificati: ${l.url}`);
  }
  for (const l of link) if (/^(qui|questo articolo|questa pagina|link|clicca.*)$/i.test(nudo(l.testo))) no(l.campo, `testo del link che non dice nulla: «${l.testo}»`);
  if (interni.filter((l) => l.campo === 'body').length < 3) no('body', 'meno di tre link interni');
  if (!interni.some((l) => l.url === `/${pillar}`)) no('body', `manca il link alla sezione /${pillar}`);
  if (!esterni.some((l) => l.campo === 'body')) no('body', 'manca almeno un link a una fonte verificata');
  for (const s of a.articoliCorrelati) if (![...indirizzi].some((u) => u.endsWith(`/${s}`))) no('articoliCorrelati', `guida inesistente: ${s}`);

  // Numeri: ognuno deve stare nei fatti verificati.
  const anno = oggi.getUTCFullYear();
  const fonti = [...fatti.flatMap((f) => [f.affermazione, f.citazione, f.citazione_2, f.atto].filter(Boolean)), `${anno}`, ...(oggi.getUTCMonth() === 11 ? [`${anno + 1}`] : [])];
  for (const [k, v] of campi(a)) {
    const testo = nudo(k === 'body' ? v.replace(/^\s*\d+\.\s+/gm, '') : v);
    for (const n of new Set(senzaFonte(testo, fonti).map((x) => `${x.prima.slice(-12)}${x.scritto}${x.dopo.slice(0, 12)}`.trim()))) no(k, `cifra che non sta nei fatti verificati: «${n}»`);
  }

  // Leggibilità: al revisore, non blocca.
  for (const p of a.body.split(/\n\s*\n/)) {
    if (/^\s*([-|#\d]|\*\s)/.test(p)) continue;
    const n = contaParole(p);
    if (n > 85) avvisi.push(`body: paragrafo di ${n} parole, da spezzare: «${nudo(p).slice(0, 60)}...»`);
  }
  // Ogni riga di un elenco è una frase a sé.
  for (const f of a.body.replace(/^\|.*$/gm, '').split('\n').flatMap((riga) => nudo(riga).split(/(?<=[.!?:])\s+/))) {
    const n = contaParole(f);
    if (n > 34) avvisi.push(`body: frase di ${n} parole: «${f.slice(0, 60)}...»`);
  }
  const apertura = contaParole(a.body.split(/^## /m)[0]);
  if (apertura > 110) avvisi.push(`body: apertura di ${apertura} parole prima del primo titolo, massimo 100`);
  if (apertura < 15) avvisi.push('body: manca l’apertura con la risposta prima del primo titolo');
  const chiave = forma(a.focusKeyword).split(' ').filter((p) => p.length > 3);
  if (!chiave.every((p) => forma(a.titolo).includes(p.slice(0, -1)))) avvisi.push('titolo: non contiene le parole cercate');
  if (!/^\s*(1\.|-|\*)\s/m.test(a.body)) avvisi.push('body: nessun elenco o procedura');

  return { bloccanti: [...new Set(bloccanti)], avvisi: avvisi.slice(0, 12) };
}

// ─── Pulizia e correzioni ────────────────────────────────────────────
// Nel corpo il grassetto è Markdown: un <strong> lasciato aperto romperebbe il sito.
// In MDX un «<» seguito da cifra o spazio e le graffe rompono la costruzione del sito.
const angoli = (s) => String(s ?? '').replace(/<(?![A-Za-z/])/g, '&lt;');

export function pulisci(a) {
  const html = (s) => angoli(s).trim();
  return {
    ...a,
    titolo: a.titolo.trim(), sottotitolo: a.sottotitolo.trim(), metaDescription: a.metaDescription.trim(),
    tldr: html(a.tldr),
    faq: a.faq.filter((f) => f.domanda.trim() && f.risposta.trim()).slice(0, 8).map((f) => ({ domanda: html(f.domanda), risposta: html(f.risposta) })),
    body: angoli(a.body.replace(/<\/?strong>/g, '**').replace(/<\/?em>/g, '*')).replace(/\{/g, '&#123;').replace(/\}/g, '&#125;').replace(/\n{3,}/g, '\n\n').trim(),
  };
}

// Applica modifiche {campo, da, a}: «da» deve comparire una volta sola nel campo.
export function applica(articolo, modifiche) {
  const a = structuredClone(articolo);
  const fallite = [];
  for (const m of modifiche) {
    const [k, i, sotto] = String(m.campo).split('.');
    const dove = k === 'faq' ? a.faq[Number(i)] : a;
    const chiave = k === 'faq' ? sotto : k;
    const attuale = dove?.[chiave];
    if (typeof attuale !== 'string' || !m.da || m.da === m.a) { fallite.push(m); continue; }
    const pezzi = attuale.split(m.da);
    if (pezzi.length !== 2) { fallite.push(m); continue; }
    dove[chiave] = pezzi.join(m.a);
  }
  return { articolo: a, fallite };
}
