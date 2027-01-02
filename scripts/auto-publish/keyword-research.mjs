#!/usr/bin/env node
// Raccoglie le ricerche vere su Google (suggerimenti automatici) e toglie quelle a
// cui il sito risponde già. Il tema lo sceglie poi generate-article.mjs, leggendo
// «allCandidates» insieme all'elenco delle guide pubblicate.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '../..');

// Seed keyword (head terms del settore)
const SEED_KEYWORDS = [
  'case mobili usate',
  'casa mobile usata',
  'mobil home usato',
  'casette mobili usate',
  'casa mobile',
  'case mobili',
  'casa mobile residenza',
  'casa mobile prezzi',
  'casa mobile permessi',
  'casa mobile campeggio',
  'casa mobile terreno',
  'mobil home',
  'roulotte casa mobile',
  'casa mobile inverno',
  'casa mobile vivere',
  'comprare casa mobile',
  'vendere casa mobile usata',
  'casa mobile normativa',
  // Domande pratiche poco coperte, con fonti ufficiali su cui appoggiarsi.
  'casa mobile tasse',
  'casa mobile imu',
  'casa mobile assicurazione',
  'casa mobile passaggio di proprietà',
  'casa mobile eredità',
  'casa mobile documenti',
  'casa mobile targa',
  'casa mobile smaltimento',
  'casa mobile allaccio',
  'casa mobile gas',
  'casa mobile riscaldamento',
  'casa mobile spese annuali',
  'contratto piazzola campeggio',
  'piazzola campeggio annuale',
  'vendere casa mobile in campeggio',
];

// Modificatori query high-intent
const oggiUtc = new Date();
const ANNO = String(oggiUtc.getUTCFullYear() + (oggiUtc.getUTCMonth() === 11 ? 1 : 0));
const MODIFIERS = [
  'come', 'quando', 'dove', 'quanto', 'perché', 'quale',
  'migliore', 'opinioni',
  'prezzi', 'costi', 'costo',
  'usate', 'usata',
  ANNO, 'normativa', 'permessi',
  'vivere', 'abitare', 'residenza',
  'campeggio', 'terreno', 'agricolo',
  'piazzola', 'subentro',
  'truffa', 'truffe', 'errori', 'attenzione',
  'manutenzione', 'isolamento', 'inverno',
  'nuova', 'differenza',
];

// Sei modificatori per uscita, a rotazione: in sei uscite passano tutti.
const PER_USCITA = 6;
const giro = Math.floor(Date.now() / (3.5 * 86400000)) % Math.ceil(MODIFIERS.length / PER_USCITA);
const MODIFICATORI = MODIFIERS.slice(giro * PER_USCITA, (giro + 1) * PER_USCITA);

// Altre lingue, Paesi stranieri, portali e rivenditori: non sono temi per il sito.
const ESCLUSE = /\b(vendre|occasion|segunda|mano|venta|lac|sale|used|for|second|gebraucht|kaufen|mieten|croazia|slovenia|spagna|francia|austria|grecia|albania|svizzera|subito|kijiji|ebay|facebook|amazon|immobiliare|idealista|autoscout|bakeca|wallapop|vinted|ikea|leroy|merlin|abitare case|cr abitare)\b/i;

