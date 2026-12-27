/* Valores em dólar ou euro viram reais pela cotação oficial (PTAX, Banco Central). Sem cotação, pergunta; nunca chuta. */
const { um, todos, rodar, registrar, agoraSql } = require('./db');
const { semAcento } = require('./categorias');
const { lerNumero, fmt } = require('./dinheiro');
const D = require('./datas');
const rede = { fetch: (...a) => fetch(...a) }; // trocável nos testes
const NOMES = { USD: 'dólar', EUR: 'euro' };
const NUM = String.raw`\d[\d.,]*\d(?:\s*mil\b|k\b)?|\d(?:\s*mil\b|k\b)?`;
const DEPOIS = String.raw`(?:d[óo]lar(?:es)?|usd|us\$|euros?|eur|€)`;
const RE = new RegExp(String.raw`(?:(us\$|usd|€|eur)\s*(${NUM})|(${NUM})\s*(${DEPOIS})(?![\p{L}]))(?:\s*,?\s*(?:e\s+|que\s+)?(?:deu|deram|saiu|sa[íi]ram|ficou|cobrou|cobraram|virou|=)\s*(?:por |em |a )?(?:r\$\s*)?(${NUM})(?:\s*reais)?|\s*,?\s*(?:\(?\s*(?:(?:com |na |o |a |d[óo]lar |euro |cota[çc][ãa]o )*(?:a|por|de|cota[çc][ãa]o)\s*)(?:r\$\s*)?(\d{1,2}[.,]\d{1,4})(?:\s*reais)?\)?))?`, 'giu');
const qual = (s) => (/^(€|eur)/i.test(s) ? 'EUR' : 'USD');
const tem = (texto) => /us\$|€|\b(dolar(es)?|usd|euros?|eur)\b/.test(semAcento(texto));

const guardada = (moeda) => { const r = um('SELECT * FROM cambio WHERE moeda=?', moeda); return r && D.diferenca(r.data, D.hoje('America/Sao_Paulo')) <= 10 ? r : null; };
async function buscar(moeda) {
  const h = D.hoje('America/Sao_Paulo'); const us = (d) => `${d.slice(5, 7)}-${d.slice(8)}-${d.slice(0, 4)}`;
  const url = `https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?@moeda='${moeda}'&@dataInicial='${us(D.somarDias(h, -9))}'&@dataFinalCotacao='${us(h)}'&$format=json`;
  const r = await rede.fetch(url, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`Banco Central respondeu ${r.status}`);
  const xs = ((await r.json()).value || []).filter((x) => x.cotacaoCompra > 0.5 && x.cotacaoCompra < 100 && x.dataHoraCotacao).sort((a, b) => (a.dataHoraCotacao < b.dataHoraCotacao ? -1 : 1)); const x = xs.pop(); if (!x) throw new Error('sem cotação no período');
  rodar('INSERT INTO cambio(moeda,reais,data) VALUES(?,?,?) ON CONFLICT(moeda) DO UPDATE SET reais=excluded.reais, data=excluded.data', moeda, x.cotacaoCompra, x.dataHoraCotacao.slice(0, 10));
  return guardada(moeda);
}
async function taxa(moeda) { const g = guardada(moeda); if (g) return g; try { return await buscar(moeda); } catch (e) { registrar('erro', 'câmbio', e.message); return null; } }

