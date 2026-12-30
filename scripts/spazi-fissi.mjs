#!/usr/bin/env node
// Tiene attaccati numero e unità («8.000 €», «30 mq») quando la riga va a capo.
//
// Gira DOPO generate-markdown (vedi package.json → "build") e tocca solo il testo
// dentro <body>: titoli h1-h6, script, stili, form e grafica restano identici, e
// così title, descrizioni, dati strutturati e versione Markdown.
// Non fa mai fallire il build: una pagina che non si legge resta com'è.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const SALTA = /^(script|style|textarea|select|svg|noscript|template|pre|code|h[1-6])$/;
const UNITA = /(\d) (?=(?:€|m²|mq|kg|km|cm|mm|m)(?![\p{L}\d]))/gu;

function lega(html) {
  const inizio = html.search(/<body[\s>]/);
  if (inizio < 0) return html;
  const pezzi = html.slice(inizio).split(/(<!--[\s\S]*?-->|<[^>]*>)/);
  let dentro = null;
  for (let i = 0; i < pezzi.length; i++) {
    const p = pezzi[i];
    if (i % 2) {
      const m = /^<(\/?)([a-z][a-z0-9]*)/i.exec(p);
      if (!m) continue;
      const tag = m[2].toLowerCase();
      if (dentro) { if (m[1] && tag === dentro) dentro = null; }
      else if (!m[1] && SALTA.test(tag) && !p.endsWith('/>')) dentro = tag;
    } else if (!dentro) pezzi[i] = p.replace(UNITA, '$1\u00a0');
  }
  return html.slice(0, inizio) + pezzi.join('');
}

let pagine = 0;
for (const f of fs.readdirSync(dist, { recursive: true })) {
  if (!f.endsWith('.html')) continue;
  const file = path.join(dist, f);
  try {
    const prima = fs.readFileSync(file, 'utf8');
    const dopo = lega(prima);
    if (dopo !== prima) { fs.writeFileSync(file, dopo); pagine++; }
  } catch (e) {
    console.warn(`[spazi-fissi] ${f}: ${e.message}`);
  }
}
console.log(`[spazi-fissi] ${pagine} pagine`);
