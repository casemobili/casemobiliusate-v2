// Chiamate a Claude per il generatore degli articoli: uscita strutturata, strumenti
// web, ritentativi e un tetto di spesa per ogni uscita del workflow.

import Anthropic from '@anthropic-ai/sdk';
import { DOMINI_RICERCA } from './fonti.mjs';

export const MODELLO = process.env.ARTICLE_MODEL || 'claude-opus-5-6';
export const TETTO_USD = Number(process.env.TETTO_USD || 4);

// Dollari per milione di token (Claude Opus 5.6, dicembre 2026) e per singola ricerca web.
const PREZZO = { ingresso: 4, scritturaCache: 5, letturaCache: 0.2, uscita: 20, ricerca: 0.01 };

const conto = { usd: 0, chiamate: [] };
export const spesa = () => ({ usd: Number(conto.usd.toFixed(3)), chiamate: conto.chiamate });

export class ErroreClaude extends Error {
  constructor(tipo, messaggio) {
    super(messaggio);
    this.tipo = tipo; // tetto, rifiuto, formato, api
  }
}

let client;
const cliente = () => (client ??= new Anthropic({ maxRetries: 4, timeout: 15 * 60 * 1000 }));

function registra(nome, uso) {
  const u = uso || {};
  const usd =
    ((u.input_tokens || 0) * PREZZO.ingresso +
      (u.cache_creation_input_tokens || 0) * PREZZO.scritturaCache +
      (u.cache_read_input_tokens || 0) * PREZZO.letturaCache +
      (u.output_tokens || 0) * PREZZO.uscita) / 1e6 +
    (u.server_tool_use?.web_search_requests || 0) * PREZZO.ricerca;
  conto.usd += usd;
  conto.chiamate.push({ nome, usd: Number(usd.toFixed(3)), uscita: u.output_tokens || 0 });
  console.log(`     [${nome}] ${usd.toFixed(3)} $, totale ${conto.usd.toFixed(3)} $`);
}

// Se il modello rifiuta una richiesta innocua, l'API la gira da sola a un altro
// modello. Se l'opzione non è disponibile si riprova senza.
let ripiego = true;

async function invia(parametri) {
  const manda = () => {
    const corpo = ripiego ? { ...parametri, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : parametri;
    return cliente().beta.messages.stream(corpo).finalMessage();
  };
  try {
    return await manda();
  } catch (e) {
    if (ripiego && e?.status === 400 && /fallback/i.test(e.message)) {
      ripiego = false;
      return manda();
    }
    // Se un sito non si lascia leggere, l'API rifiuta tutta la ricerca: si toglie quel sito.
    const ricerca = parametri.tools?.find((x) => x.allowed_domains);
    const chiusi = e?.status === 400 && ricerca ? ricerca.allowed_domains.filter((d) => e.message.includes(d)) : [];
    if (chiusi.length && chiusi.length < ricerca.allowed_domains.length) {
      console.log(`     siti esclusi dalla ricerca: ${chiusi.join(', ')}`);
      return invia({ ...parametri, tools: parametri.tools.map((x) => (x === ricerca ? { ...x, allowed_domains: x.allowed_domains.filter((d) => !chiusi.includes(d)) } : x)) });
    }
    throw e;
  }
}

// Una richiesta completa. Con «schema» restituisce i dati già letti dal JSON.
// Il ragionamento del modello è sempre attivo e conta nell'uscita: maxTokens va
// tenuto a circa il doppio del testo atteso.
export async function chiama({ nome, sistema, messaggio, schema, effort = 'medium', maxTokens = 16000, strumenti, tentativi = 2 }) {
  let limite = maxTokens;
  let ultimo = '';
  for (let t = 0; t < tentativi; t++) {
    // Anche la risposta più lunga possibile deve stare in quello che resta.
    const resta = Math.floor(((TETTO_USD - conto.usd) / PREZZO.uscita) * 1e6);
    if (resta < 3000) throw new ErroreClaude('tetto', `raggiunto il tetto di ${TETTO_USD} $ per uscita`);
    const messaggi = [{ role: 'user', content: messaggio }];
    const contenuto = [];
    let r;
    try {
      for (let giro = 0; giro < 6; giro++) {
        r = await invia({
          model: MODELLO,
          max_tokens: Math.min(limite, resta),
          ...(sistema ? { system: [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }] } : {}),
          messages: messaggi,
          ...(strumenti ? { tools: strumenti } : {}),
          output_config: { effort, ...(schema ? { format: { type: 'json_schema', schema } } : {}) },
          ...(r?.container?.id ? { container: r.container.id } : {}),
        });
        registra(nome, r.usage);
        contenuto.push(...r.content);
        if (r.stop_reason !== 'pause_turn') break;
        messaggi.push({ role: 'assistant', content: r.content });
      }
    } catch (e) {
      // 401, 402, 403: chiave o credito. Ritentare non serve.
      if ([401, 402, 403].includes(e?.status) || t === tentativi - 1) throw new ErroreClaude('api', `${nome}: ${e.message}`);
      ultimo = e.message;
      continue;
    }
    if (r.stop_reason === 'refusal') throw new ErroreClaude('rifiuto', `${nome}: il modello ha rifiutato la richiesta`);
    if (r.stop_reason === 'max_tokens') {
      limite = Math.min(64000, limite * 2);
      ultimo = 'risposta troncata';
      continue;
    }
    if (['schema_enforcement_failed', 'pause_turn'].includes(r.stop_reason)) {
      ultimo = r.stop_reason;
      continue;
    }
    const testo = contenuto.filter((b) => b.type === 'text').at(-1)?.text ?? '';
    if (!schema) return { testo, contenuto };
    try {
      return { dati: JSON.parse(testo), testo, contenuto };
    } catch {
      ultimo = 'JSON non leggibile';
    }
  }
  throw new ErroreClaude('formato', `${nome}: ${ultimo}`);
}

export const RICERCA_WEB = (massimo = 6) => ({
  type: 'web_search_20260318',
  name: 'web_search',
  max_uses: massimo,
  allowed_domains: DOMINI_RICERCA,
  user_location: { type: 'approximate', country: 'IT', timezone: 'Europe/Rome' },
});

// Ripiego quando il nostro download non riesce: la pagina la apre lo strumento di
// lettura e noi ne teniamo il testo, così la citazione si controlla lo stesso.
export async function apriConStrumento(url) {
  // I PDF arriverebbero come file, non come testo, e costerebbero molto.
  if (url.length > 250 || /\.pdf\b/i.test(url)) return null;
  try {
    const { contenuto } = await chiama({
      nome: 'lettura',
      effort: 'low',
      maxTokens: 2000,
      tentativi: 1,
      strumenti: [{ type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 1, max_content_tokens: 40000, allowed_callers: ['direct'] }],
      messaggio: `Apri con web_fetch questo indirizzo, poi rispondi soltanto FATTO.\n${url}`,
    });
    for (const b of contenuto) {
      const s = b.type === 'web_fetch_tool_result' ? b.content?.content?.source : null;
      if (s?.type === 'text' && s.data?.trim().length > 200) return s.data;
    }
  } catch (e) {
    if (e.tipo === 'tetto') throw e;
  }
  return null;
}