/* Jeitos de falar: "43.01 centavos de dólar", "43 dólares e 1 centavo", "43 dólares e 50" viram "43,01 dólares" */
function arrumar(texto) {
  const v = (a, b) => `${a},${b.padStart(2, '0')} dólares`;
  const e = (_, a, b) => `${a},${b.padStart(2, '0')} euros`;
  return require('./ajustes').porExtenso(String(texto).replace(/\bum centavo\b/gi, '1 centavo'))
    .replace(/(\d+)\s*d[óo]lar(?:es)?\s+e\s+0,(\d\d)(?!\d)(?:\s+de\s+d[óo]lar(?:es)?)?/giu, (_, a, b) => v(a, b))
    .replace(/(\d+)\s*d[óo]lar(?:es)?\s+e\s+(\d\d)(?![\d.,]|\s*(?:reais|real|d[óo]lar|euro|x\b|vezes|%))/giu, (_, a, b) => v(a, b))
    .replace(/(\d+)\s+e\s+0,(\d\d)\s+de\s+d[óo]lar(?:es)?/giu, (_, a, b) => v(a, b))
    .replace(/(\d+)\s*euros?\s+e\s+0,(\d\d)(?!\d)/giu, e).replace(/(\d+)\s*euros?\s+e\s+(\d\d)(?![\d.,]|\s*(?:reais|real|d[óo]lar|euro|x\b|vezes|%))/giu, e)
    .replace(/(\d[\d.,]*)\s*(?:centavos?\s+)?(?:de|em)\s+(d[óo]lar(?:es)?|euros?)(?![\p{L}])/giu, (_, a, b) => `${a} ${/^e/i.test(b) ? 'euros' : 'dólares'}`);
}
const DINHEIRO = /(\$\s*)?(?<![\d.,/])(\d[\d.,]*\d(?:\s*mil\b)?|\d(?:\s*mil\b)?)(?![\d/])/giu;
/* Valores ditos sem moeda. Dia, hora, parcela, quantidade e cotação não são valor */
function semMoeda(t) {
  const r = []; for (const m of t.matchAll(DINHEIRO)) {
    const i = m.index; const antes = semAcento(t.slice(Math.max(0, i - 26), i)); const depois = semAcento(t.slice(i + m[0].length, i + m[0].length + 26)); const n = m[2];
    if (/(r\$|us\$|€|usd|eur)\s*$/.test(antes) || /^\s*(reais|real|contos?|pilas?|paus?|brl|dolar|dolares|usd|euros?|eur|€|centavos?)\b/.test(depois)) continue;
    if (!m[1] && (/\b(dia|dias|as|final|cotacao|cotado|taxa|ano|loja|numero|apto|dolar (a|esta|ta|em|de)|cotacao (a|de|em)|de 20\d\d)\s*$/.test(antes) || /^\s*(x\b|vezes|parcelas?|h\b|hs\b|horas?|min\w*|dias?|mes(es)?\b|anos?|semanas?|kg|quilos?|gramas?|litros?|ml\b|%|pessoas?)/.test(depois))) continue;
    if (!m[1] && /^\d{1,2}$/.test(n) && +n <= 20 && /^\s+[a-z]{3,}s\b/.test(depois)) continue; // 2 refrigerantes
    if (!m[1] && /^20\d\d$/.test(n)) continue; const v = lerNumero(n, m[1] ? 'USD' : 'BRL'); if (v) r.push({ i, fim: i + m[0].length, texto: n, valor: v, cifrao: !!m[1] });
  } return r;
}
/* Decide em que moeda está cada valor. Quando a frase não deixa claro, devolve a pergunta em vez de escolher. */
async function entender(texto, moedaCasal) {
  const nada = { texto, trocas: [] }; if (moedaCasal !== 'BRL') return nada; const cifrao = /(?<![\p{L}$])\$\s*\d/u.test(texto); if (!tem(texto) && !cifrao) return nada;
  let t = arrumar(texto); const resto = semAcento(t.replace(RE, (x) => ' '.repeat(x.length))); const citou = tem(resto); const negou = /\bnao (e|eh|foi|foram|era|eram|sao|esta|em)?( em)?\s*(dolar|dolares|euros?)\b|\b(em|sao|e|foi|foram|era|eram) reais\b/.test(resto);
  const vs = semMoeda(t.replace(RE, (x) => '#'.repeat(x.length))); const marcar = (p) => { let r = t; for (const v of [...vs].reverse()) r = `${r.slice(0, v.i)}${p(v)}${r.slice(v.fim)}`; return r; };
  const renda = /\b(salario|renda|receb\w*|ganh\w+)\b/.test(semAcento(texto)); const explicito = t.search(RE) >= 0; RE.lastIndex = 0;
  if (vs.length && !negou) {
    const afirma = citou && /\b(em|e|eh|era|eram|foi|foram|sao|moeda|tudo) (dolar|dolares|euros?)\b/.test(resto); const euro = /\beuros?\b/.test(resto) && !/dolar/.test(resto);
    if (afirma && (vs.length === 1 || /\b(tudo|todos|valores) (?:\w+ )?em (dolar|dolares|euros?)\b/.test(resto))) t = marcar((v) => `${v.texto} ${euro ? 'euros' : 'dólares'}`);
    else if (!/\?\s*$/.test(texto) && (cifrao || citou || (explicito && !renda))) return { texto, trocas: [], duvida: { modelo: marcar((v) => `[[${v.texto}]]`), valores: vs.map((v) => v.valor) } };
  }
  return converter(t, moedaCasal);
}
/* "ganho 400 dólares dia 20" → "ganho 2180,00 reais dia 20". Devolve as trocas feitas, ou o que falta saber. */
async function converter(texto, moedaCasal) {
  const nada = { texto, trocas: [] }; if (moedaCasal !== 'BRL' || !tem(texto)) return nada;
  const t = arrumar(texto); const trocas = []; let falta = null; let r = ''; let i = 0;
  for (const m of t.matchAll(RE)) {
    const moeda = qual(m[1] || m[4]); const valor = lerNumero(m[2] || m[3], 'USD'); if (!valor) continue;
    const cobrado = m[5] ? lerNumero(m[5], 'BRL') : 0; const dita = cobrado ? cobrado / valor : m[6] ? Number(m[6].replace(',', '.')) : 0; const g = dita > 0.5 ? { reais: dita } : await taxa(moeda);
    if (!g) { falta = falta || { moeda, valor }; continue; }
    const reais = cobrado || Math.round(valor * g.reais); trocas.push({ moeda, valor, reais, taxa: g.reais, data: g.data || null, dita: !!dita });
    r += `${t.slice(i, m.index)}${(reais / 100).toFixed(2).replace('.', ',')} reais`; i = m.index + m[0].length;
  }
  return falta ? { texto, trocas: [], falta } : trocas.length ? { texto: r + t.slice(i), trocas } : nada;
}
/* A pessoa disse quanto dá em reais: troca o valor estrangeiro na frase guardada */
const comReais = (texto, reais) => arrumar(texto).replace(RE, `${(reais / 100).toFixed(2).replace('.', ',')} reais`);
const nota = (x) => `💱 ${fmt(x.valor, x.moeda)} = ${fmt(x.reais)}, com o ${NOMES[x.moeda]} a R$ ${x.taxa.toFixed(2).replace('.', ',')}${x.dita ? '' : ` (Banco Central, ${D.curta(x.data)})`}.`;

