import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import GithubSlugger from 'github-slugger';

// Sitemap: lastmod è la data scritta nell'articolo, non quella del build.
// Con new Date() ogni pubblicazione diceva a Google che tutte le pagine erano
// cambiate oggi, e un lastmod non credibile viene ignorato. Le pagine senza una
// data propria (home, pillar, strumenti) restano senza lastmod.
const dir = new URL('./src/content/articoli/', import.meta.url);
const dateArticoli = new Map();
for (const f of fs.readdirSync(dir)) {
  if (!f.endsWith('.mdx')) continue;
  const testo = fs.readFileSync(new URL(f, dir), 'utf-8');
  const campo = (nome) => testo.match(new RegExp(`^${nome}:\\s*"?([^"\\n]+?)"?\\s*$`, 'm'))?.[1];
  const percorso = campo('legacyPath') ?? `/${campo('pillar')}/${campo('slug') ?? f.replace('.mdx', '')}`;
  const data = campo('dataAggiornamento') ?? campo('dataPubblicazione');
  if (data) dateArticoli.set(percorso, new Date(data).toISOString());
}

// Tabelle degli articoli: ognuna finisce in un riquadro che scorre da solo.
// Senza, su telefono una tabella larga allarga tutta la pagina e il sito
// scorre di lato (dicembre 2026: succedeva in una cinquantina di pagine).
// Vale per le tabelle Markdown e per i <table> scritti a mano negli MDX,
// quindi anche per gli articoli che il generatore pubblicherà in futuro.
function rehypeTabelle() {
  const tabella = (n) =>
    (n.type === 'element' && n.tagName === 'table') ||
    ((n.type === 'mdxJsxFlowElement' || n.type === 'mdxJsxTextElement') && n.name === 'table');
  const visita = (nodo) => {
    if (!Array.isArray(nodo.children)) return;
    nodo.children = nodo.children.map((figlio) => {
      if (tabella(figlio)) {
        return { type: 'element', tagName: 'div', properties: { className: ['table-scroll'] }, children: [figlio] };
      }
      visita(figlio);
      return figlio;
    });
  };
  return (albero) => visita(albero);
}

// Ancore stabili: i titoli delle sezioni portano l'anno («Prezzi reali 2027») e a
// ogni gennaio l'indirizzo #prezzi-reali-... cambierebbe, rompendo i link già in
// giro e i salti che Google mostra nei risultati. L'ancora resta quella del 2026.
// Dentro «titoliCambiati» stanno i titoli riscritti: testo nuovo → testo originale.
const titoliCambiati = {
  'Cosa è cambiato nel 2026': 'Cosa cambia nel 2026',
  'Aspetti normativi: cosa vale nel 2027': 'Aspetti normativi: cosa cambia nel 2026',
  'VPF fino a 10 anni (produzione 2017-2027)': 'VPF fino a 10 anni (produzione 2016-2026)',
  'VPF 11-20 anni (produzione 2007-2016)': 'VPF 11-20 anni (produzione 2006-2015)',
  'VPF oltre 20 anni (produzione ante 2007)': 'VPF oltre 20 anni (produzione ante 2006)',
};
function rehypeAncoreStabili() {
  const testo = (n) => (n.type === 'text' ? n.value : (n.children ?? []).map(testo).join(''));
  const visita = (nodo) => {
    for (const figlio of nodo.children ?? []) {
      if (figlio.type === 'element' && /^h[2-6]$/.test(figlio.tagName) && !figlio.properties?.id) {
        const attuale = testo(figlio).trim();
        const originale = titoliCambiati[attuale] ?? attuale.replace(/2027/g, '2026');
        if (originale !== attuale) {
          figlio.properties = { ...figlio.properties, id: new GithubSlugger().slug(originale).replace(/-$/, '') };
        }
      } else visita(figlio);
    }
  };
  return (albero) => visita(albero);
}

export default defineConfig({
  site: 'https://www.casemobiliusate.com',
  trailingSlash: 'never',
  output: 'static',
  build: {
    // 'file' genera pagina.html → Cloudflare serve /pagina con 200 diretto.
    // Con 'directory' l'URL reale era /pagina/ e ogni riferimento senza slash
    // (canonical, sitemap, 80+ link interni, trailingSlash 'never') faceva 308.
    format: 'file',
    inlineStylesheets: 'auto',
  },
  vite: {
    plugins: [tailwindcss()],
  },
  markdown: {
    rehypePlugins: [rehypeTabelle, rehypeAncoreStabili],
  },
  integrations: [
    mdx(),
    sitemap({
      changefreq: 'weekly',
      priority: 0.7,
      filter: (page) => !page.includes('/draft/') && !page.includes('/admin') && !page.includes('/grazie') && !page.includes('/404'),
      serialize(item) {
        const url = item.url;
        const data = dateArticoli.get(new URL(url).pathname.replace(/\/$/, ''));
        if (data) item.lastmod = data;
        if (url === 'https://www.casemobiliusate.com/' || url === 'https://www.casemobiliusate.com') {
          item.priority = 1.0;
          item.changefreq = 'daily';
        } else if (url.match(/\.com\/(normativa|prezzi|marche|trasporto|vivere|dove-mettere|tipologie|guide-acquisto|mappa-campeggi|strumenti)$/)) {
          item.priority = 0.9;
          item.changefreq = 'weekly';
        } else if (url.includes('/normativa/regioni/')) {
          item.priority = 0.8;
          item.changefreq = 'monthly';
        } else if (url.includes('/marche/')) {
          item.priority = 0.7;
          item.changefreq = 'monthly';
        } else if (url.match(/(privacy|affiliate-disclaimer|chi-siamo|contatti|community)/)) {
          item.priority = 0.3;
          item.changefreq = 'yearly';
        } else {
          item.priority = 0.8;
          item.changefreq = 'monthly';
        }
        return item;
      },
    }),
  ],
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'viewport',
  },
});