// ─── Google Suggest API (gratis, no key) ─────────────────────────────
async function googleSuggest(query) {
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&hl=it&gl=it&q=${encodeURIComponent(query)}`;
  try {
    const res = await fetch(url);
    const data = await res.json();
    return data[1] || [];
  } catch (e) {
    return [];
  }
}

// ─── Articoli già pubblicati (per evitare duplicati) ─────────────────
function getPublishedSlugs() {
  const articoliDir = path.join(projectRoot, 'src/content/articoli');
  const slugs = new Set();
  if (fs.existsSync(articoliDir)) {
    for (const f of fs.readdirSync(articoliDir)) {
      if (f.endsWith('.mdx')) slugs.add(f.replace('.mdx', ''));
    }
  }
  return slugs;
}

// Slug di articoli uniti in un altro con un 301: la keyword resta coperta anche
// se il file non c'è più, altrimenti la ricerca la riproporrebbe da capo.
// Solo percorsi /pillar/slug: quelli a un livello (/case-mobili-usate) sono
// vecchie pagine generiche e bloccherebbero quasi ogni candidato.
function getMergedSlugs() {
  const file = path.join(projectRoot, 'public/_redirects');
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf-8').split('\n')
    .map((l) => l.match(/^\/[a-z0-9-]+\/([a-z0-9-]+)\s+\/\S+\s+301\s*$/)?.[1])
    .filter(Boolean);
}

function getPublishedKeywords() {
  const articoliDir = path.join(projectRoot, 'src/content/articoli');
  const keywords = new Set();
  if (fs.existsSync(articoliDir)) {
    for (const f of fs.readdirSync(articoliDir)) {
      if (!f.endsWith('.mdx')) continue;
      const content = fs.readFileSync(path.join(articoliDir, f), 'utf-8');
      const m = content.match(/^focusKeyword:\s*"([^"]+)"$/m);
      if (m) keywords.add(m[1].toLowerCase());
    }
  }
  return keywords;
}

// ─── Score di una keyword candidate ──────────────────────────────────
function scoreKeyword(kw, publishedNormSets) {
  // ESCLUSIONE SECCA se già coperto (slug O focusKeyword, forme normalizzate).
  // La vecchia penalità -50 lasciava il doppione in classifica e poteva
  // comunque vincere il pick (successo il 20/08 con "quanto costa una casa
  // mobile usata" ≈ articolo esistente quanto-costa-casa-mobile-usata).
  if (isDuplicateOfPublished(kw, publishedNormSets)) return -100;
  if (ESCLUSE.test(kw)) return -100;

  let score = 0;
  // Long-tail (3+ parole) → meno competition, più intent
  const wordCount = kw.split(/\s+/).length;
  if (wordCount >= 3) score += 20;
  if (wordCount >= 4) score += 15;
  // Contiene modificatore high-intent
  if (/come|quanto|dove|quando|perché|quale|migliore|prezzi|costi|usate?|20\d\d|normativa|permessi|vivere|residenza|campeggio|terreno|truffa|errori|attenzione|manutenzione|isolamento|inverno|nuova|differenza/i.test(kw)) score += 15;
  // Contiene "casa mobile" o "case mobili" o "mobil home" (rilevante)
  if (/casa\s+mobile|case\s+mobili|mobil[\s-]home|casette\s+mobili|piazzola/i.test(kw)) score += 25;
  else return -100;
  return score;
}

// Un candidato è doppione se il set di token più piccolo è contenuto nell'altro
// (stopword escluse): "quanto costa UNA casa mobile usata" ≡ "quanto-costa-casa-mobile-usata".
function isDuplicateOfPublished(kw, publishedNormSets) {
  const kwTokens = normalizeKwTokens(kw);
  if (kwTokens.size === 0) return false;
  for (const pubTokens of publishedNormSets) {
    if (pubTokens.size === 0) continue;
    const [small, big] = kwTokens.size <= pubTokens.size ? [kwTokens, pubTokens] : [pubTokens, kwTokens];
    if ([...small].every((t) => big.has(t))) return true;
  }
  return false;
}

// Riduce le varianti morfologiche italiane a una forma canonica per il dedup.
// Le stopword vengono scartate: articoli e preposizioni non distinguono le query.
const STOPWORDS = new Set([
  'il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'uno', 'una',
  'di', 'a', 'da', 'in', 'con', 'su', 'per', 'tra', 'fra', 'e', 'o',
  'del', 'dello', 'della', 'dei', 'degli', 'delle',
  'al', 'allo', 'alla', 'ai', 'agli', 'alle',
  'dal', 'dallo', 'dalla', 'dai', 'dagli', 'dalle',
  'nel', 'nello', 'nella', 'nei', 'negli', 'nelle',
  'sul', 'sullo', 'sulla', 'sui', 'sugli', 'sulle',
  // Ausiliari: "dove posso metterla" e "dove si possono mettere" sono la stessa domanda.
  'si', 'posso', 'puo', 'può', 'possono',
]);

function normalizeKwTokens(kw) {
  const canon = {
    case: 'casa', mobili: 'mobile', usate: 'usata', usati: 'usato',
    casette: 'casa', casetta: 'casa',
    prezzi: 'prezzo', costi: 'costo', costa: 'costo', costano: 'costo',
    vendite: 'vendita', occasioni: 'occasione',
    // Collocazione: tutte le forme chiedono la stessa cosa.
    metterla: 'mettere', metterle: 'mettere', installare: 'mettere', installarla: 'mettere',
    installarle: 'mettere', collocare: 'mettere', collocarla: 'mettere', posizionare: 'mettere',
    posizionarla: 'mettere', piazzare: 'mettere', piazzarla: 'mettere',
  };
  return new Set(
    kw.toLowerCase().split(/[\s-]+/).filter(Boolean)
      .filter((t) => !STOPWORDS.has(t))
      .map((t) => canon[t] ?? t)
  );
}

// Set normalizzati di TUTTO ciò che è già pubblicato: focusKeyword (solo gli
// articoli auto-generati ce l'hanno) + SLUG dei file (li hanno tutti e 78).
// Il bug del 20/08: il dedup guardava solo focusKeyword, presente in 18
// articoli su 78 — quelli storici erano invisibili al controllo.
function getPublishedNormSets() {
  const sets = [];
  for (const pubKw of getPublishedKeywords()) sets.push(normalizeKwTokens(pubKw));
  for (const slug of getPublishedSlugs()) sets.push(normalizeKwTokens(slug));
  for (const slug of getMergedSlugs()) sets.push(normalizeKwTokens(slug));
  return sets;
}

// ─── Pipeline principale ─────────────────────────────────────────────
async function main() {
  console.log('🔍 Keyword research week ' + new Date().toISOString().slice(0, 10));
  console.log('');

  const published = getPublishedNormSets();
  console.log(`Articoli già pubblicati: ${published.length} forme coperte (focusKeyword + slug)\n`);

  // 1. Espandi seeds
  const candidates = new Map(); // kw → score
  console.log('📥 Fetching Google Suggest per ' + SEED_KEYWORDS.length + ' seeds...');

  for (const seed of SEED_KEYWORDS) {
    // «mobil home» con un modificatore porta quasi solo ricerche francesi e spagnole.
    const domande = [seed, ...(seed.startsWith('mobil home') ? [] : MODIFICATORI.map((mod) => `${seed} ${mod}`))];
    for (const s of (await Promise.all(domande.map(googleSuggest))).flat()) {
      const score = scoreKeyword(s, published);
      if (score > 0 && (candidates.get(s) ?? 0) < score) candidates.set(s, score);
    }
    process.stdout.write('.');
  }
  console.log('\n');

  // 2. Fino a 60 ricerche. Le varianti della stessa domanda contano una volta sola.
  const viste = new Set();
  const ranked = [...candidates.entries()]
    .sort((a, b) => b[1] - a[1])
    .filter(([kw]) => {
      const chiave = [...normalizeKwTokens(kw)].sort().join(' ');
      return !viste.has(chiave) && viste.add(chiave);
    })
    .slice(0, 60);
  if (!ranked.length) throw new Error('nessuna ricerca raccolta: i suggerimenti di Google non hanno risposto');

  console.log(`✅ ${ranked.length} ricerche su ${candidates.size} raccolte:\n`);
  for (const [kw, score] of ranked) console.log(`   [${score}]  ${kw}`);

  // chosenKeyword, slug e pillar li riempie generate-article.mjs quando pubblica.
  const result = { week: new Date().toISOString().slice(0, 10), allCandidates: ranked.map(([kw, score]) => ({ kw, score })) };
  fs.writeFileSync(path.join(projectRoot, 'scripts/auto-publish/last-research.json'), `${JSON.stringify(result, null, 2)}\n`);
  console.log('\n💾 Salvato in scripts/auto-publish/last-research.json');
}

main().catch(e => { console.error('ERROR:', e); process.exit(1); });
