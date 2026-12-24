/* Hábito diário: lembrete da noite, bom dia e dias seguidos anotando */
const { um, todos, rodar, agoraSql } = require('./db');
const { fmt } = require('./dinheiro');
const D = require('./datas');
const dom = require('./dominio');
const an = require('./analise');
const chave = (casalId, dia) => `semgasto:${casalId}:${dia}`;
const inicioDoDia = (c, dia) => D.instante(dia, '00:00', c.fuso).slice(0, 19).replace('T', ' ');
/* Conta o dia em que anotaram (não a data do gasto) ou disseram "nada hoje" */
function anotou(c, dia) {
  return !!um("SELECT 1 FROM lancamentos WHERE casal_id=? AND criado>=? AND criado<? LIMIT 1", c.id, inicioDoDia(c, dia), inicioDoDia(c, D.somarDias(dia, 1))) || !!um('SELECT 1 FROM avisos_enviados WHERE chave=?', chave(c.id, dia));
}
function sequencia(casalId) {
  const c = dom.casal(casalId); let dia = D.hoje(c.fuso); let n = 0; if (!anotou(c, dia)) dia = D.somarDias(dia, -1);
  while (n < 90 && anotou(c, dia)) { n += 1; dia = D.somarDias(dia, -1); } return n;
}
const MARCOS = new Set([3, 7, 14, 21, 30, 45, 60, 90]);
const festa = (n) => (MARCOS.has(n) ? `🔥 ${n} dias seguidos anotando. ${n >= 21 ? 'Já virou hábito.' : 'Continuem assim.'}` : '');
/* Só na primeira anotação do dia */
function marco(casalId) { const c = dom.casal(casalId); const h = D.hoje(c.fuso); if (um('SELECT COUNT(DISTINCT lote) n FROM lancamentos WHERE casal_id=? AND criado>=?', casalId, inicioDoDia(c, h)).n !== 1 || um('SELECT 1 FROM avisos_enviados WHERE chave=?', chave(casalId, h))) return ''; return festa(sequencia(casalId)); }
const doDia = (c, dia) => todos("SELECT membro_id, tipo, valor FROM lancamentos WHERE casal_id=? AND (data=? OR (criado>=? AND data<=?)) AND (parcela IS NULL OR parcela<=1)", c.id, dia, inicioDoDia(c, dia), dia);
function noite(m) {
  const c = dom.casal(m.casal_id); const hoje = D.hoje(c.fuso); if (um('SELECT 1 FROM avisos_enviados WHERE chave=?', chave(c.id, hoje))) return null;
  const xs = doDia(c, hoje); const meus = xs.filter((x) => x.membro_id === m.id); const outros = xs.length - meus.length; const p = dom.parceiro(m); const seg = sequencia(c.id); const g = an.soma(meus.filter((x) => x.tipo === 'despesa'));
  if (meus.length) return `Oi, ${m.nome}! Hoje você anotou ${meus.length} ${meus.length === 1 ? 'item' : 'itens'}${g ? `, ${fmt(g, c.moeda)} em gastos` : ''}. *Faltou algum?*\n\nSe sim, me conte. Se não, responda *só isso*.`;
  return `Oi, ${m.nome}! ${outros && p ? `${p.nome} já anotou hoje, e você?` : 'Hoje ainda não tem nada anotado.'} *Gastou ou recebeu alguma coisa?*\n\nMe conte tudo num áudio só. Se não teve nada, responda *nada hoje*.${seg >= 2 && !outros ? `\n\nVocês estão há ${seg} dias seguidos anotando.` : ''}`;
}
function manha(m) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const hoje = D.hoje(c.fuso); const r = an.mes(c.id); const o = dom.ocorrencias(c.id, hoje, hoje).filter((x) => !x.paga);
  const sai = o.filter((x) => x.tipo === 'despesa'); const entra = o.filter((x) => x.tipo === 'receita'); const l = (xs) => xs.map((x) => `${x.nome} (${f(x.valor)})`).join(', ');
  return `Bom dia, ${m.nome}! ☀️\n${r.tem_renda ? (r.livre > 0 ? `Hoje dá para gastar até *${f(r.por_dia)}* e fechar ${r.nome} no azul.` : `Faltam ${f(-r.livre)} para fechar ${r.nome}. Hoje, só o necessário.`) : 'Me conte quanto entra por mês e eu digo quanto dá para gastar por dia.'}${sai.length ? `\n📌 Vence hoje: ${l(sai)}.` : ''}${entra.length ? `\n💰 Deve entrar hoje: ${l(entra)}.` : ''}\n\nA cada gasto, me mande na hora: _padaria 12_.`;
}
/* "nada hoje", "só isso" */
function fechar(m) {
  const c = dom.casal(m.casal_id); const hoje = D.hoje(c.fuso); const xs = doDia(c, hoje); rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', chave(c.id, hoje)); const n = sequencia(c.id); const g = an.soma(xs.filter((x) => x.tipo === 'despesa'));
  return `${xs.length ? `Dia fechado: ${fmt(g, c.moeda)} em gastos do casal.` : 'Dia sem gastos. 👏'}${festa(n) ? `\n${festa(n)}` : n > 1 ? `\nVocês estão há ${n} dias seguidos anotando.` : ''}`;
}
const conversouHaPouco = (m) => !!m.ultima_entrada && m.ultima_entrada >= agoraSql(-3 * 86400);
module.exports = { noite, manha, fechar, marco, sequencia, conversouHaPouco };