/* Uma vez a cada 6 horas: cotação nova e rendas em moeda estrangeira atualizadas */
async function atualizar() {
  for (const moeda of ['USD', 'EUR']) {
    if (um('SELECT 1 FROM avisos_enviados WHERE chave=? AND criado>?', `cambio:${moeda}`, agoraSql(-6 * 3600))) continue;
    if (!um('SELECT 1 FROM contas WHERE moeda_orig=? AND ativa=1', moeda) && !um('SELECT 1 FROM cambio WHERE moeda=?', moeda) && moeda !== 'USD') continue;
    rodar("INSERT INTO avisos_enviados(chave,criado) VALUES(?,datetime('now')) ON CONFLICT(chave) DO UPDATE SET criado=excluded.criado", `cambio:${moeda}`);
    try { const g = await buscar(moeda); if (g) for (const k of todos('SELECT id, valor, valor_orig FROM contas WHERE moeda_orig=? AND ativa=1', moeda)) { const v = Math.round(k.valor_orig * g.reais); if (v !== k.valor) rodar('UPDATE contas SET valor=?, cambio_em=? WHERE id=?', v, `${g.data} ${g.reais}`, k.id); } } catch (e) { registrar('erro', 'câmbio', e.message); }
  }
}
/* Já estava anotado em reais, mas era em dólar (ou o contrário). Devolve como estava, para o "desfazer" */
function mudarMoeda(l, moeda, g) {
  const ls = l.grupo ? todos('SELECT * FROM lancamentos WHERE casal_id=? AND grupo=?', l.casal_id, l.grupo) : [l];
  for (const x of ls) if (moeda === 'BRL') rodar('UPDATE lancamentos SET valor=valor_orig, moeda_orig=NULL, valor_orig=NULL, taxa=NULL WHERE id=? AND valor_orig IS NOT NULL', x.id); else rodar('UPDATE lancamentos SET valor=?, moeda_orig=?, valor_orig=?, taxa=? WHERE id=?', Math.round(x.valor * g.reais), l.grupo ? null : moeda, l.grupo ? null : x.valor, l.grupo ? null : g.reais, x.id);
  return ls;
}
module.exports = { entender, arrumar, mudarMoeda, taxa, tem, converter, comReais, nota, atualizar, buscar, rede, NOMES };
