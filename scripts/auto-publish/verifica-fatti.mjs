#!/usr/bin/env node
// Riapre online le fonti di fatti-verificati.json e controlla che ogni citazione ci
// sia ancora, parola per parola. Non modifica nulla.
//
// Uso:  node scripts/auto-publish/verifica-fatti.mjs          tutte le voci
//       node scripts/auto-publish/verifica-fatti.mjs id ...   solo quelle indicate
//
// Tre esiti: ok (frase ritrovata), cambiato (la pagina si apre ma la frase non c'è più,
// oppure l'articolo è stato abrogato: la norma va riletta), non raggiungibile (la pagina non si apre: la
// voce resta valida fino a 120 giorni dall'ultima verifica).
// Esce con 1 solo se almeno una voce è «cambiato».

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scarica, contiene, forma } from './lib/fonti.mjs';

const qui = path.dirname(fileURLToPath(import.meta.url));
export const ARCHIVIO = path.join(qui, 'fatti-verificati.json');
export const GIORNI_VALIDI = 120;

export const leggiArchivio = () => JSON.parse(fs.readFileSync(ARCHIVIO, 'utf-8'));

const giorniDa = (data) => Math.floor((Date.now() - Date.parse(data)) / 86400000);

export async function ricontrolla(fatti) {
  const pagine = new Map();
  const urls = [...new Set(fatti.filter((f) => !f.manuale).map((f) => f.url))];
  for (let i = 0; i < urls.length; i += 4) {
    await Promise.all(urls.slice(i, i + 4).map(async (u) => pagine.set(u, await scarica(u))));
  }
  return fatti.map((f) => {
    const eta = giorniDa(f.verificato);
    const fresco = eta <= GIORNI_VALIDI;
    if (f.manuale) return { id: f.id, esito: 'manuale', usabile: fresco, nota: `verificato a mano ${eta} giorni fa` };
    const p = pagine.get(f.url);
    if (!p?.testo) return { id: f.id, esito: 'non raggiungibile', usabile: fresco, nota: p?.errore || 'pagina vuota' };
    // Un articolo abrogato perde la rubrica: la pagina si apre, il titolo atteso non c'è più.
    if (!forma(p.testo).includes(forma(f.marcatore))) return { id: f.id, esito: 'cambiato', usabile: false, nota: 'il titolo atteso non c’è: articolo abrogato o pagina diversa' };
    const mancanti = [f.citazione, f.citazione_2].filter(Boolean).filter((c) => !contiene(p.testo, c));
    if (mancanti.length) return { id: f.id, esito: 'cambiato', usabile: false, nota: `frase non trovata: ${mancanti[0].slice(0, 90)}...` };
    return { id: f.id, esito: 'ok', usabile: true, nota: '' };
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const scelti = process.argv.slice(2);
  const { fatti } = leggiArchivio();
  const esiti = await ricontrolla(scelti.length ? fatti.filter((f) => scelti.includes(f.id)) : fatti);
  for (const e of esiti) console.log(`${e.esito.padEnd(18)} ${e.id}${e.nota ? `  (${e.nota})` : ''}`);
  const cambiati = esiti.filter((e) => e.esito === 'cambiato').length;
  console.log(`\n${esiti.filter((e) => e.esito === 'ok').length} su ${esiti.length} ritrovati online, ${cambiati} cambiati.`);
  process.exitCode = cambiati ? 1 : 0;
}
