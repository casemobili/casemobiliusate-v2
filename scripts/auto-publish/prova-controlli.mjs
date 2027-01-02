#!/usr/bin/env node
// Prova dei controlli automatici: un articolo pulito deve passare, ogni guasto messo
// apposta (cifra inventata, link vietato, nome vietato...) deve essere fermato.
// Gratis, senza rete. Esce 1 se un guasto passa.
import { controlla, pulisci, applica } from './lib/controlli.mjs';
import { catalogo, indirizziInterni } from './lib/sito.mjs';
const guide=catalogo(); const N='https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.del.presidente.della.repubblica:2001-06-06;380~art6';
const fatti=[{id:'a',affermazione:'Le opere temporanee sono libere entro 180 giorni.',citazione:'entro un termine non superiore a centottanta giorni',atto:'DPR 380/2001, art. 6, comma 1',url:N},{id:'s',affermazione:'Il trasporto costa da 900 a 1.800 euro',citazione:'900-1.800 €',atto:'stima del sito',url:'/trasporto/costi-reali-2026'}];
const par='La casa mobile appoggiata su un terreno per poche settimane segue regole diverse da quella usata come abitazione stabile, e la differenza la fa la durata reale della tua esigenza. Prima di firmare chiedi al Comune una risposta scritta. ';
const base=()=>({titolo:'Casa mobile per pochi mesi: quando basta la comunicazione',sottotitolo:'Che cosa controllare prima di appoggiare una casa mobile su un terreno per un periodo breve, e a chi chiedere conferma.',metaDescription:'Casa mobile temporanea: quando basta una comunicazione al Comune, entro 180 giorni, che cosa deve essere vero e quali documenti conservare prima di iniziare.',focusKeyword:'casa mobile pochi mesi',keywordsSecondarie:['casa mobile temporanea'],tldr:'Puoi usare la via breve solo se la tua esigenza è <strong>davvero temporanea</strong> e togli tutto entro 180 giorni. Se ci abiti stabilmente serve il permesso. Adesso chiedi al Comune una conferma scritta.',faq:Array.from({length:5},(_,i)=>({domanda:`Posso fare la cosa ${['uno','due','tre','quattro','cinque'][i]}?`,risposta:'Sì, se la tua esigenza è temporanea e togli la casa mobile entro 180 giorni, montaggio e smontaggio compresi, dopo la comunicazione al Comune. <a href="/normativa">Qui trovi la sezione sui permessi</a>.'})),articoliCorrelati:['casa-mobile-terreno-privato'],
 body:`Puoi appoggiare una casa mobile per poco tempo con una semplice comunicazione. Devi però toglierla entro 180 giorni, montaggio compreso, e l'esigenza deve essere davvero temporanea.\n\n`+['Quando basta la comunicazione al Comune?','Che cosa vuol dire temporaneo?','Quali documenti conservi?','A chi non conviene?'].map(h=>`## ${h}\n\n${(par+'\n\n').repeat(6)}`).join('')+`1. Leggi il [DPR 380/2001, art. 6](${N}).\n2. Guarda la [sezione sui permessi](/normativa), la [guida sul terreno privato](/dove-mettere/casa-mobile-terreno-privato) e la [stima dei costi di trasporto](/trasporto/costi-reali-2026), da 900 a 1.800 €.`});
