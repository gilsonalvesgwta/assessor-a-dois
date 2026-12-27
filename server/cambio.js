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

/* "ganho 400 dólares dia 20" → "ganho 2180,00 reais dia 20". Devolve as trocas feitas, ou o que falta saber. */
async function converter(texto, moedaCasal) {
  const nada = { texto, trocas: [] }; if (moedaCasal !== 'BRL' || !tem(texto)) return nada;
  const t = require('./ajustes').porExtenso(texto); const trocas = []; let falta = null; let r = ''; let i = 0;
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
const comReais = (texto, reais) => require('./ajustes').porExtenso(texto).replace(RE, `${(reais / 100).toFixed(2).replace('.', ',')} reais`);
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
module.exports = { taxa, tem, converter, comReais, nota, atualizar, buscar, rede, NOMES };
