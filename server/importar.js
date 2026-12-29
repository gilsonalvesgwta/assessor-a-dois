/* Extratos em OFX e CSV, lidos aqui mesmo, sem IA. */
const { lerNumero } = require('./dinheiro');
const { reconhecer, semAcento } = require('./categorias');
const D = require('./datas'); const { limparNome } = require('./pessoas');
const IGNORAR = /\b(saldo|pagamento (de |da )?fatura|pagto fatura|pagamento recebido|aplicacao automatica|resgate automatico)\b/;
function linha(desc, sinal, valor, data, ctx) {
  const tipo = sinal < 0 ? 'despesa' : 'receita'; const cru = String(desc || '').replace(/\s+/g, ' ').trim(); const d = limparNome(cru).slice(0, 60);
  if (!valor || !D.valida(data) || IGNORAR.test(semAcento(cru))) return null;
  return { tipo, valor, descricao: d || 'Lançamento', categoria: reconhecer(d, tipo, ctx) || reconhecer(cru, tipo, ctx), data, parcelas: 1, particular: false };
}
function lerOFX(txt, ctx) {
  const r = [];
  for (const b of txt.split(/<STMTTRN>/i).slice(1)) {
    const campo = (n) => { const m = b.match(new RegExp(`<${n}>([^<\\r\\n]*)`, 'i')); return m ? m[1].trim() : ''; };
    const bruto = campo('TRNAMT').replace(',', '.'); const n = Number(bruto); const dt = campo('DTPOSTED');
    const x = linha(campo('MEMO') || campo('NAME'), n, Math.round(Math.abs(n) * 100), `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}`, ctx); if (x) r.push(x);
  }
  return r;
}
function colunas(l, sep) { const r = []; let a = ''; let q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (ch === '"') { if (q && l[i + 1] === '"') { a += '"'; i++; } else q = !q; } else if (ch === sep && !q) { r.push(a); a = ''; } else a += ch; } r.push(a); return r.map((x) => x.trim()); }
function dataCsv(s, usa) { let m; if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[0]; if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/))) { const a = m[3].length === 2 ? '20' + m[3] : m[3]; const [dd, mm] = usa ? [m[2], m[1]] : [m[1], m[2]]; return `${a}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`; } return null; }
function lerCSV(txt, ctx) {
  const ls = txt.replace(/^\ufeff/, '').split(/\r?\n/).filter((l) => l.trim()); if (ls.length < 2) return [];
  let i = ls.findIndex((l) => /data|date/i.test(l) && /valor|amount|value|quantia/i.test(l)); if (i < 0) return [];
  const sep = [';', '\t', ','].sort((a, b) => ls[i].split(b).length - ls[i].split(a).length)[0];
  const cab = colunas(ls[i], sep).map(semAcento); const col = (re) => cab.findIndex((c) => re.test(c));
  const cd = col(/data|date/); const cv = col(/valor|amount|value|quantia/); const cs = col(/descri|title|estabelecimento|historico|memo|lancamento|titulo/);
  const cartao = cab.includes('title') && cab.includes('amount'); // fatura do Nubank: compra vem positiva
  const r = [];
  for (const l of ls.slice(i + 1)) { const c = colunas(l, sep); const bruto = c[cv] || ''; const v = lerNumero(bruto, ctx.moeda); const d = dataCsv(c[cd] || '', ctx.moeda === 'USD'); let s = /-|\(/.test(bruto) ? -1 : 1; if (cartao) s = -s; if (cartao && s > 0) continue; const x = v && d ? linha(c[cs], s, v, d, ctx) : null; if (x) r.push(x); }
  return r;
}
module.exports = { lerOFX, lerCSV };