const ctx={fatti,indirizzi:indirizziInterni(guide),titoli:guide.map(g=>g.titolo),pillar:'normativa',oggi:new Date('2027-01-02')};
const prova=(nome,f,atteso)=>{const a=base(); f(a); const r=controlla(pulisci(a),ctx); const ok=atteso===null?r.bloccanti.length===0:r.bloccanti.some(x=>atteso.test(x)); console.log(ok?'ok  ':'NO  ',nome,ok&&atteso!==null?'':JSON.stringify(r.bloccanti)); return ok;};
const v=[
 prova('articolo pulito',()=>{},null),
 prova('cifra inventata',a=>a.body+='\n\nLa multa arriva a 7.500 euro.',/7\.500/),
 prova('cifra inventata in lettere',a=>a.body+='\n\nHai sessanta giorni per rispondere.',/sessanta/),
 prova('percentuale piccola inventata',a=>a.body+='\n\nIl 4% dei casi finisce male.',/4%/),
 prova('articolo di legge sbagliato',a=>a.body+='\n\nLo dice l\'art. 8 della stessa norma.',/art\. 8/),
 prova('cifra inventata nelle domande',a=>a.faq[0].risposta+=' Costa 350 €.',/faq\.0\.risposta.*350/),
 prova('cifra giusta con la misura sbagliata',a=>a.body+='\n\nPaghi il 10% e poi 380 euro.',/10%/),
 prova('termine inventato in lettere',a=>a.body+='\n\nHai cinque giorni per pagare.',/cinque giorni/),
 prova('indirizzo scritto senza link',a=>a.body+='\n\nVai su www.example.com.',/forma non ammessa/),
 prova('link con titolo',a=>a.body+='\n\nVedi [guida](/normativa/inventata "x").',/forma non ammessa/),
 prova('link con rimando in fondo',a=>a.body+='\n\nVedi [guida][1].\n\n[1]: https://example.com',/forma non ammessa/),
 prova('link con apici nelle domande',a=>a.faq[0].risposta+=" <a href='https://example.com'>x</a>",/forma non ammessa/),
 prova('grassetto non chiuso',a=>a.faq[0].risposta+=' <strong>x',/non chiuso/),
 prova('guida non pubblicata',a=>a.body+=`\n\nVedi [guida](${guide.find(g=>g.noindex).url}).`,/inesistente/),
 prova('tabella con cifre note',a=>a.body+='\n\n| Giorni | Costo |\n|---|---|\n| 180 | 900 |',null),
 prova('link a un portale',a=>a.body+='\n\nVedi [annunci](https://www.subito.it/x).',/dominio non ammesso/),
 prova('link ufficiale non verificato',a=>a.body+='\n\nVedi [legge](https://www.normattiva.it/altro).',/non viene dai fatti/),
 prova('pagina interna inesistente',a=>a.body+='\n\nVedi [guida](/normativa/inventata).',/inesistente/),
 prova('link con barra finale',a=>a.body+='\n\nVedi [guida](/vivere/).',/inesistente/),
 prova('rivenditore nominato',a=>a.body+='\n\nCerca su Facebook Marketplace.',/portale o rivenditore/),
 prova('trattino lungo',a=>a.body+='\n\nUna cosa \u2014 questa.',/trattino/),
 prova('parola vietata',a=>a.sottotitolo+=' Senza rumore.',/parola vietata/),
 prova('emoji',a=>a.body+=' \u{1F600}',/emoji/),
 prova('esperienza',a=>a.body+='\n\nHo visto tante case mobili.',/esperienza/),
 prova('sentenza',a=>a.body+='\n\nIl Consiglio di Stato, sentenza n. 1234/2021, lo conferma.',/sentenza/),
 prova('Decreto Casa',a=>a.body+='\n\nIl Decreto Casa lo dice.',/Decreto Casa/),
 prova('nessuna garanzia',a=>a.body+='\n\nDal privato non hai nessuna garanzia: nessuna garanzia.',/garanzia negata/),
 prova('HTML nel corpo',a=>a.body+='\n\n<script>x</script>',/script/),
 prova('titolo già usato',a=>a.titolo=guide.find(g=>g.titolo.length>=30&&g.titolo.length<=65).titolo,/già usato/),
 prova('titolo lungo',a=>a.titolo=a.titolo.repeat(2),/caratteri/),
 prova('articolo corto',a=>a.body=a.body.slice(0,900),/parole/),
 prova('graffe e minore',a=>a.body+='\n\nMeno di <180 giorni {test}.',null),
];
const r=applica(base(),[{campo:'titolo',da:'pochi mesi',a:'poche settimane'},{campo:'faq.1.risposta',da:'temporanea',a:'breve'},{campo:'body',da:'casa mobile',a:'x'},{campo:'faq.9.risposta',da:'a',a:'b'}]);
console.log(r.articolo.titolo,'|',r.fallite.length===2?'ok':'NO','correzioni ambigue rifiutate'); console.log(`${v.filter(Boolean).length}/${v.length} prove superate`);
process.exit(v.every(Boolean) && r.fallite.length === 2 ? 0 : 1);
