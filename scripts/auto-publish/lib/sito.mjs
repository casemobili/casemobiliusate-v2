// Che cosa c'è già nel sito: guide pubblicate, indirizzi validi, testo delle guide.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const ARTICOLI = path.join(RADICE, 'src/content/articoli');

export const SEZIONI = {
  normativa: 'Normativa e permessi',
  prezzi: 'Prezzi e valutazione',
  marche: 'Marche e modelli',
  trasporto: 'Trasporto e installazione',
  vivere: 'Vivere in casa mobile',
  'dove-mettere': 'Dove metterla e campeggi',
  tipologie: 'Confronti e tipologie',
  'guide-acquisto': "Guide all'acquisto",
};

export const ALTRE_PAGINE = ['/', '/mappa-campeggi', '/strumenti', '/articoli', '/prezzi/listino-argus-modelli', '/trasporto/scorta-tecnica-costi-km'];

const campo = (fm, k) => (fm.match(new RegExp(`^${k}:[ \\t]*"?(.*?)"?[ \\t]*$`, 'm')) || [])[1] || '';
const senzaTag = (s) => s.replace(/<[^>]+>/g, '').replace(/\\"/g, '"');

export function catalogo() {
  return fs.readdirSync(ARTICOLI).filter((f) => f.endsWith('.mdx')).sort().map((f) => {
    const s = fs.readFileSync(path.join(ARTICOLI, f), 'utf-8');
    const i = s.indexOf('\n---\n', 4);
    const fm = s.slice(0, i);
    const slug = campo(fm, 'slug') || f.slice(0, -4);
    return {
      file: f.slice(0, -4),
      slug,
      pillar: campo(fm, 'pillar'),
      url: campo(fm, 'legacyPath') || `/${campo(fm, 'pillar')}/${slug}`,
      titolo: campo(fm, 'titolo'),
      focus: campo(fm, 'focusKeyword'),
      tldr: senzaTag(campo(fm, 'tldr')),
      noindex: /^noindex:\s*true/m.test(fm),
      faq: [...fm.matchAll(/^\s+- domanda: "(.*)"\s*\n\s+risposta: "(.*)"\s*$/gm)].map((m) => `${m[1]} ${senzaTag(m[2])}`),
      corpo: s.slice(i + 5),
    };
  });
}

// Le guide con noindex non vengono costruite: il loro indirizzo risponde 404.
export function indirizziInterni(guide) {
  return new Set([...ALTRE_PAGINE, ...Object.keys(SEZIONI).map((p) => `/${p}`), ...guide.filter((g) => !g.noindex).map((g) => g.url)]);
}

// Testo di una guida senza i link, per l'estrazione e il controllo delle citazioni.
export const testoGuida = (g) =>
  [g.titolo, g.tldr, g.corpo, ...g.faq].join('\n')
    .replace(/\]\([^)]*\)/g, ']')
    .replace(/[[\]]/g, '')
    .replace(/\*\*/g, '')
    .replace(/<\/t[dh]>/g, ' | ')
    .replace(/<\/tr>/g, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&#123;|&#125;/g, '')
    .replace(/&nbsp;/g, ' ');

// Indirizzi di guide unite in un'altra: il tema è già coperto anche se il file non c'è più.
export function slugUniti() {
  const f = path.join(RADICE, 'public/_redirects');
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf-8').split('\n')
    .map((l) => l.match(/^\/[a-z0-9-]+\/([a-z0-9-]+)\s+\/\S+\s+301\s*$/)?.[1])
    .filter(Boolean);
}
